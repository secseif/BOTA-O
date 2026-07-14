'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { 
  UserCircle, 
  Camera, 
  Mail, 
  Phone, 
  Calendar, 
  Hash, 
  Send, 
  ShieldCheck, 
  Loader2,
  CheckCircle,
  AlertCircle,
  XCircle
} from 'lucide-react';
import { getProfile, uploadAvatar } from '@/app/actions/users';
import { useSession } from 'next-auth/react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'motion/react';

// ============================================
// 🎨 COMPONENTE DE AVATAR COM INICIAIS (FALLBACK)
// ============================================
function AvatarInitials({ name, className }: { name: string, className?: string }) {
  const initials = name
    ?.split(' ')
    .map(word => word[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'U'

  const colors = [
    'bg-blue-500', 'bg-purple-500', 'bg-green-500', 
    'bg-red-500', 'bg-yellow-500', 'bg-pink-500',
    'bg-indigo-500', 'bg-teal-500', 'bg-orange-500',
    'bg-cyan-500', 'bg-rose-500', 'bg-emerald-500'
  ]
  const colorIndex = name?.length % colors.length || 0

  return (
    <div className={`${colors[colorIndex]} ${className} flex items-center justify-center text-white font-bold text-2xl select-none`}>
      {initials}
    </div>
  )
}

// ============================================
// 🔧 UTILIDADE: COMPRESSÃO DE IMAGEM
// ============================================
async function compressImage(file: File, maxWidth = 800, quality = 0.85): Promise<File> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new window.Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        
        // Calcular proporção
        let width = img.width
        let height = img.height
        
        if (width > maxWidth) {
          const ratio = maxWidth / width
          width = maxWidth
          height = height * ratio
        }
        
        canvas.width = width
        canvas.height = height
        
        ctx?.drawImage(img, 0, 0, width, height)
        
        canvas.toBlob((blob) => {
          if (blob) {
            const compressedFile = new File(
              [blob], 
              file.name.replace(/\.[^.]+$/, '.webp'), 
              { type: 'image/webp' }
            )
            resolve(compressedFile)
          } else {
            resolve(file)
          }
        }, 'image/webp', quality)
      }
      img.onerror = () => reject(new Error('Falha ao carregar imagem'))
      img.src = e.target?.result as string
    }
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'))
    reader.readAsDataURL(file)
  })
}

