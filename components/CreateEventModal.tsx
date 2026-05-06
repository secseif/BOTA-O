'use client';

import { useState, useTransition, useEffect } from 'react';
import { Modal } from '@/components/Modal';
import { Trophy, Globe, Lock, Loader2, AlertCircle, Calendar, FileText, LayoutGrid, MapPin, ClipboardList } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createEvent, getEventTemplates } from '@/app/actions/events';
import { area } from '@prisma/client';

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function CreateEventModal({ isOpen, onClose, onSuccess }: CreateEventModalProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<any[]>([]);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    isPublic: true,
    area: null as area | null,  // ← MUDANÇA: usar null em vez de ''
    templateId: '',
    startDate: '',
    endDate: '',
    location: ''
  });

  useEffect(() => {
    if (isOpen) {
      void getEventTemplates().then(setTemplates);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      setError('O título é obrigatório.');
      return;
    }

    startTransition(async () => {
      try {
        // Prepara os dados para enviar
        const submitData = {
          title: formData.title,
          description: formData.description,
          isPublic: formData.isPublic,
          area: formData.area,  // Pode ser null
          templateId: formData.templateId || undefined,  // ← string vazia vira undefined
          startDate: formData.startDate || undefined,
          endDate: formData.endDate || undefined,
          location: formData.location || undefined
        };

        const result = await createEvent(submitData);
        if (result.success) {
          onSuccess();
          onClose();
          // Reset form
          setFormData({
            title: '',
            description: '',
            isPublic: true,
            area: null,
            templateId: '',
            startDate: '',
            endDate: '',
            location: ''
          });
          setError(null);
        } else {
          setError(result.error || 'Ocorreu um erro ao criar o evento.');
        }
      } catch (err) {
        console.error('Submit error:', err);
        setError('Erro de conexão com o servidor.');
      }
    });
  };

  const AREAS = Object.values(area);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Novo Evento de Gamificação">
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="bg-red-500/10 text-red-400 p-4 rounded-xl text-xs font-bold flex items-center gap-3 border border-red-500/20">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
                <Trophy className="w-3.5 h-3.5 text-blue-500" />
                Título do Evento
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none"
                placeholder="Ex: Mutirão de 5S"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
                <ClipboardList className="w-3.5 h-3.5 text-blue-500" />
                Modelo (Template)
              </label>
              <select
                value={formData.templateId}
                onChange={(e) => setFormData({ ...formData, templateId: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none appearance-none cursor-pointer"
              >
                <option value="" className="bg-[#0f1115]">Sem Questionário (Apenas Presença)</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0f1115]">{t.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-blue-500" />
              Objetivo / Descrição
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none min-h-[80px] resize-none"
              placeholder="Descreva o que deve ser alcançado..."
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-blue-500" />
                Início
              </label>
              <input
                type="datetime-local"
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-blue-500" />
                Fim
              </label>
              <input
                type="datetime-local"
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-blue-500" />
                Localização (Opcional)
              </label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none"
                placeholder="Ex: Sala de Reunião B"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 flex items-center gap-2">
                <LayoutGrid className="w-3.5 h-3.5 text-blue-500" />
                Setor Focado
              </label>
              <select
                value={formData.area || ''}
                onChange={(e) => setFormData({ ...formData, area: e.target.value ? (e.target.value as area) : null })}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all outline-none appearance-none cursor-pointer"
              >
                <option value="" className="bg-[#0f1115]">Todos os Setores</option>
                {AREAS.map((a) => (
                  <option key={a} value={a} className="bg-[#0f1115]">{a}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2">Visibilidade</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormData({ ...formData, isPublic: false })}
                className={cn(
                  "flex items-center justify-center gap-2 p-4 rounded-xl border transition-all text-xs font-bold",
                  !formData.isPublic 
                    ? "bg-blue-500/20 border-blue-500 text-blue-500" 
                    : "bg-black/20 border-white/5 text-white/40 hover:bg-white/5"
                )}
              >
                <Lock className="w-3 h-3" />
                Privado
              </button>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, isPublic: true })}
                className={cn(
                  "flex items-center justify-center gap-2 p-4 rounded-xl border transition-all text-xs font-bold",
                  formData.isPublic 
                    ? "bg-green-500/20 border-green-500 text-green-400" 
                    : "bg-black/20 border-white/5 text-white/40 hover:bg-white/5"
                )}
              >
                <Globe className="w-3 h-3" />
                Público
              </button>
            </div>
          </div>
        </div>

        <div className="pt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="bg-blue-600 hover:bg-blue-500 text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-blue-600/20 transition-all active:scale-95 disabled:opacity-50 flex items-center gap-2"
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Criando...
              </>
            ) : (
              'Criar Evento'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
