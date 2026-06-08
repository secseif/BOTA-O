'use client';
import { useState, useEffect, useTransition, useCallback } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Modal } from '@/components/Modal';
import Image from 'next/image';
import { 
  Plus, 
  Search, 
  Filter, 
  Edit2, 
  Trash2,
  Check,
  ChevronLeft, 
  ChevronRight,
  CloudUpload,
  X,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  Loader2,
  Calendar,
  Clock,
  AlertCircle,
  User,
  UserCircle,
  Paperclip,
  ChevronDown,
  WifiOff,
  RefreshCw,
  Trophy
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TeamMember, initialTeam } from '@/lib/data';
import { usePusher } from '@/hooks/usePusher';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useClientCache } from '@/lib/client-cache';
import { getActionPlans, createActionPlan, updateActionPlan, deleteActionPlan } from '@/app/actions/plans';
import { getResponsibles, getAllTeamMembers } from '@/app/actions/users';
import { getEvents } from '@/app/actions/events';
import { FormattedDate } from '@/components/FormattedDate';
import { GoogleGenAI } from '@google/genai';

export default function ActionPlansPage() {
  const { getCacheValue, setCacheValue } = useClientCache();

  const cachedPlans = getCacheValue<any[]>('5w1h_plans');
  const cachedTeam = getCacheValue<any[]>('5w1h_team');
  const cachedResponsibles = getCacheValue<any[]>('5w1h_responsibles');
  const cachedEvents = getCacheValue<any[]>('5w1h_events');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [plans, setPlans] = useState<any[]>(cachedPlans || []);
  const [isLoading, setIsLoading] = useState(!cachedPlans);
  const [isPending, startTransition] = useTransition();
  const [editingPlan, setEditingPlan] = useState<any | null>(null);
  const [team, setTeam] = useState<any[]>(cachedTeam || []);
  const [responsibles, setResponsibles] = useState<any[]>(cachedResponsibles || []);
  const [events, setEvents] = useState<any[]>(cachedEvents || []);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [statusMenuOpen, setStatusMenuOpen] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [filterPriority, setFilterPriority] = useState<string>('TODOS');
  const [filterResponsible, setFilterResponsible] = useState<string>('TODOS');
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [isAIHowLoading, setIsAIHowLoading] = useState(false);
  const [isUrlLoaded, setIsUrlLoaded] = useState(false);

  // Load initial search queries from URL on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const search_q = params.get('q');
      const status_q = params.get('status');
      const priority_q = params.get('priority');
      const responsible_q = params.get('responsible');
      const date_q = params.get('date');

      if (search_q !== null) setSearchTerm(search_q);
      if (status_q !== null) setFilterStatus(status_q);
      if (priority_q !== null) setFilterPriority(priority_q);
      if (responsible_q !== null) setFilterResponsible(responsible_q);
      if (date_q !== null) setFilterDate(date_q);
    }
    setIsUrlLoaded(true);
  }, []);

  // Update URL search parameters when filters change
  useEffect(() => {
    if (!isUrlLoaded) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams();
      if (searchTerm) params.set('q', searchTerm);
      if (filterStatus && filterStatus !== 'TODOS') params.set('status', filterStatus);
      if (filterPriority && filterPriority !== 'TODOS') params.set('priority', filterPriority);
      if (filterResponsible && filterResponsible !== 'TODOS') params.set('responsible', filterResponsible);
      if (filterDate) params.set('date', filterDate);

      const qs = params.toString();
      const newUrl = window.location.pathname + (qs ? `?${qs}` : '');
      window.history.replaceState({ ...window.history.state, as: newUrl, url: newUrl }, '', newUrl);
    }
  }, [searchTerm, filterStatus, filterPriority, filterResponsible, filterDate, isUrlLoaded]);

  const STATUS_CONFIG: Record<string, { label: string, color: string }> = {
    ABERTA: { label: 'Aberta', color: 'bg-yellow-500 animate-pulse' },
    EM_ANDAMENTO: { label: 'Em Andamento', color: 'bg-surface-container-highest animate-pulse' },
    CONCLUIDA: { label: 'Concluída', color: 'bg-tertiary-container/20 text-tertiary' },
    CANCELADA: { label: 'Cancelada', color: 'bg-error-container/20 text-error opacity-50' },
  };

  const loadData = useCallback(async (silent = false) => {
    const hasCache = getCacheValue('5w1h_plans');
    if (!silent && !hasCache) setIsLoading(true);
    try {
      const [plansData, teamData, responsiblesData, eventsData] = await Promise.all([
        getActionPlans(),
        getAllTeamMembers(),
        getResponsibles(),
        getEvents()
      ]);
      setPlans(plansData);
      setTeam(teamData);
      setResponsibles(responsiblesData);
      const sanitisedEvents = Array.isArray(eventsData) ? eventsData : [];
      setEvents(sanitisedEvents);

      setCacheValue('5w1h_plans', plansData);
      setCacheValue('5w1h_team', teamData);
      setCacheValue('5w1h_responsibles', responsiblesData);
      setCacheValue('5w1h_events', sanitisedEvents);
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setIsLoading(false);
    }
  }, [getCacheValue, setCacheValue]);

  const { isOnline, pendingCount, addToQueue, processQueue } = useOfflineSync(() => {
    loadData(true);
  });

  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      processQueue({
        create: (data) => createActionPlan(data),
        update: (data) => updateActionPlan(data.id, data.updates),
        delete: (id) => deleteActionPlan(id)
      });
    }
  }, [isOnline, pendingCount, processQueue]);

  const handleStatusUpdate = (planId: string, newStatus: string) => {
    setPlans(prev =>
      prev.map(p => p.id === planId ? { ...p, status: newStatus } : p)
    );
    setStatusMenuOpen(null);

    startTransition(async () => {
      try {
        if (!navigator.onLine) {
          addToQueue({
            action: 'update',
            entity: 'actionPlan',
            data: { id: planId, updates: { status: newStatus } }
          });
        } else {
          await updateActionPlan(planId, { status: newStatus });
        }
      } catch (error) {
        console.error('Error updating status:', error);
        if (!navigator.onLine) {
          addToQueue({
            action: 'update',
            entity: 'actionPlan',
            data: { id: planId, updates: { status: newStatus } }
          });
        } else {
          await loadData(true);
        }
      }
    });
  };

  const [formData, setFormData] = useState<any>({
    what: '', why: '', where: '', when: '', who: '', how: '',
    category: 'Geral', priority: 'media', status: 'ABERTA', participants: [],
    difficulty: 'media', risk: 'adequacao', startDate: new Date().toISOString().split('T')[0],
    eventId: null, leaderId: ''
  });

  useEffect(() => {
    loadData(); // Primeiro carregamento: com loader (silent = false por padrão)
  }, [loadData]);

  // ✅ Pusher com silent=true: recebe atualizações em tempo real
  // sem apagar a tela ou mostrar o spinner
  usePusher('main-updates', 'new-action',            () => loadData(true))
  usePusher('main-updates', 'action-updated',        () => loadData(true))
  usePusher('main-updates', 'action-deleted',        () => loadData(true))
  usePusher('main-updates', 'action-updated-by-code',() => loadData(true))

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setAttachments(prev => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const toggleParticipant = (id: string) => {
    setSelectedParticipants(prev => 
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  const handleSave = () => {
    startTransition(async () => {
      const dataToSave = {
        ...formData,
        participants: selectedParticipants
      };

      try {
        if (!navigator.onLine) {
          addToQueue({
            action: editingPlan ? 'update' : 'create',
            entity: 'actionPlan',
            data: editingPlan ? { id: editingPlan.id, updates: dataToSave } : dataToSave
          });
          
          // Feedback visual imediato se offline
          if (!editingPlan) {
            setPlans(prev => [{ ...dataToSave, id: 'temp-' + Date.now(), createdAt: new Date().toISOString() }, ...prev]);
          } else {
            setPlans(prev => prev.map(p => p.id === editingPlan.id ? { ...p, ...dataToSave } : p));
          }
        } else {
          if (editingPlan) {
            await updateActionPlan(editingPlan.id, dataToSave);
          } else {
            await createActionPlan(dataToSave);
          }
        }
        await loadData(true);
        closeModal();
      } catch (error) {
        console.error('Error saving plan:', error);
        // Se erro de rede, salva na fila
        addToQueue({
          action: editingPlan ? 'update' : 'create',
          entity: 'actionPlan',
          data: editingPlan ? { id: editingPlan.id, updates: dataToSave } : dataToSave
        });
        closeModal();
      }
    });
  };

  const openCreateModal = () => {
    setEditingPlan(null);
    setFormData({
      what: '', why: '', where: '', when: '', who: '', how: '',
      category: 'Geral', priority: 'media', status: 'ABERTA', participants: [],
      difficulty: 'media', risk: 'adequacao', startDate: new Date().toISOString().split('T')[0],
      eventId: null, leaderId: ''
    });
    setSelectedParticipants([]);
    setAttachments([]);
    setIsModalOpen(true);
  };

  const openEditModal = (plan: any) => {
    setEditingPlan(plan);
    const updatedPlan = {
      ...plan,
      startDate: plan.startDate ? new Date(plan.startDate).toISOString().split('T')[0] : (plan.createdAt ? new Date(plan.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]),
      when: plan.when ? new Date(plan.when).toISOString().split('T')[0] : '',
      eventId: plan.eventId || null
    };
    setFormData(updatedPlan);
    setSelectedParticipants(plan.participants || []);
    setAttachments([]);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingPlan(null);
  };

  const handleAISuggestHow = async () => {
    if (!formData.what) {
      alert("Por favor, preencha o campo 'O Que (What)' primeiro.");
      return;
    }

    setIsAIHowLoading(true);
    try {
      const ai = new GoogleGenAI({ 
        apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY || '' 
      });

      const prompt = `Como um especialista em 5W2H industrial e processos técnicos, sugira um procedimento padrão (SOP) extremamente conciso e prático para o campo 'Como' do seguinte item:
      ITEM: "${formData.what}"
      DIFERENCIAL: Use imperativo, foco na execução e segurança. Máximo 150 caracteres.`;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt
      });

      if (response.text) {
        setFormData(prev => ({ ...prev, how: response.text.replace(/\*/g, '').trim() }));
      }
    } catch (error) {
      console.error('Error suggesting how with AI:', error);
    } finally {
      setIsAIHowLoading(false);
    }
  };

  const handleDeletePlan = (id: string) => {
    if (confirm('Tem certeza que deseja excluir este plano?')) {
      // ✅ Optimistic delete: remove da lista na hora
      setPlans(prev => prev.filter(p => p.id !== id));
      
      startTransition(async () => {
        try {
          if (!navigator.onLine) {
            addToQueue({
              action: 'delete',
              entity: 'actionPlan',
              data: id
            });
          } else {
            await deleteActionPlan(id);
          }
        } catch (error) {
          console.error('Error deleting plan:', error);
          if (!navigator.onLine) {
            addToQueue({ action: 'delete', entity: 'actionPlan', data: id });
          } else {
            await loadData(true);
          }
        }
      });
    }
  };

  const filteredPlans = (plans || []).filter(p => {
    const matchesSearch = (p.what?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
                         (p.who?.name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
                         (p.event?.title?.toLowerCase() || '').includes(searchTerm.toLowerCase());
    
    if (!matchesSearch) return false;

    if (filterStatus !== 'TODOS' && filterStatus !== 'DATA_CRIACAO') {
      if (filterStatus === 'ATRASADA') {
        const isLogicallyAtrasada = p.status !== 'CONCLUIDA' && p.when && new Date(p.when) < new Date();
        if (!(p.status === 'ATRASADA' || isLogicallyAtrasada || p.status === 'EM_ANDAMENTO' || p.status === 'ABERTA')) return false;
      } else if (p.status !== filterStatus) {
        return false;
      }
    }

    if (filterPriority !== 'TODOS' && p.priority !== filterPriority) return false;
    if (filterResponsible !== 'TODOS' && p.whoId !== filterResponsible) return false;

    if (filterDate) {
      const planDate = p.when ? new Date(p.when).toISOString().split('T')[0] : '';
      if (planDate !== filterDate) return false;
    }

    return true;
  }).sort((a, b) => {
    if (filterStatus === 'DATA_CRIACAO' || filterStatus === 'TODOS') {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    
    if (filterStatus === 'ATRASADA') {
      const isAAtrasado = a.status === 'ATRASADA' || (a.status !== 'CONCLUIDA' && a.when && new Date(a.when) < new Date());
      const isBAtrasado = b.status === 'ATRASADA' || (b.status !== 'CONCLUIDA' && b.when && new Date(b.when) < new Date());
      
      if (isAAtrasado && !isBAtrasado) return -1;
      if (!isAAtrasado && isBAtrasado) return 1;
      
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }

    return 0;
  });

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (['jpg', 'jpeg', 'png', 'gif'].includes(ext!)) return <ImageIcon className="w-4 h-4" />;
    if (['xls', 'xlsx', 'csv'].includes(ext!)) return <FileSpreadsheet className="w-4 h-4" />;
    return <FileText className="w-4 h-4" />;
  };

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h2 className="text-[2.75rem] font-extrabold tracking-tight text-on-surface leading-none">Planos de Ação 5W1H</h2>
            {!isOnline && (
              <div className="bg-error-container/20 text-error px-3 py-1 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 animate-pulse">
                <WifiOff className="w-3 h-3" />
                Modo Offline
              </div>
            )}
            {pendingCount > 0 && (
              <div className="bg-primary/20 text-primary px-3 py-1 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 animate-spin" />
                {pendingCount} Pendentes
              </div>
            )}
          </div>
          <p className="text-on-surface-variant text-sm max-w-2xl font-medium opacity-80">Gerencie, edite e feche os planos de ação gerados pelas rotas diárias.</p>
        </div>
        <button 
          onClick={openCreateModal}
          className="bg-primary-container text-on-primary-container px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 shadow-lg shadow-primary-container/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
        >
          <Plus className="w-5 h-5" />
          Novo Plano
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-4">
        <div className="md:col-span-8 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-outline" />
          <input 
            type="text" 
            placeholder="Buscar por descrição ou líder..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-surface-container-low border-none rounded-xl py-4 pl-12 pr-4 text-on-surface placeholder:text-on-surface-variant/40 focus:ring-2 focus:ring-primary/30 transition-shadow"
          />
        </div>
        <div className="md:col-span-4 relative">
          <button 
            onClick={() => setFilterMenuOpen(!filterMenuOpen)}
            className="w-full h-full bg-surface-container-low hover:bg-surface-container border border-outline-variant/15 rounded-xl flex items-center justify-center gap-3 text-on-surface-variant font-medium transition-colors p-4"
          >
            <Filter className="w-5 h-5 text-primary" />
            <span className="truncate">
              {filterStatus === 'TODOS' ? 'Filtrar Status' : 
               filterStatus === 'DATA_CRIACAO' ? 'Por Data de Criação' :
               STATUS_CONFIG[filterStatus]?.label || filterStatus}
            </span>
            <ChevronDown className={cn("w-4 h-4 transition-transform", filterMenuOpen && "rotate-180")} />
          </button>

          {filterMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setFilterMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-2 w-full bg-surface-container-high border border-outline-variant/20 rounded-xl shadow-2xl z-50 py-2 animate-in fade-in zoom-in-95 duration-200">
                <button
                  onClick={() => { setFilterStatus('TODOS'); setFilterMenuOpen(false); }}
                  className={cn(
                    "w-full text-left px-4 py-3 text-sm font-semibold transition-colors flex items-center justify-between",
                    filterStatus === 'TODOS' ? "bg-primary/10 text-primary" : "text-on-surface-variant hover:bg-white/5"
                  )}
                >
                  Todos os Planos
                  {filterStatus === 'TODOS' && <Check className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => { setFilterStatus('DATA_CRIACAO'); setFilterMenuOpen(false); }}
                  className={cn(
                    "w-full text-left px-4 py-3 text-sm font-semibold transition-colors flex items-center justify-between",
                    filterStatus === 'DATA_CRIACAO' ? "bg-primary/10 text-primary" : "text-on-surface-variant hover:bg-white/5"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    Data de Criação
                  </div>
                  {filterStatus === 'DATA_CRIACAO' && <Check className="w-4 h-4" />}
                </button>
                <div className="h-px bg-outline-variant/10 my-1 mx-2" />
                {['ABERTA', 'EM_ANDAMENTO', 'ATRASADA', 'CONCLUIDA'].map((status) => (
                  <button
                    key={status}
                    onClick={() => { setFilterStatus(status); setFilterMenuOpen(false); }}
                    className={cn(
                      "w-full text-left px-4 py-3 text-sm font-semibold transition-colors flex items-center justify-between",
                      filterStatus === status ? "bg-primary/10 text-primary" : "text-on-surface-variant hover:bg-white/5"
                    )}
                  >
                    {STATUS_CONFIG[status]?.label || status}
                    {filterStatus === status && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="relative">
          <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-primary" />
          <input 
            type="date" 
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="w-full bg-surface-container-low border border-white/5 rounded-xl py-2.5 pl-11 pr-4 text-xs font-semibold text-on-surface [color-scheme:dark] outline-none focus:ring-1 focus:ring-primary/30"
          />
          {filterDate && (
            <button onClick={() => setFilterDate('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-white"><X className="w-3 h-3" /></button>
          )}
        </div>

        <select 
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className="w-full bg-surface-container-low border border-white/5 rounded-xl py-2.5 px-4 text-xs font-semibold text-on-surface outline-none appearance-none cursor-pointer focus:ring-1 focus:ring-primary/30"
        >
          <option value="TODOS">Todas as Prioridades</option>
          <option value="URGENTE">Urgente</option>
          <option value="alta">Alta</option>
          <option value="media">Média</option>
          <option value="baixa">Baixa</option>
        </select>

        <select 
          value={filterResponsible}
          onChange={(e) => setFilterResponsible(e.target.value)}
          className="w-full bg-surface-container-low border border-white/5 rounded-xl py-2.5 px-4 text-xs font-semibold text-on-surface outline-none appearance-none cursor-pointer focus:ring-1 focus:ring-primary/30"
        >
          <option value="TODOS">Todos os Responsáveis</option>
          {responsibles.map(r => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </div>

      <div className="bg-surface-container-low rounded-2xl overflow-hidden shadow-xl border border-outline-variant/10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-high/50">
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">O que</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">Solicitado por</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">Responsável</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">Início</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">Data Limite</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-center">Prioridade</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-center">Prazo</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-center">Status</th>
                <th className="px-6 py-4 text-[0.75rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-right">Deletar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/5">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-6 py-20 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Loader2 className="w-10 h-10 text-primary animate-spin" />
                      <p className="text-on-surface-variant font-medium">Carregando planos do banco de dados...</p>
                    </div>
                  </td>
                </tr>
              ) : filteredPlans.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-20 text-center">
                    <p className="text-on-surface-variant font-medium">Nenhum plano de ação encontrado.</p>
                  </td>
                </tr>
              ) : (
                filteredPlans.map((plan) => {
                  const isAtrasada = plan.status !== 'CONCLUIDA' && plan.when && new Date(plan.when) < new Date();
                  
                  return (
                    <tr 
                      key={plan.id} 
                      onClick={() => openEditModal(plan)}
                      className="hover:bg-primary-container/5 transition-colors group cursor-pointer"
                    >
                      <td className="px-6 py-5">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-3">
                            <div className={cn(
                              "w-1.5 h-1.5 rounded-full",
                              plan.priority === 'URGENTE' ? "bg-error animate-pulse" : "bg-tertiary"
                            )}></div>
                            <div className="flex flex-col">
                              <span className="text-[10px] text-primary font-black tracking-widest opacity-70">#{plan.code || '---'}</span>
                              <span className="text-sm font-semibold text-on-surface">{plan.what}</span>
                            </div>
                          </div>
                          <div className="flex flex-col gap-1 ml-[1.125rem] mt-1">
                            {plan.risk && (
                              <span className="text-[10px] text-on-surface-variant/50 font-medium uppercase tracking-wider">
                                Risco: {plan.risk}
                              </span>
                            )}
                            {plan.event && (
                              <div className="flex items-center gap-1.5">
                                <Trophy className="w-2.5 h-2.5 text-blue-500" />
                                <span className="text-[9px] text-blue-500 font-black uppercase tracking-widest bg-blue-500/10 px-1.5 py-0.5 rounded">
                                  Evento: {plan.event.title}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-2">
                          <div className="relative w-7 h-7 rounded-full bg-surface-container-highest flex items-center justify-center text-[10px] font-bold text-primary overflow-hidden shrink-0">
                            {plan.leader?.image ? (
                              <Image 
                                src={plan.leader.image} 
                                alt="" 
                                fill
                                className="object-cover" 
                                referrerPolicy="no-referrer" 
                              />
                            ) : (
                              plan.leader?.name?.charAt(0) || 'S'
                            )}
                          </div>
                          <span className="text-sm text-on-surface-variant font-medium">{plan.leader?.name || 'Sistema'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-2">
                          <div className="relative w-7 h-7 rounded-full bg-surface-container-highest flex items-center justify-center text-[10px] font-bold text-primary overflow-hidden shrink-0">
                            {plan.who?.image ? (
                              <Image 
                                src={plan.who.image} 
                                alt="" 
                                fill
                                className="object-cover" 
                                referrerPolicy="no-referrer" 
                              />
                            ) : (
                              plan.who?.name?.charAt(0) || '?'
                            )}
                          </div>
                          <span className="text-sm text-on-surface-variant">{plan.who?.name || 'Não atribuído'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <span className="text-sm font-mono text-on-surface-variant">
                          {plan.startDate ? <FormattedDate date={plan.startDate} /> : <FormattedDate date={plan.createdAt} />}
                        </span>
                      </td>
                      <td className="px-6 py-5">
                        <span className="text-sm font-mono text-on-surface-variant">
                          {plan.when ? <FormattedDate date={plan.when} /> : '-'}
                        </span>
                      </td>
                      <td className="px-6 py-5 text-center">
                        <span className={cn(
                          "inline-flex px-2 py-1 rounded text-[10px] font-black uppercase tracking-tighter",
                          plan.priority === 'URGENTE' ? "bg-error-container/20 text-error" : "bg-primary-container/20 text-primary"
                        )}>
                          {plan.priority}
                        </span>
                      </td>
                      <td className="px-6 py-5 text-center">
                        <span className={cn(
                          "inline-flex px-3 py-1 rounded-full text-[11px] font-bold uppercase",
                          isAtrasada ? "bg-error/20 text-error animate-pulse" : "bg-green-500/20 text-green-400"
                        )}>
                          {isAtrasada ? "Atrasada" : "No Prazo"}
                        </span>
                      </td>
                      <td className="px-6 py-5 text-center relative" onClick={(e) => e.stopPropagation()}>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setStatusMenuOpen(statusMenuOpen === plan.id ? null : plan.id);
                          }}
                          className={cn(
                            "inline-flex px-3 py-1 rounded-full text-[11px] font-bold uppercase transition-all hover:scale-105 active:scale-95",
                            STATUS_CONFIG[plan.status]?.color || "bg-surface-container-highest text-primary"
                          )}
                        >
                          {STATUS_CONFIG[plan.status]?.label || plan.status.replace('_', ' ')}
                        </button>

                        {statusMenuOpen === plan.id && (
                          <>
                            <div 
                              className="fixed inset-0 z-40" 
                              onClick={() => setStatusMenuOpen(null)}
                            />
                            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-56 bg-surface-container-high border border-outline-variant/20 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                              <div className="p-1.5 grid grid-cols-1 gap-1 max-h-[300px] overflow-y-auto custom-scrollbar">
                                {Object.entries(STATUS_CONFIG).map(([value, config]) => (
                                  <button
                                    key={value}
                                    onClick={() => handleStatusUpdate(plan.id, value)}
                                    className={cn(
                                      "flex items-center justify-between px-3 py-2 rounded-lg text-[10px] font-bold uppercase transition-colors",
                                      plan.status === value ? "bg-primary/10 text-primary" : "hover:bg-white/5 text-on-surface-variant"
                                    )}
                                  >
                                    <span>{config.label}</span>
                                    {plan.status === value && <Check className="w-3 h-3" />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-6 py-5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeletePlan(plan.id);
                            }}
                            disabled={isPending}
                            className="text-on-surface-variant hover:text-error transition-colors p-2 rounded-lg hover:bg-error/10 disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-4 bg-surface-container-high/30 border-t border-outline-variant/5 flex items-center justify-between">
          <span className="text-xs text-on-surface-variant">Mostrando {filteredPlans.length} de {plans.length} planos ativos</span>
          <div className="flex gap-2">
            <button className="p-1 rounded bg-surface-container hover:bg-surface-container-highest disabled:opacity-30">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button className="p-1 rounded bg-surface-container hover:bg-surface-container-highest">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <Modal 
        isOpen={isModalOpen} 
        onClose={closeModal} 
        title={editingPlan ? `Editar Plano #${editingPlan.code || '---'}` : "Novo Plano 5W1H"}
      >
        <div className="space-y-6">
          {editingPlan && (
            <div className="p-4 rounded-xl bg-surface-container-highest/50 border border-outline-variant/10 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <UserCircle className="w-3.5 h-3.5" />
                  <span>Solicitado por: <span className="text-on-surface font-semibold">{(editingPlan as any).leader?.name || 'Sistema'}</span></span>
                </div>
                <span className="text-[10px] bg-primary/20 text-primary px-2 py-0.5 rounded font-black">CÓDIGO: {editingPlan.code}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <Calendar className="w-3.5 h-3.5" />
                <span>Data de abertura: <span className="text-on-surface font-semibold">{new Date((editingPlan as any).createdAt).toLocaleDateString('pt-BR')} às {new Date((editingPlan as any).createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></span>
              </div>
              {editingPlan?.event && (
                <div className="mt-1 flex items-center gap-2 text-xs text-blue-500 font-bold uppercase tracking-widest bg-blue-500/10 p-2 rounded-lg">
                  <Trophy className="w-4 h-4" />
                  <span>Vinculado ao Evento: {editingPlan.event.title}</span>
                </div>
              )}
            </div>
          )}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">O Que? (What)</label>
              <input 
                type="text" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                placeholder="Ex: Vazamento de óleo" 
                value={formData.what}
                onChange={(e) => setFormData({...formData, what: e.target.value})}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Por Que? (Why)</label>
              <input 
                type="text" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                placeholder="Desgaste na junta" 
                value={formData.why}
                onChange={(e) => setFormData({...formData, why: e.target.value})}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Status</label>
              <select 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                value={formData.status}
                onChange={(e) => setFormData({...formData, status: e.target.value})}
              >
                <option value="ABERTA" className="bg-[#0f1115]">ABERTA</option>
                <option value="EM_ANDAMENTO" className="bg-[#0f1115]">EM ANDAMENTO</option>
                <option value="CONCLUIDA" className="bg-[#0f1115]">CONCLUÍDA</option>
                <option value="ADIADA" className="bg-[#0f1115]">ADIADA</option>
                <option value="AGUARDANDO_LIBERACAO" className="bg-[#0f1115]">AGUARDANDO LIBERAÇÃO</option>
                <option value="AGUARDANDO_OS" className="bg-[#0f1115]">AGUARDANDO OS</option>
                <option value="ATRASADA" className="bg-[#0f1115]">ATRASADA</option>
                <option value="CANCELADA" className="bg-[#0f1115]">CANCELADA</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2 font-sans">Evento Estratégico (Opcional)</label>
              <select 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer font-sans"
                value={formData.eventId || ''}
                onChange={(e) => setFormData({...formData, eventId: e.target.value || null})}
              >
                <option value="" className="bg-[#0f1115] text-white/60">Nenhum evento / Avulso</option>
                {events.map((ev: any) => (
                  <option key={ev.id} value={ev.id} className="bg-[#0f1115]">
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Responsável (Owner)</label>
              <div className="relative">
                <select 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 pl-12 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                  value={formData.whoId || ''}
                  onChange={(e) => {
                    const member = responsibles.find(m => m.id === e.target.value);
                    if (member) setFormData({...formData, whoId: member.id, who: member.name});
                  }}
                >
                  <option value="" className="bg-[#0f1115]">Selecione o Responsável</option>
                  {responsibles.map(member => (
                    <option key={member.id} value={member.id} className="bg-[#0f1115]">
                      {member.name} ({member.role}{member.setor ? ` de ${member.setor}` : ''})
                    </option>
                  ))}
                </select>
                <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none">
                  {formData.whoId && responsibles.find(m => m.id === formData.whoId)?.image && (
                    <div className="w-6 h-6 rounded-full overflow-hidden border border-white/10 relative">
                      <Image 
                        src={responsibles.find(m => m.id === formData.whoId)!.image!} 
                        alt="" 
                        fill
                        className="object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                </div>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">
                  <Plus className="w-4 h-4 rotate-45" />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Solicitante (Requester)</label>
              <div className="relative">
                <select 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 pl-12 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                  value={formData.leaderId || ''}
                  onChange={(e) => {
                    setFormData({...formData, leaderId: e.target.value});
                  }}
                >
                  <option value="" className="bg-[#0f1115]">Selecione o Solicitante</option>
                  {responsibles.map(member => (
                    <option key={member.id} value={member.id} className="bg-[#0f1115]">
                      {member.name} ({member.role}{member.setor ? ` de ${member.setor}` : ''})
                    </option>
                  ))}
                </select>
                <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none">
                  {formData.leaderId && responsibles.find(m => m.id === formData.leaderId)?.image && (
                    <div className="w-6 h-6 rounded-full overflow-hidden border border-white/10 relative">
                      <Image 
                        src={responsibles.find(m => m.id === formData.leaderId)!.image!} 
                        alt="" 
                        fill
                        className="object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                </div>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">
                  <Plus className="w-4 h-4 rotate-45" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2">Onde? (Where)</label>
            <input 
              type="text" 
              className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
              placeholder="Setor / Máquina" 
              value={formData.where}
              onChange={(e) => setFormData({...formData, where: e.target.value})}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2">Quem mais participará? (Who)</label>
            <div className="bg-black/40 border border-white/10 rounded-xl p-2 max-h-48 overflow-y-auto custom-scrollbar space-y-1">
              {team.length === 0 ? (
                <div className="p-4 text-center text-white/20 text-xs italic">Nenhum membro cadastrado</div>
              ) : (
                team.map(member => (
                  <label key={member.id} className="flex items-center gap-3 cursor-pointer hover:bg-white/5 p-3 rounded-lg transition-colors">
                    <div className={cn(
                      "w-5 h-5 rounded border flex items-center justify-center transition-all",
                      selectedParticipants.includes(member.id) 
                        ? "bg-primary border-primary" 
                        : "border-white/20 bg-transparent"
                    )}>
                      {selectedParticipants.includes(member.id) && <Plus className="w-3 h-3 text-white" />}
                    </div>
                    <input 
                      type="checkbox" 
                      className="hidden"
                      checked={selectedParticipants.includes(member.id)}
                      onChange={() => toggleParticipant(member.id)}
                    />
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-white/90">{member.name}</span>
                      <span className="text-[10px] text-white/40 uppercase tracking-wider">{member.role}</span>
                    </div>
                  </label>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Prioridade</label>
              <select 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                value={formData.priority}
                onChange={(e) => setFormData({...formData, priority: e.target.value})}
              >
               <option value="baixa" className="bg-[#0f1115] text-white">Baixa</option>
<option value="media" className="bg-[#0f1115]">Média</option>
<option value="alta" className="bg-[#0f1115] text-orange-500">Alta</option>
<option value="URGENTE" className="bg-[#0f1115] text-red-500">URGENTE</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Risco</label>
              <select 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                value={formData.risk}
                onChange={(e) => setFormData({...formData, risk: e.target.value})}
              >
                <option value="adequacao" className="bg-[#0f1115]">Adequação</option>
                <option value="seguranca" className="bg-[#0f1115]">Segurança</option>
                <option value="qualidade" className="bg-[#0f1115]">Qualidade</option>
                <option value="produtividade" className="bg-[#0f1115]">Produtividade</option>
                <option value="custo" className="bg-[#0f1115]">Custo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Data de Início</label>
              <input 
                type="date" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none [color-scheme:dark]" 
                value={formData.startDate}
                onChange={(e) => setFormData({...formData, startDate: e.target.value})}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Data Limite (When)</label>
              <input 
                type="date" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none [color-scheme:dark]" 
                value={formData.when}
                onChange={(e) => setFormData({...formData, when: e.target.value})}
              />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-semibold text-white/70">Como? (How)</label>
                <button 
                  onClick={handleAISuggestHow}
                  disabled={isAIHowLoading}
                  className="text-[10px] bg-blue-500/20 text-blue-400 px-2 py-1 rounded font-black hover:bg-blue-500/30 transition-colors flex items-center gap-1 disabled:opacity-50"
                  type="button"
                >
                  {isAIHowLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                  ✨ Sugerir com IA
                </button>
              </div>
              <input 
                type="text" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                placeholder="Ação a ser tomada" 
                value={formData.how}
                onChange={(e) => setFormData({...formData, how: e.target.value})}
              />
            </div>

          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2">Anexar Evidência (Foto/Arquivo)</label>
            <div className="flex items-center gap-4">
              <div className="relative flex-1 group">
                <input 
                  type="file" 
                  multiple 
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                />
                <div className="bg-black/40 border border-white/10 rounded-xl p-4 flex items-center justify-between group-hover:bg-white/5 transition-colors">
                  <span className="text-sm text-white/40">
                    {attachments.length === 0 ? "Nenhum ficheiro selecionado" : `${attachments.length} ficheiro(s) selecionado(s)`}
                  </span>
                  <button className="bg-white/5 px-4 py-1.5 rounded-lg text-xs font-bold text-white/60 group-hover:text-white transition-colors">
                    Escolher ficheiro
                  </button>
                </div>
              </div>
              <div className="bg-black/40 border border-white/10 p-4 rounded-xl text-white/60 hover:text-white hover:bg-white/5 transition-all cursor-pointer group">
                <ImageIcon className="w-6 h-6 group-hover:scale-110 transition-transform" />
              </div>
            </div>
            {attachments.length > 0 && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {attachments.map((file, index) => (
                  <div key={index} className="flex items-center justify-between bg-white/5 p-3 rounded-xl border border-white/5 group">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="text-primary">{getFileIcon(file.name)}</div>
                      <span className="text-xs text-white/70 truncate max-w-[150px]">{file.name}</span>
                    </div>
                    <button onClick={() => removeAttachment(index)} className="text-white/40 hover:text-error transition-colors p-1">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 flex justify-end gap-4">
            <button 
              onClick={closeModal}
              className="px-8 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
            >
              Cancelar
            </button>
            <button 
              onClick={handleSave}
              className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-blue-500/20 transition-all active:scale-95"
            >
              {editingPlan ? "Salvar Alterações" : "Salvar Plano"}
            </button>
          </div>
        </div>
      </Modal>
    </MainLayout>
  );
}