// ============================================
// 🎯 COMPONENTE PRINCIPAL
// ============================================
interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileModal({ isOpen, onClose }: ProfileModalProps) {
  const { update } = useSession();
  const [profile, setProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info', message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // ==========================================
  // 📡 CARREGAR PERFIL
  // ==========================================
  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const data = await getProfile();
      setProfile(data);
    } catch (error) {
      console.error('Error loading profile:', error);
      showToast('error', 'Erro ao carregar perfil');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadProfile();
    }
  }, [isOpen]);

  // ==========================================
  // 💬 SISTEMA DE TOAST
  // ==========================================
  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current)
    }
    setToast({ type, message })
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null)
    }, 4000)
  }

  // ==========================================
  // 📤 UPLOAD DE AVATAR COM COMPRESSÃO
  // ==========================================
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!profile?.id) {
      showToast('error', 'ID do usuário não carregado');
      return;
    }

    // Validação rápida no client
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      showToast('error', `Formato não suportado. Use: ${allowedTypes.join(', ')}`);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast('error', 'Arquivo muito grande. Máximo 5MB');
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);

    try {
      // ==========================================
      // 🖼️ COMPRESSÃO DA IMAGEM
      // ==========================================
      showToast('info', 'Comprimindo imagem...');
      setUploadProgress(30);
      
      const compressedFile = await compressImage(file, 800, 0.85);
      
      setUploadProgress(60);
      showToast('info', 'Enviando para o servidor...');

      // ==========================================
      // 📤 UPLOAD
      // ==========================================
      const formData = new FormData();
      formData.append('avatar', compressedFile);
      formData.append('userId', profile.id);

      const result = await uploadAvatar(formData);
      
      setUploadProgress(90);

      if (result.error) {
        showToast('error', result.error);
        setUploadProgress(0);
      } else {
        // ==========================================
        // ✅ SUCESSO - ATUALIZAR TUDO
        // ==========================================
        await update(); // Atualiza sessão do NextAuth
        await loadProfile(); // Recarrega dados locais
        
        showToast('success', '✨ Avatar atualizado com sucesso!');
        setUploadProgress(100);
        
        // Resetar input
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    } catch (error) {
      console.error('Error uploading image:', error);
      showToast('error', 'Erro ao fazer upload. Tente novamente.');
      setUploadProgress(0);
    } finally {
      setIsUploading(false);
      // Resetar progresso após um tempo
      setTimeout(() => setUploadProgress(0), 2000);
    }
  };

  // ==========================================
  // 🎨 RENDERIZAÇÃO
  // ==========================================
  if (!isOpen) return null;

  // Obter URL da imagem com cache busting
  const imageUrl = profile?.image 
    ? profile.image
    : null;

  // Verificar se a URL tem parâmetro de timestamp (cache busting)
  const hasCacheBust = imageUrl?.includes('?t=');

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title="Meu Perfil">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="text-white/40 font-bold uppercase tracking-widest text-xs">
              Carregando informações...
            </p>
          </div>
        ) : (
          <div className="space-y-8 py-2">
            {/* ========================================== */}
            {/* 🎯 CABEÇALHO DO PERFIL COM FOTO */}
            {/* ========================================== */}
            <div className="relative flex flex-col items-center pb-2">
              {/* Fundo decorativo */}
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-24 bg-gradient-to-b from-primary/10 to-transparent rounded-t-3xl -z-10" />
              
              <div className="relative group/avatar mt-4 pb-3 pr-3">
                <input 
                  type="file" 
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  className="hidden"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  disabled={isUploading}
                />
                
                {/* Container do Avatar */}
                <div className={cn(
                  "relative w-32 h-32 rounded-3xl overflow-hidden border-4 border-primary/20 shadow-2xl",
                  "before:absolute before:inset-0 before:bg-gradient-to-br before:from-white/5 before:to-transparent",
                  isUploading && "opacity-50"
                )}>
                  {imageUrl ? (
                    <Image 
                      src={imageUrl} 
                      alt={profile?.name || 'Profile'} 
                      fill
                      className="object-cover transition-transform duration-500 group-hover/avatar:scale-110"
                      referrerPolicy="no-referrer"
                      priority
                      sizes="(max-width: 128px) 100vw, 128px"
                    />
                  ) : (
                    <AvatarInitials 
                      name={profile?.name || 'Usuário'} 
                      className="w-full h-full"
                    />
                  )}
                  
                  {/* Overlay de Upload */}
                  {isUploading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm gap-2">
                      <Loader2 className="w-8 h-8 text-white animate-spin" />
                      <span className="text-white text-[10px] font-bold uppercase tracking-wider">
                        {uploadProgress < 100 ? `${Math.round(uploadProgress)}%` : 'Finalizando...'}
                      </span>
                      {/* Barra de progresso */}
                      <div className="w-16 h-1 bg-white/20 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-white transition-all duration-300"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Botão de Câmera */}
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className={cn(
                    "absolute -bottom-2 -right-2 w-10 h-10 bg-primary text-white rounded-xl flex items-center justify-center shadow-xl transition-all z-20",
                    !isUploading && "hover:scale-110 active:scale-95 group-hover/avatar:animate-bounce",
                    isUploading && "opacity-50 cursor-not-allowed"
                  )}
                  title="Trocar Foto"
                >
                  <Camera className="w-5 h-5" />
                </button>
              </div>

              {/* Nome e Role */}
              <div className="mt-6 text-center">
                <h4 className="text-2xl font-black text-white uppercase italic tracking-tight">
                  {profile?.name || 'Usuário'}
                </h4>
                <div className="flex items-center justify-center gap-2 mt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                  <span className="text-[10px] font-black text-primary bg-primary/10 px-3 py-1 rounded-full uppercase tracking-[0.2em]">
                    {profile?.role || 'OPERADOR'}
                  </span>
                </div>
              </div>
            </div>

            {/* ========================================== */}
            {/* 📋 GRID DE INFORMAÇÕES */}
            {/* ========================================== */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InfoCard 
                icon={<Mail className="w-4 h-4" />} 
                label="E-mail" 
                value={profile?.email || 'N/D'} 
              />
              <InfoCard 
                icon={<Phone className="w-4 h-4" />} 
                label="WhatsApp" 
                value={profile?.whatsapp || 'N/D'} 
              />
              <InfoCard 
                icon={<Calendar className="w-4 h-4" />} 
                label="Data de Admissão" 
                value={profile?.admissionDate ? new Date(profile.admissionDate).toLocaleDateString('pt-BR') : 'N/D'} 
              />
              <InfoCard 
                icon={<Hash className="w-4 h-4" />} 
                label="Número do Crachá" 
                value={profile?.badgeNumber || 'N/D'} 
              />
              <InfoCard 
                icon={<Send className="w-4 h-4" />} 
                label="Telegram ID" 
                value={profile?.telegramChatId || 'Não vinculado'} 
              />
              <InfoCard 
                icon={<ShieldCheck className="w-4 h-4" />} 
                label="Setor / Turno" 
                value={`${profile?.setor || 'N/D'} / ${profile?.shift || 'N/D'}`} 
              />
            </div>

            {/* ========================================== */}
            {/* 🔘 BOTÃO FECHAR */}
            {/* ========================================== */}
            <div className="pt-6">
              <button 
                onClick={onClose}
                className="w-full bg-white/5 hover:bg-white/10 text-white font-bold py-4 rounded-2xl uppercase tracking-widest text-xs transition-all active:scale-[0.98]"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ========================================== */}
      {/* 💬 TOAST NOTIFICATIONS (Floating) */}
      {/* ========================================== */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -50, scale: 0.9 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-md"
          >
            <div className={cn(
              "flex items-center gap-3 px-4 py-3 rounded-2xl shadow-2xl border",
              toast.type === 'success' && "bg-emerald-500/90 border-emerald-400 text-white",
              toast.type === 'error' && "bg-red-500/90 border-red-400 text-white",
              toast.type === 'info' && "bg-blue-500/90 border-blue-400 text-white",
            )}>
              {toast.type === 'success' && <CheckCircle className="w-5 h-5 flex-shrink-0" />}
              {toast.type === 'error' && <XCircle className="w-5 h-5 flex-shrink-0" />}
              {toast.type === 'info' && <AlertCircle className="w-5 h-5 flex-shrink-0" />}
              <span className="text-sm font-medium flex-1">{toast.message}</span>
              <button 
                onClick={() => setToast(null)}
                className="text-white/70 hover:text-white transition"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ============================================
// 🧩 COMPONENTE INFO CARD
// ============================================
function InfoCard({ icon, label, value }: { icon: React.ReactNode, label: string, value: string }) {
  return (
    <div className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center gap-4 hover:border-primary/20 transition-all group">
      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-all">
        {icon}
      </div>
      <div className="flex flex-col min-w-0">
        <span className="text-[9px] font-black text-white/30 uppercase tracking-widest mb-0.5">
          {label}
        </span>
        <span className="text-sm font-bold text-white/90 truncate">
          {value}
        </span>
      </div>
    </div>
  );
}
