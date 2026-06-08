'use client';

import { MainLayout } from '@/components/MainLayout';
import { RoutineCard } from '@/components/RoutineCard';
import { 
  Brush, 
  Eye, 
  Trash2, 
  Zap, 
  Plus, 
  Search,
  Camera,
  Check,
  X,
  Clock,
  Calendar,
  User as UserIcon,
  ListTodo
} from 'lucide-react';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { Modal } from '@/components/Modal';
import { usePusher } from '@/hooks/usePusher';
import { getRoutines, upsertRoutine, deleteRoutine } from '@/app/actions/routines';
import { getAllTeamMembers } from '@/app/actions/users';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useClientCache } from '@/lib/client-cache';
import { Frequency } from '@prisma/client';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { motion } from 'motion/react';

export default function RoutinesPage() {
  const { getCacheValue, setCacheValue } = useClientCache();

  const cachedRoutines = getCacheValue<any[]>('rotinas_data');
  const cachedMembers = getCacheValue<any[]>('rotinas_members');

  const [routines, setRoutines] = useState<any[]>(cachedRoutines || []);
  const [teamMembers, setTeamMembers] = useState<any[]>(cachedMembers || []);
  const [loading, setLoading] = useState(!cachedRoutines);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);
  const [selectedRoutine, setSelectedRoutine] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isUrlLoaded, setIsUrlLoaded] = useState(false);

  // Load initial search query from URL on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      if (q !== null) setSearchQuery(q);
    }
    setIsUrlLoaded(true);
  }, []);
  // Update URL search parameter when searchQuery changes
  useEffect(() => {
    if (!isUrlLoaded) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams();
      if (searchQuery) params.set('q', searchQuery);

      const qs = params.toString();
      const newUrl = window.location.pathname + (qs ? `?${qs}` : '');
      window.history.replaceState({ ...window.history.state, as: newUrl, url: newUrl }, '', newUrl);
    }
  }, [searchQuery, isUrlLoaded]);

  const loadData = useCallback(async (showLoading = true) => {
    const hasCache = getCacheValue('rotinas_data');
    if (showLoading && !hasCache) {
      setLoading(true);
    }
    try {
      const [routinesData, membersData] = await Promise.all([
        getRoutines(),
        getAllTeamMembers()
      ]);
      setRoutines(routinesData);
      setTeamMembers(membersData);
      setCacheValue('rotinas_data', routinesData);
      setCacheValue('rotinas_members', membersData);
    } catch (error) {
      console.error('Error loading data:', error);
      toast.error('Erro ao carregar dados');
    } finally {
      setLoading(false);
    }
  }, [getCacheValue, setCacheValue]);

  const { isOnline, pendingCount, addToQueue, processQueue } = useOfflineSync(() => {
    toast.success('Dados sincronizados com sucesso!');
    void loadData(false);
  });

  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      processQueue({
        create: upsertRoutine,
        update: upsertRoutine,
        delete: deleteRoutine
      });
    }
  }, [isOnline, pendingCount, processQueue]);

  // Form state
  const [formData, setFormData] = useState({
    id: '',
    title: '',
    description: '',
    setor: '',
    frequency: 'DAILY' as Frequency,
    interval: 1,
    responsibleId: '',
    items: [{ description: '' }]
  });

  useEffect(() => {
    void loadData();
  }, [loadData]);

  usePusher('main-updates', 'new-routine', () => void loadData(false))
  usePusher('main-updates', 'routine-updated', () => void loadData(false))
  usePusher('main-updates', 'routine-deleted', () => void loadData(false))

  const handleOpenModal = (routine?: any) => {
    if (routine) {
      setFormData({
        id: routine.id,
        title: routine.title,
        description: routine.description || '',
        setor: routine.setor || '',
        frequency: routine.frequency,
        interval: routine.interval || 1,
        responsibleId: routine.responsibleId,
        items: routine.items.length > 0 ? routine.items.map((i: any) => ({ description: i.description })) : [{ description: '' }]
      });
    } else {
      setFormData({
        id: '',
        title: '',
        description: '',
        setor: '',
        frequency: 'DAILY',
        interval: 1,
        responsibleId: '',
        items: [{ description: '' }]
      });
    }
    setIsModalOpen(true);
  };

  const handleAddItem = () => {
    setFormData({ ...formData, items: [...formData.items, { description: '' }] });
  };

  const handleRemoveItem = (index: number) => {
    const newItems = formData.items.filter((_, i) => i !== index);
    setFormData({ ...formData, items: newItems.length > 0 ? newItems : [{ description: '' }] });
  };

  const handleItemChange = (index: number, value: string) => {
    const newItems = [...formData.items];
    newItems[index].description = value;
    setFormData({ ...formData, items: newItems });
  };

  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.responsibleId) {
      toast.error('Preencha os campos obrigatórios');
      return;
    }

    setIsSaving(true);
    const toastId = toast.loading('Salvando rotina...');
    try {
      // Filtrar itens vazios no frontend para garantir que enviamos dados limpos
      const cleanItems = formData.items
        .map(item => ({ description: item.description.trim() }))
        .filter(item => item.description.length > 0);

      if (cleanItems.length === 0) {
        toast.error('Adicione pelo menos um item ao checklist', { id: toastId });
        setIsSaving(false);
        return;
      }

      const dataToSend = {
        ...formData,
        items: cleanItems
      };

      if (!isOnline) {
        addToQueue({
          action: formData.id ? 'update' : 'create',
          entity: 'routine',
          data: dataToSend
        });
        toast.success(formData.id ? 'Atualização salva offline' : 'Nova rotina salva offline');
        setIsModalOpen(false);
        setIsSaving(false);
        return;
      }

      console.log('[ROUTINES] Enviando para o servidor:', dataToSend);
      const result = await upsertRoutine(dataToSend);
      console.log('[ROUTINES] Resposta do servidor:', result);
      
      if (result.success) {
        toast.success(formData.id ? 'Rotina atualizada com sucesso' : 'Rotina criada com sucesso', { id: toastId });
        setIsModalOpen(false);
        await loadData();
      } else {
        console.error('[ROUTINES] Erro retornado pelo servidor:', result.error);
        toast.error(result.error || 'Erro ao salvar rotina', { id: toastId });
      }
    } catch (error: any) {
      console.error('[ROUTINES] Erro inesperado na chamada da action:', error);
      toast.error('Erro de conexão ou servidor. Verifique o console (F12) para detalhes.', { id: toastId });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir esta rotina?')) return;

    if (!isOnline) {
      addToQueue({
        action: 'delete',
        entity: 'routine',
        data: id
      });
      toast.success('Exclusão agendada para quando houver conexão');
      // Update local state temporarily
      setRoutines(prev => prev.filter(r => r.id !== id));
      return;
    }

    const toastId = toast.loading('Excluindo rotina...');
    try {
      const result = await deleteRoutine(id);
      if (result.success) {
        toast.success('Rotina excluída', { id: toastId });
        loadData();
      } else {
        toast.error(result.error || 'Erro ao excluir rotina', { id: toastId });
      }
    } catch (error) {
      console.error('Error deleting routine:', error);
      toast.error('Erro ao excluir rotina', { id: toastId });
    }
  };

  const filteredRoutines = useMemo(() => {
    return routines.filter(r => 
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.responsible.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [routines, searchQuery]);

  const getFrequencyLabel = (freq: string, interval?: number) => {
    switch (freq) {
      case 'HOURLY': return `A cada ${interval}h`;
      case 'DAILY': return 'Diária';
      case 'WEEKLY': return 'Semanal';
      case 'MONTHLY': return 'Mensal';
      case 'YEARLY': return 'Anual';
      default: return freq;
    }
  };

  const getFrequencyBadgeColor = (freq: string) => {
    switch (freq) {
      case 'HOURLY': return 'bg-blue-500/10 text-blue-500';
      case 'DAILY': return 'bg-emerald-500/10 text-emerald-500';
      case 'WEEKLY': return 'bg-purple-500/10 text-purple-500';
      case 'MONTHLY': return 'bg-orange-500/10 text-orange-500';
      case 'YEARLY': return 'bg-pink-500/10 text-pink-500';
      default: return 'bg-zinc-500/10 text-zinc-500';
    }
  };

  if (loading && routines.length === 0) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-[60vh]">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white leading-tight uppercase">
              Gestão de <span className="text-blue-500">Rotinas</span>
            </h1>
            {!isOnline && (
              <div className="flex items-center gap-2 bg-orange-500/20 text-orange-500 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border border-orange-500/10">
                <Zap className="w-3 h-3 animate-pulse" /> Modo Offline
              </div>
            )}
            {pendingCount > 0 && (
              <div className="bg-blue-600 text-white px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shadow-lg shadow-blue-600/20">
                {pendingCount} Pendente{pendingCount > 1 ? 's' : ''}
              </div>
            )}
          </div>
          <p className="text-white/40 max-w-2xl leading-relaxed font-bold uppercase text-[10px] tracking-widest">Painel operacional para controle de inspeções técnicas e auditorias industriais.</p>
        </div>
        
        <div className="relative w-full md:w-80 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 w-5 h-5" />
            <input 
              type="text" 
              placeholder="Buscar rotinas..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0f1115] border border-white/5 rounded-2xl py-4 pl-12 pr-4 text-white outline-none focus:border-blue-500 transition-all font-medium"
            />
          </div>
          <button 
            onClick={() => console.log('DEBUG - Estado Atual:', { formData, teamMembers, routines })}
            className="p-4 bg-white/5 rounded-2xl text-white/20 hover:text-white transition-all border border-white/5"
            title="Debug Console"
          >
            <Eye className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        <div 
          onClick={() => handleOpenModal()}
          className="bg-[#0f1115] border-2 border-dashed border-white/5 rounded-[2rem] flex flex-col items-center justify-center p-8 group hover:border-blue-600/40 cursor-pointer transition-all h-full min-h-[200px] shadow-2xl"
        >
          <div className="w-16 h-16 rounded-[1.5rem] bg-blue-600/10 flex items-center justify-center text-blue-500 group-hover:scale-110 transition-transform mb-4 shadow-xl shadow-blue-600/5">
            <Plus className="w-8 h-8" />
          </div>
          <span className="font-black text-white/40 group-hover:text-white transition-colors uppercase tracking-widest text-xs">Nova Rota de Rotina</span>
        </div>

        {filteredRoutines.map((routine) => (
          <div key={routine.id} className="relative group">
            <div onClick={() => { setSelectedRoutine(routine); setIsChecklistOpen(true); }} className="cursor-pointer">
              <RoutineCard 
                title={routine.title}
                responsible={routine.responsible.name}
                frequency={getFrequencyLabel(routine.frequency, routine.interval)}
                icon={routine.frequency === 'HOURLY' ? Clock : (routine.frequency === 'DAILY' ? Brush : Calendar)}
                badgeColor={getFrequencyBadgeColor(routine.frequency)}
                setor={routine.setor}
                nextExecutionAt={routine.nextExecutionAt}
              />
            </div>
            <div className="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
              <button 
                onClick={(e) => { e.stopPropagation(); handleOpenModal(routine); }}
                className="p-2 bg-white/5 hover:bg-white/10 rounded-lg text-white/40 hover:text-white transition-all border border-white/5"
              >
                <Plus className="w-4 h-4 rotate-45" />
              </button>
              <button 
                onClick={(e) => { e.stopPropagation(); handleDelete(routine.id); }}
                className="p-2 bg-red-500/10 hover:bg-red-500 rounded-lg text-red-500 hover:text-white transition-all border border-red-500/20"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal de Criação/Edição */}
      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title={formData.id ? "Editar Rotina" : "Nova Rotina Industrial"}
      >
        <form onSubmit={handleSubmit} className="space-y-8 p-2">
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 ml-1">Título da Rotina</label>
                <input 
                  type="text" 
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Ex: Inspeção de Reatores"
                  className="w-full bg-black/40 border border-white/5 rounded-2xl py-4 px-6 text-white outline-none focus:border-blue-600 transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 ml-1">Setor / Área</label>
                <input 
                  type="text" 
                  value={formData.setor}
                  onChange={(e) => setFormData({ ...formData, setor: e.target.value })}
                  placeholder="Ex: Área Norte - Produção"
                  className="w-full bg-black/40 border border-white/5 rounded-2xl py-4 px-6 text-white outline-none focus:border-blue-600 transition-all font-medium"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 ml-1">Descrição Detalhada (Opcional)</label>
              <textarea 
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Descreva o objetivo desta rotina e instruções importantes..."
                className="w-full bg-black/40 border border-white/5 rounded-2xl py-4 px-6 text-white outline-none focus:border-blue-600 transition-all font-medium min-h-[100px] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 ml-1">Responsável</label>
                <select 
                  value={formData.responsibleId}
                  onChange={(e) => setFormData({ ...formData, responsibleId: e.target.value })}
                  className="w-full bg-black/40 border border-white/5 rounded-2xl py-4 px-6 text-white outline-none focus:border-blue-600 transition-all font-medium appearance-none"
                  required
                >
                  <option value="">Selecionar Responsável</option>
                  {teamMembers.map(m => (
                    <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
                  ))}
                </select>
                {teamMembers.length === 0 && (
                  <p className="text-[10px] text-red-500 mt-2 ml-1 font-bold uppercase">Nenhum responsável encontrado. Cadastre membros na equipe primeiro.</p>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 ml-1">Frequência</label>
                <select 
                  value={formData.frequency}
                  onChange={(e) => setFormData({ ...formData, frequency: e.target.value as Frequency })}
                  className="w-full bg-black/40 border border-white/5 rounded-2xl py-4 px-6 text-white outline-none focus:border-blue-600 transition-all font-medium appearance-none"
                >
                  <option value="HOURLY">A cada X horas</option>
                  <option value="DAILY">Diária</option>
                  <option value="WEEKLY">Semanal</option>
                  <option value="MONTHLY">Mensal</option>
                  <option value="YEARLY">Anual</option>
                </select>
              </div>
            </div>

            {formData.frequency === 'HOURLY' && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-6 bg-blue-600/5 rounded-3xl border border-blue-500/10"
              >
                <label className="block text-[10px] font-black text-blue-500 uppercase tracking-widest mb-3">Intervalo de Horas</label>
                <div className="flex items-center gap-4">
                  <input 
                    type="number" 
                    min="1"
                    max="24"
                    value={formData.interval}
                    onChange={(e) => setFormData({ ...formData, interval: parseInt(e.target.value) })}
                    className="w-24 bg-black/40 border border-white/5 rounded-xl py-3 px-4 text-white outline-none focus:border-blue-600 transition-all font-bold text-center"
                  />
                  <span className="text-sm font-bold text-white/60">A cada {formData.interval} hora(s)</span>
                </div>
              </motion.div>
            )}

            <div>
              <div className="flex items-center justify-between mb-4 ml-1">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Itens do Checklist</label>
                <button 
                  type="button"
                  onClick={handleAddItem}
                  className="text-[10px] font-black text-blue-500 uppercase tracking-widest flex items-center gap-2 hover:text-blue-400 transition-colors"
                >
                  <Plus className="w-3 h-3" /> Adicionar Item
                </button>
              </div>
              <div className="space-y-3">
                {formData.items.map((item, index) => (
                  <div key={index} className="flex gap-3">
                    <input 
                      type="text" 
                      value={item.description}
                      onChange={(e) => handleItemChange(index, e.target.value)}
                      placeholder={`Item ${index + 1}`}
                      className="flex-1 bg-black/40 border border-white/5 rounded-xl py-3 px-5 text-white outline-none focus:border-blue-600 transition-all text-sm font-medium"
                      required
                    />
                    <button 
                      type="button"
                      onClick={() => handleRemoveItem(index)}
                      className="p-3 bg-white/5 hover:bg-red-500/10 text-white/20 hover:text-red-500 rounded-xl transition-all border border-white/5"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-4 pt-4">
            <button 
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-8 py-4 rounded-2xl font-black text-xs text-white/40 uppercase tracking-widest hover:bg-white/5 transition-all"
            >
              Cancelar
            </button>
            <button 
              type="submit"
              disabled={isSaving}
              className="px-10 py-4 rounded-2xl font-black text-xs bg-blue-600 text-white shadow-xl shadow-blue-600/20 hover:bg-blue-500 hover:scale-[1.02] active:scale-[0.98] transition-all uppercase tracking-widest flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Salvando...
                </>
              ) : (
                formData.id ? 'Salvar Alterações' : 'Criar Rotina'
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal de Execução (Checklist) */}
      <Modal 
        isOpen={isChecklistOpen} 
        onClose={() => setIsChecklistOpen(false)} 
        title={`Executar: ${selectedRoutine?.title || 'Rotina'}`}
      >
        <div className="space-y-8 p-2">
          <div className="flex items-center gap-6 p-6 bg-white/5 rounded-[2rem] border border-white/5 mb-8">
            <div className="w-14 h-14 rounded-2xl bg-blue-600/10 flex items-center justify-center text-blue-500">
              <UserIcon className="w-7 h-7" />
            </div>
            <div>
              <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Responsável Designado</p>
              <p className="text-lg font-black text-white">{selectedRoutine?.responsible.name}</p>
            </div>
          </div>

          <div className="space-y-4">
            {selectedRoutine?.items.map((item: any, idx: number) => (
              <div key={item.id} className="bg-white/5 p-6 rounded-[2rem] border border-white/5 flex items-center justify-between gap-6 group hover:border-blue-600/20 transition-all">
                <div className="flex items-center gap-6">
                  <div className="w-10 h-10 rounded-xl bg-black/40 flex items-center justify-center text-[10px] font-black text-blue-500 border border-white/5">
                    {idx + 1}
                  </div>
                  <span className="text-sm font-bold text-white leading-tight">{item.description}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button className="w-12 h-12 rounded-xl bg-black/40 border border-white/5 flex items-center justify-center text-white/20 hover:text-emerald-500 hover:bg-emerald-500/10 transition-all">
                    <Check className="w-5 h-5" />
                  </button>
                  <button className="w-12 h-12 rounded-xl bg-black/40 border border-white/5 flex items-center justify-center text-white/20 hover:text-blue-500 hover:bg-blue-600/10 transition-all">
                    <Camera className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-12 flex justify-end gap-4">
            <button 
              onClick={() => setIsChecklistOpen(false)}
              className="px-8 py-4 rounded-2xl font-black text-xs text-white/40 uppercase tracking-widest hover:bg-white/5 transition-all"
            >
              
              Fechar
            </button>
            <button className="px-10 py-4 rounded-2xl font-black text-xs bg-emerald-600 text-white shadow-xl shadow-emerald-600/20 hover:bg-emerald-500 hover:scale-[1.02] active:scale-[0.98] transition-all uppercase tracking-widest flex items-center gap-3">
              <ListTodo className="w-4 h-4" />
              Finalizar Rota
            </button>
          </div>
        </div>
      </Modal>
    </MainLayout>
  );
}
