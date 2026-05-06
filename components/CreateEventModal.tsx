'use client';

import { useState, useTransition, useEffect } from 'react';
import { Modal } from '@/components/Modal';
import { Trophy, Globe, Lock, Loader2, AlertCircle, Calendar, FileText, LayoutGrid, MapPin, ClipboardList, Users, ClipboardCheck, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createEvent, getEventTemplates, getAssignmentOptions } from '@/app/actions/events';
import { area } from '@prisma/client';

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}


type Tab = 'basic' | 'assignments' | 'plans';

export function CreateEventModal({ isOpen, onClose, onSuccess, editingEvent }: CreateEventModalProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('basic');
  
  const [options, setOptions] = useState<{ teams: any[], users: any[], actionPlans: any[] }>({
    teams: [],
    users: [],
    actionPlans: []
  });
  const [templates, setTemplates] = useState<any[]>([]);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    isPublic: true,
    area: '' as area | '',
    templateId: '',
    startDate: '',
    endDate: '',
    location: '',
    assignedTeamIds: [] as string[],
    assignedUserIds: [] as string[],
    actionPlanIds: [] as string[]
  });

  useEffect(() => {
    if (isOpen) {
      void getEventTemplates().then(setTemplates);
      void getAssignmentOptions().then(setOptions);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title) {
      setError('O título é obrigatório.');
      setActiveTab('basic');
      return;
    }

    startTransition(async () => {
      try {
        const result = await createEvent(formData);
        if (result.success) {
          onSuccess();
          onClose();
          setFormData({ 
            title: '', description: '', isPublic: true, area: '', 
            templateId: '', startDate: '', endDate: '', location: '',
            assignedTeamIds: [], assignedUserIds: [], actionPlanIds: []
          });
          setActiveTab('basic');
        } else {
          setError(result.error || 'Ocorreu um erro ao criar o evento.');
        }
      } catch (err) {
        setError('Erro de conexão com o servidor.');
      }
    });
  };

  const toggleItem = (field: 'assignedTeamIds' | 'assignedUserIds' | 'actionPlanIds', id: string) => {
    setFormData(prev => {
      const list = [...prev[field]];
      const index = list.indexOf(id);
      if (index > -1) list.splice(index, 1);
      else list.push(id);
      return { ...prev, [field]: list };
    });
  };

  const AREAS = Object.values(area);

  const TabButton = ({ id, label, icon: Icon }: { id: Tab, label: string, icon: any }) => (
    <button
      type="button"
      onClick={() => setActiveTab(id)}
      className={cn(
        "flex-1 flex items-center justify-center gap-2 py-3 border-b-2 transition-all font-black text-[10px] uppercase tracking-widest",
        activeTab === id 
          ? "border-blue-500 text-blue-500 bg-blue-500/5" 
          : "border-transparent text-white/40 hover:text-white/60"
      )}
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
    </button>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={editingEvent ? `Editar: ${editingEvent.title}` : "Novo Evento Estratégico"}>
      <div className="flex border-b border-white/5 mb-6">
        <TabButton id="basic" label="Geral" icon={Info} />
        <TabButton id="assignments" label="Atribuições" icon={Users} />
        <TabButton id="plans" label="Planos 5W1H" icon={ClipboardCheck} />
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="bg-red-500/10 text-red-500 p-4 rounded-xl text-xs font-bold flex items-center gap-3 border border-red-500/10 animate-shake">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {activeTab === 'basic' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                  <Trophy className="w-3 h-3 text-blue-500" /> Título
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold"
                  placeholder="Ex: Mutirão de 5S"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                  <ClipboardList className="w-3 h-3 text-blue-500" /> Modelo
                </label>
                <select
                  value={formData.templateId}
                  onChange={(e) => setFormData({ ...formData, templateId: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold appearance-none cursor-pointer"
                >
                  <option value="" className="bg-[#0f1115]">Sem Questionário</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id} className="bg-[#0f1115]">{t.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                <FileText className="w-3 h-3 text-blue-500" /> Objetivo
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold min-h-[80px] resize-none"
                placeholder="O que deve ser alcançado?"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                  <Calendar className="w-3 h-3 text-blue-500" /> Início
                </label>
                <input
                  type="datetime-local"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                  <Calendar className="w-3 h-3 text-blue-500" /> Fim
                </label>
                <input
                  type="datetime-local"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                  <MapPin className="w-3 h-3 text-blue-500" /> Local
                </label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold"
                  placeholder="Ex: Sala B"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                  <LayoutGrid className="w-3 h-3 text-blue-500" /> Setor
                </label>
                <select
                  value={formData.area}
                  onChange={(e) => setFormData({ ...formData, area: e.target.value as area })}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl text-white text-sm p-4 outline-none focus:border-blue-500/50 transition-all font-bold appearance-none cursor-pointer"
                >
                  <option value="" className="bg-[#0f1115]">Todos os Setores</option>
                  {AREAS.map((a) => (
                    <option key={a} value={a} className="bg-[#0f1115]">{a}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Privacidade</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isPublic: false })}
                  className={cn(
                    "flex items-center justify-center gap-2 p-4 rounded-2xl border transition-all text-[10px] font-black uppercase tracking-widest",
                    !formData.isPublic 
                      ? "bg-blue-500/20 border-blue-500 text-blue-500" 
                      : "bg-black/20 border-white/5 text-white/20 hover:bg-white/5"
                  )}
                >
                  <Lock className="w-3 h-3" /> Privado
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isPublic: true })}
                  className={cn(
                    "flex items-center justify-center gap-2 p-4 rounded-2xl border transition-all text-[10px] font-black uppercase tracking-widest",
                    formData.isPublic 
                      ? "bg-green-500/20 border-green-500 text-green-400" 
                      : "bg-black/20 border-white/5 text-white/20 hover:bg-white/5"
                  )}
                >
                  <Globe className="w-3 h-3" /> Público
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'assignments' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
            <div className="space-y-4">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Equipes Atribuídas</h4>
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                {options.teams.map(team => (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => toggleItem('assignedTeamIds', team.id)}
                    className={cn(
                      "p-3 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all text-left truncate",
                      formData.assignedTeamIds.includes(team.id)
                        ? "bg-blue-500/20 border-blue-500 text-blue-500"
                        : "bg-black/20 border-white/5 text-white/40 hover:bg-white/5"
                    )}
                  >
                    {team.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Membros Específicos</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
                {options.users.map(user => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => toggleItem('assignedUserIds', user.id)}
                    className={cn(
                      "p-3 rounded-xl border flex items-center gap-3 transition-all text-left",
                      formData.assignedUserIds.includes(user.id)
                        ? "bg-blue-500/20 border-blue-500"
                        : "bg-black/20 border-white/5 opacity-60 grayscale"
                    )}
                  >
                    <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-[10px] font-black">
                      {user.name?.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={cn("text-[10px] font-black uppercase truncate", formData.assignedUserIds.includes(user.id) ? "text-white" : "text-white/40")}>
                        {user.name}
                      </p>
                      <p className="text-[8px] font-black text-white/20 uppercase truncate">{user.area || 'Setor'}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'plans' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Planos de Ação Relacionados</h4>
            <div className="space-y-2 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
              {options.actionPlans.length > 0 ? options.actionPlans.map(plan => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => toggleItem('actionPlanIds', plan.id)}
                  className={cn(
                    "w-full p-4 rounded-2xl border text-left flex items-start gap-4 transition-all",
                    formData.actionPlanIds.includes(plan.id)
                      ? "bg-blue-500/10 border-blue-500"
                      : "bg-black/20 border-white/5 opacity-60"
                  )}
                >
                  <div className={cn(
                    "p-2 rounded-xl shrink-0",
                    formData.actionPlanIds.includes(plan.id) ? "bg-blue-500/20 text-blue-500" : "bg-white/5 text-white/20"
                  )}>
                    <ClipboardCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-500 uppercase">{plan.code}</span>
                      <span className="text-[10px] font-black text-white uppercase tracking-tight line-clamp-1">{plan.what}</span>
                    </div>
                    <p className="text-[8px] font-black text-white/20 uppercase tracking-widest">Planos abertos</p>
                  </div>
                </button>
              )) : (
                <div className="py-12 flex flex-col items-center justify-center gap-3 opacity-30">
                  <ClipboardCheck className="w-8 h-8" />
                  <p className="text-[10px] font-black uppercase tracking-widest">Nenhum plano disponível</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-white/5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-3 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 hover:text-white transition-all"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="bg-blue-600 hover:bg-blue-500 text-white px-10 py-3.5 rounded-2xl font-black text-[10px] uppercase tracking-[0.2em] shadow-lg shadow-blue-600/20 transition-all active:scale-95 disabled:opacity-50 flex items-center gap-2"
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Processando...
              </>
            ) : editingEvent ? (
              'Salvar Alterações'
            ) : (
              'Finalizar Evento'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
