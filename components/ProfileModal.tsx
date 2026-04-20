'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { UserCircle, Camera, Mail, Phone, Calendar, Hash, Send, ShieldCheck, Loader2, Trophy, Zap, Edit2, Copy, Check } from 'lucide-react';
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
  const [copySuccess, setCopySuccess] = useState(false);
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

  const handleCopyPhone = (phone: string) => {
    navigator.clipboard.writeText(phone);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  if (!isOpen) return null;

  // Use profile image from DB first, then session image
  const displayImage = profile?.image || session?.user?.image;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Meu Perfil">
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4">
          <Loader2 className="w-10 h-10 text-primary animate-spin" />
          <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">Sincronizando dados...</p>
        </div>
      ) : (
        <div className="space-y-10 py-6">
          {/* Header Section: Avatar and Edit Button */}
          <div className="flex flex-col items-center">
            <div className="relative flex flex-col items-center gap-6">
              <input 
                type="file" 
                ref={fileInputRef}
                onChange={handleImageUpload}
                className="hidden"
                accept="image/*"
              />
              <div className="relative">
                <div className={cn(
                  "relative w-36 h-36 rounded-full overflow-hidden border-4 border-white/5 bg-[#1a1c1e] shadow-[0_0_50px_rgba(0,0,0,0.5)] transition-all duration-500",
                  isUploading && "scale-95 opacity-50 blur-sm"
                )}>
                  {displayImage ? (
                    <Image 
                      src={displayImage} 
                      alt={profile?.name || 'Profile'} 
                      fill
                      unoptimized={displayImage.startsWith('data:')}
                      className="object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-white/5 to-white/[0.02]">
                      <UserCircle className="w-20 h-20 text-white/10" />
                    </div>
                  )}
                  
                  {isUploading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-md">
                      <Loader2 className="w-8 h-8 text-white animate-spin" />
                    </div>
                  )}
                </div>

                {/* Progress Ring (Visual XP indicator around photo) */}
                <svg className="absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)] -rotate-90 pointer-events-none">
                  <circle
                    cx="50%"
                    cy="50%"
                    r="48%"
                    className="stroke-white/5 fill-none"
                    strokeWidth="2"
                  />
                  <motion.circle
                    cx="50%"
                    cy="50%"
                    r="48%"
                    className="stroke-primary fill-none shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                    strokeWidth="2"
                    strokeDasharray="100"
                    initial={{ strokeDashoffset: 100 }}
                    animate={{ strokeDashoffset: 100 - (profile?.xp || 0) }}
                    transition={{ duration: 1.5, ease: "easeInOut" }}
                  />
                </svg>
              </div>

              {/* Edit Button Pill - Exact as screenshot */}
              <button 
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="flex items-center gap-2 bg-[#1a1c1e] border border-white/10 px-8 py-2.5 rounded-full text-[11px] font-black text-emerald-500 hover:bg-emerald-500/5 hover:border-emerald-500/20 active:scale-95 transition-all shadow-xl group/edit"
              >
                <Camera className="w-4 h-4" />
                <span className="uppercase tracking-widest">Editar</span>
              </button>
            </div>
          </div>

          <div className="w-full max-w-sm mx-auto space-y-10">
             {/* Gamification Stats */}
             <div className="grid grid-cols-2 gap-4">
                <div className="bg-white/[0.02] border border-white/5 p-4 rounded-3xl flex flex-col items-center gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-yellow-500" />
                    <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">Pontos</span>
                  </div>
                  <span className="text-2xl font-black text-white">{profile?.points || 0}</span>
                </div>
                <div className="bg-white/[0.02] border border-white/5 p-4 rounded-3xl flex flex-col items-center gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-primary" />
                    <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">Ranking</span>
                  </div>
                  <span className="text-sm font-black text-white uppercase truncate">{profile?.role?.replace('_', ' ') || 'OP'}</span>
                </div>
             </div>

             {/* XP Progress Bar below Gamification Stats */}
             <div className="space-y-3">
                <div className="flex items-center justify-between px-2">
                  <div className="flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-primary fill-primary" />
                    <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">Nível de Operação</span>
                  </div>
                  <span className="text-[10px] font-black text-primary">{profile?.xp || 0}%</span>
                </div>
                <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden p-[2px]">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${profile?.xp || 0}%` }}
                    transition={{ duration: 1.2, ease: "easeOut" }}
                    className="h-full bg-gradient-to-r from-primary/50 to-primary rounded-full shadow-[0_0_15px_rgba(59,130,246,0.5)]"
                  />
                </div>
             </div>

            {/* Editable Fields Section - Matching Screenshot Hierarchy */}
            <div className="space-y-10 pt-4">
              <ProfileField 
                label="Nome" 
                value={profile?.name || 'Não informado'} 
                actionIcon={<Edit2 className="w-4 h-4" />}
              />
              
              <ProfileField 
                label="Telefone" 
                value={profile?.whatsapp || 'Não vinculado'} 
                actionIcon={copySuccess ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                onClick={() => profile?.whatsapp && handleCopyPhone(profile.whatsapp)}
              />

              <div className="grid grid-cols-2 gap-8 pt-4">
                <div>
                  <span className="block text-[10px] font-black text-white/20 uppercase tracking-[0.2em] mb-3">Setor</span>
                  <div className="bg-white/5 border border-white/5 px-4 py-3 rounded-2xl">
                    <span className="text-sm font-bold text-white uppercase italic">{profile?.setor || 'N/D'}</span>
                  </div>
                </div>
                <div>
                  <span className="block text-[10px] font-black text-white/20 uppercase tracking-[0.2em] mb-3">Turno</span>
                  <div className="bg-white/5 border border-white/5 px-4 py-3 rounded-2xl">
                    <span className="text-sm font-bold text-white uppercase italic">{profile?.shift || 'N/D'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/5">
            <button 
              onClick={onClose}
              className="w-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white font-bold py-5 rounded-3xl uppercase tracking-[0.3em] text-[10px] transition-all active:scale-[0.98]"
            >
              Retornar ao Painel principal
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function ProfileField({ label, value, actionIcon, onClick }: { 
  label: string, 
  value: string, 
  actionIcon: React.ReactNode,
  onClick?: () => void 
}) {
  return (
    <div 
      onClick={onClick}
      className={cn(
        "group select-none",
        onClick && "cursor-pointer active:scale-[0.99] transition-all"
      )}
    >
      <span className="block text-[10px] font-black text-white/20 uppercase tracking-[0.2em] mb-4">{label}</span>
      <div className="flex items-center justify-between group-hover:bg-white/[0.01] -mx-4 px-4 py-2 rounded-2xl transition-colors">
        <span className="text-xl font-bold text-white/90 tracking-tight">{value}</span>
        <div className="text-white/10 group-hover:text-primary transition-all duration-300">
          {actionIcon}
        </div>
      </div>
    </div>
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
