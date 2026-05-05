'use client';

import { useState } from 'react';
import { Modal } from './Modal';
import { COMPANY_AREAS } from '@/lib/constants';
import { createEvent } from '@/app/actions/events';
import { Loader2, Globe, Lock, Shield } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function CreateEventModal({ isOpen, onClose, onSuccess }: CreateEventModalProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    isPublic: false,
    area: ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title) return;

    setLoading(true);
    try {
      await createEvent({
        title: formData.title,
        description: formData.description,
        isPublic: formData.isPublic,
        area: formData.isPublic ? undefined : formData.area
      });
      onSuccess();
      onClose();
      setFormData({ title: '', description: '', isPublic: false, area: '' });
    } catch (error) {
      console.error('Error creating event:', error);
      alert('Erro ao criar evento. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Criar Novo Evento">
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-2">
          <label className="text-xs font-black uppercase tracking-widest text-white/40">Título do Evento</label>
          <input
            type="text"
            required
            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:ring-2 focus:ring-blue-500/50 transition-all font-bold placeholder:text-white/20"
            placeholder="Ex: Mutirão de Limpeza Setor A"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />
        </div>

        <div className="space-y-2">
          <label className="text-xs font-black uppercase tracking-widest text-white/40">Descrição</label>
          <textarea
            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:ring-2 focus:ring-blue-500/50 transition-all font-bold placeholder:text-white/20 min-h-[100px]"
            placeholder="Descreva o objetivo deste evento..."
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setFormData({ ...formData, isPublic: true })}
            className={cn(
              "flex flex-col items-center gap-3 p-4 rounded-2xl border transition-all text-center",
              formData.isPublic 
                ? "bg-blue-500/20 border-blue-500 text-blue-500" 
                : "bg-white/5 border-white/10 text-white/40 hover:bg-white/10"
            )}
          >
            <Globe className="w-6 h-6" />
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest">Público</p>
              <p className="text-[8px] font-medium opacity-60">Visível para toda a unidade</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFormData({ ...formData, isPublic: false })}
            className={cn(
              "flex flex-col items-center gap-3 p-4 rounded-2xl border transition-all text-center",
              !formData.isPublic 
                ? "bg-violet-500/20 border-violet-500 text-violet-500" 
                : "bg-white/5 border-white/10 text-white/40 hover:bg-white/10"
            )}
          >
            <Lock className="w-6 h-6" />
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest">Privado</p>
              <p className="text-[8px] font-medium opacity-60">Apenas para sua área</p>
            </div>
          </button>
        </div>

        {!formData.isPublic && (
          <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-300">
            <label className="text-xs font-black uppercase tracking-widest text-white/40">Definir Área do Evento</label>
            <div className="relative">
              <select
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:ring-2 focus:ring-blue-500/50 appearance-none cursor-pointer font-bold"
                value={formData.area}
                onChange={(e) => setFormData({ ...formData, area: e.target.value })}
              >
                <option value="" className="bg-[#0f1115]">Selecione a Área</option>
                {COMPANY_AREAS.map(area => (
                  <option key={area.id} value={area.id} className="bg-[#0f1115]">
                    {area.name}
                  </option>
                ))}
              </select>
              <Shield className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 pointer-events-none" />
            </div>
          </div>
        )}

        {formData.isPublic && (
          <div className="p-4 bg-blue-500/10 border border-blue-500/20 rounded-xl">
            <p className="text-[10px] font-bold text-blue-500 leading-relaxed italic">
              * Eventos públicos exigem aprovação do seu Supervisor/Coordenador antes de serem ativados para outras áreas.
            </p>
          </div>
        )}

        <div className="flex gap-4 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-6 py-3 rounded-xl border border-white/10 text-white font-black text-[10px] uppercase tracking-[0.2em] hover:bg-white/5 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || (!formData.isPublic && !formData.area)}
            className="flex-1 px-6 py-3 rounded-xl bg-blue-600 text-white font-black text-[10px] uppercase tracking-[0.2em] hover:bg-blue-500 transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50 disabled:grayscale"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin mx-auto" />
            ) : (
              'Criar Evento'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
