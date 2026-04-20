'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { UserCircle, Camera, Mail, Phone, Calendar, Hash, Send, ShieldCheck, Loader2, Trophy, Zap, Edit2 } from 'lucide-react';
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
  const { data: session, update } = useSession();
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

  const displayImage = profile?.image || session?.user?.image;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Meu Perfil">
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <Loader2 className="w-10 h-10 text-primary animate-spin" />
          <p className="text-white/40 font-bold uppercase tracking-widest text-xs">Carregando informações...</p>
        </div>
      ) : (
        <div className="space-y-8 py-2">
          {/* Cabeçalho do Perfil com Foto Circular Estilo Referência */}
          <div className="flex flex-col items-center">
            <div className="relative flex flex-col items-center gap-4">
              <input 
                type="file" 
                ref={fileInputRef}
                onChange={handleImageUpload}
                className="hidden"
                accept="image/*"
              />
              <div className={cn(
                "relative w-32 h-32 rounded-full overflow-hidden border-2 border-white/5 bg-surface-container-high shadow-2xl",
                isUploading && "opacity-50"
              )}>
                {displayImage ? (
                  <Image 
                    src={displayImage} 
                    alt={profile?.name || 'Profile'} 
                    fill
                    className="object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-surface-container-highest">
                    <UserCircle className="w-20 h-20 text-white/10" />
                  </div>
                )}
                
                {isUploading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  </div>
                )}
              </div>

              {/* Botão de Editar Estilo Badge (Cápsula) - Como na imagem */}
              <button 
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="flex items-center gap-2 bg-[#1a1c1e] border border-white/10 px-6 py-2 rounded-full text-xs font-bold text-emerald-500 hover:bg-emerald-500/5 active:scale-95 transition-all group/edit shadow-lg"
              >
                <Camera className="w-4 h-4" />
                <span>Editar</span>
              </button>
            </div>

            <div className="mt-8 text-center w-full max-w-xs mx-auto">
              {/* Barra de XP */}
              <div className="mb-6 space-y-2">
                <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-[0.2em] px-1 opacity-50">
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-3 h-3 fill-primary text-primary" />
                    <span>Nível de Operação</span>
                  </div>
                  <span>{profile?.xp || 0}% XP</span>
                </div>
                <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${profile?.xp || 0}%` }}
                    transition={{ duration: 1, ease: "easeOut" }}
                    className="h-full bg-primary rounded-full"
                  />
                </div>
              </div>

              {/* Pontos e Rank */}
              <div className="flex items-center justify-center gap-4 mb-4">
                <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/[0.03] border border-white/5">
                  <Trophy className="w-4 h-4 text-yellow-500 fill-yellow-500/20" />
                  <span className="text-xs font-black text-white uppercase tracking-widest">
                    {profile?.points || 0} <span className="text-white/40">PTs</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/[0.03] border border-white/5">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  <span className="text-xs font-black text-white uppercase tracking-widest">
                    {profile?.role?.replace('_', ' ') || 'OP'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Seções de Informação Estilo Referência */}
          <div className="space-y-6 pt-4 border-t border-white/5">
            <EditableField 
              label="Nome" 
              value={profile?.name || 'Não informado'} 
              icon={<Edit2 className="w-4 h-4" />}
            />
            
            <EditableField 
              label="Telefone" 
              value={profile?.whatsapp || 'Não vinculado'} 
              icon={<ShieldCheck className="w-4 h-4" />}
            />

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white/5 p-4 rounded-2xl">
                <span className="block text-[8px] font-black text-white/30 uppercase tracking-widest mb-1">Setor</span>
                <span className="text-sm font-bold text-white uppercase">{profile?.setor || 'N/D'}</span>
              </div>
              <div className="bg-white/5 p-4 rounded-2xl">
                <span className="block text-[8px] font-black text-white/30 uppercase tracking-widest mb-1">Turno</span>
                <span className="text-sm font-bold text-white uppercase">{profile?.shift || 'N/D'}</span>
              </div>
            </div>
          </div>

          <div className="pt-8">
            <button 
              onClick={onClose}
              className="w-full bg-white/5 hover:bg-white/10 text-white font-bold py-4 rounded-2xl uppercase tracking-widest text-[10px] transition-all active:scale-[0.98]"
            >
              Retornar ao Painel
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function EditableField({ label, value, icon }: { label: string, value: string, icon: React.ReactNode }) {
  return (
    <div className="group cursor-pointer">
      <span className="block text-[10px] font-black text-white/30 uppercase tracking-widest mb-3">{label}</span>
      <div className="flex items-center justify-between">
        <span className="text-lg font-bold text-white/90">{value}</span>
        <div className="text-white/20 group-hover:text-primary transition-colors">
          {icon}
        </div>
      </div>
    </div>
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
