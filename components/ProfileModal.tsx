'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { UserCircle, Camera, Mail, Phone, Calendar, Hash, Send, ShieldCheck, Loader2, Trophy, Zap } from 'lucide-react';
import { getProfile, updateUserImage } from '@/app/actions/users';
import { useSession } from 'next-auth/react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'motion/react';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileModal({ isOpen, onClose }: ProfileModalProps) {
  const { update } = useSession();
  const [profile, setProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      loadProfile();
    }
  }, [isOpen]);

  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const data = await getProfile();
      setProfile(data);
    } catch (error) {
      console.error('Error loading profile:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        await updateUserImage(base64String);
        await update(); // Atualiza a sessão do next-auth
        await loadProfile(); // Recarrega os dados locais
        setIsUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error('Error uploading image:', error);
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Meu Perfil">
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <Loader2 className="w-10 h-10 text-primary animate-spin" />
          <p className="text-white/40 font-bold uppercase tracking-widest text-xs">Carregando informações...</p>
        </div>
      ) : (
        <div className="space-y-8 py-4">
          {/* Cabeçalho do Perfil com Foto */}
          <div className="flex flex-col items-center">
            <div className="relative group/avatar">
              <input 
                type="file" 
                ref={fileInputRef}
                onChange={handleImageUpload}
                className="hidden"
                accept="image/*"
              />
              <div className={cn(
                "relative w-32 h-32 rounded-3xl overflow-hidden border-4 border-primary/20 bg-surface-container-high shadow-2xl",
                isUploading && "opacity-50"
              )}>
                {profile?.image ? (
                  <Image 
                    src={profile.image} 
                    alt={profile.name || 'Profile'} 
                    fill
                    className="object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <UserCircle className="w-20 h-20 text-primary/40" />
                  </div>
                )}
                
                {isUploading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  </div>
                )}
              </div>

              {/* Botão de Lápis para trocar foto */}
              <button 
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="absolute -bottom-2 -right-2 w-10 h-10 bg-primary text-white rounded-xl flex items-center justify-center shadow-xl hover:scale-110 active:scale-95 transition-all z-20 group-hover/avatar:animate-bounce"
                title="Trocar Foto"
              >
                <Camera className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-6 text-center w-full max-w-xs mx-auto">
              <h4 className="text-2xl font-black text-white uppercase italic tracking-tight">
                {profile?.name || 'Usuário'}
              </h4>
              <div className="flex items-center justify-center gap-2 mt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                <span className="text-[10px] font-black text-primary bg-primary/10 px-3 py-1 rounded-full uppercase tracking-[0.2em]">
                  {profile?.role || 'OPERADOR'}
                </span>
              </div>

              {/* Barra de XP */}
              <div className="mt-6 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest px-1">
                  <div className="flex items-center gap-1.5 text-primary">
                    <Zap className="w-3 h-3 fill-primary" />
                    <span>Progresso de Nível</span>
                  </div>
                  <span className="text-white/40">{profile?.xp || 0}%</span>
                </div>
                <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/5 p-[1px]">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${profile?.xp || 0}%` }}
                    transition={{ duration: 1, ease: "easeOut" }}
                    className="h-full bg-gradient-to-r from-primary/50 to-primary rounded-full shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                  />
                </div>
              </div>

              {/* Pontuação em Destaque */}
              <div className="mt-4 flex items-center justify-center gap-2 bg-surface-container-high/50 border border-white/5 px-4 py-2 rounded-2xl">
                <Trophy className="w-4 h-4 text-yellow-500 fill-yellow-500/20" />
                <span className="text-xs font-black text-white uppercase tracking-widest">
                  {profile?.points || 0} <span className="text-white/40">Pontos</span>
                </span>
              </div>
            </div>
          </div>

          {/* Grid de Informações */}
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
  );
}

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
