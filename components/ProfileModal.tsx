'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { UserCircle, Camera, Mail, Phone, Calendar, Hash, Send, ShieldCheck, Loader2 } from 'lucide-react';
import { getProfile, updateUserImage, updateProfile } from '@/app/actions/users';
import { useSession } from 'next-auth/react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileModal({ isOpen, onClose }: ProfileModalProps) {
  const { update } = useSession();
  const [profile, setProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState({
    whatsapp: '',
    admissionDate: '',
    badgeNumber: '',
    setor: '',
    area: '',
    shift: ''
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      loadProfile();
      setIsEditing(false);
    }
  }, [isOpen]);

  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const data = await getProfile();
      setProfile(data);
      if (data) {
        setEditData({
          whatsapp: data.whatsapp || '',
          admissionDate: data.admissionDate ? new Date(data.admissionDate).toISOString().split('T')[0] : '',
          badgeNumber: data.badgeNumber || '',
          setor: data.setor || '',
          area: data.area || '',
          shift: data.shift || ''
        });
      }
    } catch (error) {
      console.error('Error loading profile:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      await updateProfile(editData);
      await loadProfile();
      setIsEditing(false);
      toast.success('Perfil atualizado com sucesso!');
    } catch (error) {
      console.error('Error updating profile:', error);
      toast.error('Erro ao atualizar perfil.');
    } finally {
      setIsSaving(false);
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

          {/* Grid de Informações */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InfoCard 
              icon={<Mail className="w-4 h-4" />} 
              label="E-mail" 
              value={profile?.email || 'N/D'} 
            />
            
            <div className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center gap-4 hover:border-primary/20 transition-all group">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[9px] font-black text-white/30 uppercase tracking-widest mb-0.5">Área Estratégica</span>
                {isEditing ? (
                  <select 
                    value={editData.area}
                    onChange={(e) => setEditData({...editData, area: e.target.value})}
                    className="bg-black/20 text-xs font-bold text-white outline-none border border-white/10 rounded-lg p-1 w-full"
                  >
                    <option value="" className="bg-[#1a1c20]">Selecionar Área</option>
                    <option value="BIO" className="bg-[#1a1c20]">BIO</option>
                    <option value="INDUSTRIA" className="bg-[#1a1c20]">INDÚSTRIA</option>
                    <option value="TODOS" className="bg-[#1a1c20]">TODOS</option>
                  </select>
                ) : (
                  <span className="text-sm font-bold text-primary truncate">
                    {profile?.area || 'N/D'}
                  </span>
                )}
              </div>
            </div>
            <div className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center gap-4 hover:border-primary/20 transition-all group">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <Phone className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[9px] font-black text-white/30 uppercase tracking-widest mb-0.5">WhatsApp</span>
                {isEditing ? (
                  <input 
                    type="text" 
                    value={editData.whatsapp}
                    onChange={(e) => setEditData({...editData, whatsapp: e.target.value})}
                    className="bg-transparent text-sm font-bold text-white outline-none border-b border-white/10 focus:border-primary"
                  />
                ) : (
                  <span className="text-sm font-bold text-white/90 truncate">{profile?.whatsapp || 'N/D'}</span>
                )}
              </div>
            </div>

            <div className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center gap-4 hover:border-primary/20 transition-all group">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[9px] font-black text-white/30 uppercase tracking-widest mb-0.5">Data de Admissão</span>
                {isEditing ? (
                  <input 
                    type="date" 
                    value={editData.admissionDate}
                    onChange={(e) => setEditData({...editData, admissionDate: e.target.value})}
                    className="bg-transparent text-sm font-bold text-white outline-none border-b border-white/10 focus:border-primary [color-scheme:dark]"
                  />
                ) : (
                  <span className="text-sm font-bold text-white/90 truncate">
                    {profile?.admissionDate ? new Date(profile.admissionDate).toLocaleDateString('pt-BR') : 'N/D'}
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center gap-4 hover:border-primary/20 transition-all group">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <Hash className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[9px] font-black text-white/30 uppercase tracking-widest mb-0.5">Número do Crachá</span>
                {isEditing ? (
                  <input 
                    type="text" 
                    value={editData.badgeNumber}
                    onChange={(e) => setEditData({...editData, badgeNumber: e.target.value})}
                    className="bg-transparent text-sm font-bold text-white outline-none border-b border-white/10 focus:border-primary"
                  />
                ) : (
                  <span className="text-sm font-bold text-white/90 truncate">{profile?.badgeNumber || 'N/D'}</span>
                )}
              </div>
            </div>

            <InfoCard 
              icon={<Send className="w-4 h-4" />} 
              label="Telegram ID" 
              value={profile?.telegramChatId || 'Não vinculado'} 
            />

            <div className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center gap-4 hover:border-primary/20 transition-all group">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[9px] font-black text-white/30 uppercase tracking-widest mb-0.5">Setor / Turno</span>
                {isEditing ? (
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      value={editData.setor}
                      onChange={(e) => setEditData({...editData, setor: e.target.value})}
                      placeholder="Setor"
                      className="w-1/2 bg-transparent text-[11px] font-bold text-white outline-none border-b border-white/10 focus:border-primary"
                    />
                    <input 
                      type="text" 
                      value={editData.shift}
                      onChange={(e) => setEditData({...editData, shift: e.target.value})}
                      placeholder="Turno"
                      className="w-1/2 bg-transparent text-[11px] font-bold text-white outline-none border-b border-white/10 focus:border-primary"
                    />
                  </div>
                ) : (
                  <span className="text-sm font-bold text-white/90 truncate">
                    {`${profile?.setor || 'N/D'} / ${profile?.shift || 'N/D'}`}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col gap-3">
            {isEditing ? (
              <div className="flex gap-3">
                <button 
                  onClick={() => setIsEditing(false)}
                  className="flex-1 bg-white/5 hover:bg-white/10 text-white/40 font-bold py-4 rounded-2xl uppercase tracking-widest text-[10px] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="flex-3 bg-primary hover:bg-primary/80 text-white font-bold py-4 rounded-2xl uppercase tracking-widest text-[10px] transition-all flex items-center justify-center gap-2"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salvar Alterações'}
                </button>
              </div>
            ) : (
              <button 
                onClick={() => setIsEditing(true)}
                className="w-full bg-primary/10 hover:bg-primary/20 text-primary font-black py-4 rounded-2xl uppercase tracking-widest text-[10px] transition-all flex items-center justify-center gap-2 border border-primary/20"
              >
                Editar Perfil
              </button>
            )}
            
            <button 
              onClick={onClose}
              className="w-full bg-white/5 hover:bg-white/10 text-white/20 font-bold py-4 rounded-2xl uppercase tracking-widest text-[10px] transition-all active:scale-[0.98]"
            >
              Sair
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
