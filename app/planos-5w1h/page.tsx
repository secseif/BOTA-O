'use client';

import { useState, useEffect, useTransition } from 'react';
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
  ChevronDown
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TeamMember, initialTeam } from '@/lib/data';
import { getActionPlans, createActionPlan, updateActionPlan, deleteActionPlan, bulkImportActionPlans } from '@/app/actions/plans';
import { getResponsibles, getAllTeamMembers } from '@/app/actions/users';
import { FormattedDate } from '@/components/FormattedDate';
import { toast } from 'sonner';

export default function ActionPlansPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [editingPlan, setEditingPlan] = useState<any | null>(null);
  const [team, setTeam] = useState<any[]>([]);
  const [responsibles, setResponsibles] = useState<any[]>([]);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [statusMenuOpen, setStatusMenuOpen] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  const STATUS_CONFIG: Record<string, { label: string, color: string }> = {
    EM_ANDAMENTO: { label: 'Em Andamento', color: 'bg-blue-500/20 text-blue-400' },
    CONCLUIDA: { label: 'Concluída', color: 'bg-tertiary-container/20 text-tertiary' },
    ATRASADA: { label: 'Atrasada', color: 'bg-error-container/20 text-error' },
    CANCELADA: { label: 'Cancelada', color: 'bg-error-container/20 text-error opacity-50' },
  };

  const handleStatusUpdate = (planId: string, newStatus: string) => {
    startTransition(async () => {
      try {
        await updateActionPlan(planId, { status: newStatus });
        await loadData();
        setStatusMenuOpen(null);
      } catch (error) {
        console.error('Error updating status:', error);
      }
    });
  };

  const [formData, setFormData] = useState<any>({
    what: '', why: '', where: '', when: '', who: '', how: '',
    category: 'Geral', priority: 'media', prioritySLA: 'MEDIO_15D', status: 'EM_ANDAMENTO', participants: [],
    difficulty: 'media', risk: 'adequacao'
  });

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [plansData, teamData, responsiblesData] = await Promise.all([
        getActionPlans(),
        getAllTeamMembers(),
        getResponsibles()
      ]);
      
      setPlans(plansData);
      setTeam(teamData);
      setResponsibles(responsiblesData);
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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
      try {
        if (editingPlan) {
          await updateActionPlan(editingPlan.id, {
            ...formData,
            participants: selectedParticipants
          });
        } else {
          await createActionPlan({
            ...formData,
            participants: selectedParticipants
          });
        }
        await loadData();
        closeModal();
      } catch (error) {
        console.error('Error saving plan:', error);
      }
    });
  };

  const openCreateModal = () => {
    setEditingPlan(null);
    setFormData({
      what: '', why: '', where: '', when: '', who: '', how: '',
      category: 'Geral', priority: 'media', status: 'EM_ANDAMENTO', participants: [],
      difficulty: 'media', risk: 'adequacao'
    });
    setSelectedParticipants([]);
    setAttachments([]);
    setIsModalOpen(true);
  };

  const openEditModal = (plan: any) => {
    setEditingPlan(plan);
    setFormData(plan);
    setSelectedParticipants(plan.participants || []);
    setAttachments([]); // In a real app, we'd load existing attachments
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingPlan(null);
  };

  const handleDeletePlan = (id: string) => {
    if (confirm('Tem certeza que deseja excluir este plano?')) {
      startTransition(async () => {
        try {
          await deleteActionPlan(id);
          await loadData();
        } catch (error) {
          console.error('Error deleting plan:', error);
        }
      });
    }
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    
    // Import dinâmico para evitar erros de build
    const Papa = (await import('papaparse')).default;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const mappedData = results.data.map((row: any) => ({
            what: row['Nome da tarefa'] || row['what'],
            category: row['Nome do Bucket'] || row['category'],
            status: row['Progresso'] || row['status'],
            priority: row['Prioridade'] || row['priority'],
            whoName: row['Atribuído a'] || row['who'],
            when: row['Data de conclusão'] || row['when'],
            where: row['Nome do Bucket'] || 'Planner Import',
            why: 'Importado via Planilha',
            how: 'Executar conforme planejado'
          }));

          const response = await bulkImportActionPlans(mappedData);
          if (response.success) {
            toast.success(`${response.count} planos importados com sucesso!`);
            await loadData();
          } else {
            toast.error(response.error || 'Erro ao importar planos');
          }
        } catch (error) {
          console.error('Import error:', error);
          toast.error('Erro ao processar arquivo');
        } finally {
          setIsImporting(false);
          if (e.target) e.target.value = '';
        }
      },
      error: (error) => {
        console.error('PapaParse error:', error);
        toast.error('Erro ao ler arquivo CSV');
        setIsImporting(false);
      }
    });
  };

  const filteredPlans = (plans || []).filter(p => 
    (p.what?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
    (p.who?.name?.toLowerCase() || '').includes(searchTerm.toLowerCase())
  );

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
          <h2 className="text-3xl font-black tracking-tighter text-on-surface leading-none mb-1 italic uppercase">Planos de Ação <span className="text-blue-500">5W1H</span></h2>
          <p className="text-on-surface-variant text-[10px] max-w-2xl font-bold opacity-60 uppercase tracking-[0.2em]">Gerencie, edite e feche os planos de ação gerados pelas rotas diárias.</p>
        </div>
        <div className="flex gap-3">
          <div className="relative">
            <input 
              type="file" 
              accept=".csv" 
              onChange={handleImportCSV} 
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              disabled={isImporting}
            />
            <button 
              className={cn(
                "bg-surface-container-high text-on-surface px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 border border-outline-variant/20 transition-all",
                isImporting && "opacity-50 cursor-not-allowed"
              )}
            >
              {isImporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <CloudUpload className="w-5 h-5" />}
              Importar CSV
            </button>
          </div>
          <button 
            onClick={openCreateModal}
            className="bg-primary-container text-on-primary-container px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 shadow-lg shadow-primary-container/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            <Plus className="w-5 h-5" />
            Novo Plano
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-6">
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
        <div className="md:col-span-4">
          <button className="w-full h-full bg-surface-container-low hover:bg-surface-container border border-outline-variant/15 rounded-xl flex items-center justify-center gap-3 text-on-surface-variant font-medium transition-colors">
            <Filter className="w-5 h-5" />
            Filtrar Status
          </button>
        </div>
      </div>

      <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-xl border border-outline-variant/10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-high/50">
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">O que (What)</th>
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">Responsável (Who)</th>
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70">Data Limite (When)</th>
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-center">Prioridade</th>
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-center">Prazo</th>
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-center">Status</th>
                <th className="px-4 py-3 text-[0.65rem] font-bold uppercase tracking-widest text-on-surface-variant opacity-70 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/5">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Loader2 className="w-8 h-8 text-primary animate-spin" />
                      <p className="text-on-surface-variant text-xs font-medium">Carregando planos...</p>
                    </div>
                  </td>
                </tr>
              ) : filteredPlans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <p className="text-on-surface-variant text-xs font-medium">Nenhum plano de ação encontrado.</p>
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
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <div className={cn(
                              "w-1 h-1 rounded-full",
                              plan.priority === 'URGENTE' ? "bg-error animate-pulse" : "bg-tertiary"
                            )}></div>
                            <span className="text-xs font-semibold text-on-surface">{plan.what}</span>
                          </div>
                          {plan.risk && (
                            <span className="text-[9px] text-on-surface-variant/50 ml-3 mt-0.5 font-medium uppercase tracking-wider">
                              {plan.risk}
                            </span>
                          )}
                        </div>
                      </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="relative w-6 h-6 rounded-full bg-surface-container-highest flex items-center justify-center text-[9px] font-bold text-primary overflow-hidden shrink-0">
                          {plan.who?.image ? (
                            <Image 
                              src={plan.who.image} 
                              alt="" 
                              width={24}
                              height={24}
                              className="w-full h-full object-cover" 
                              referrerPolicy="no-referrer" 
                            />
                          ) : (
                            plan.who?.name?.charAt(0) || '?'
                          )}
                        </div>
                        <span className="text-xs text-on-surface-variant truncate max-w-[100px]">{plan.who?.name || 'Não atribuído'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-mono text-on-surface-variant">
                        {plan.when ? <FormattedDate date={plan.when} /> : '-'}
                      </span>
                    </td>
                      <td className="px-4 py-3 text-center">
                        <span className={cn(
                          "inline-flex px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tighter",
                          plan.priority === 'URGENTE' ? "bg-error-container/20 text-error" : "bg-primary-container/20 text-primary"
                        )}>
                          {plan.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={cn(
                          "inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold uppercase",
                          isAtrasada ? "bg-error/20 text-error" : "bg-green-500/20 text-green-400"
                        )}>
                          {isAtrasada ? "Atrasada" : "No Prazo"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center relative" onClick={(e) => e.stopPropagation()}>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setStatusMenuOpen(statusMenuOpen === plan.id ? null : plan.id);
                          }}
                          className={cn(
                            "inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold uppercase transition-all hover:scale-105 active:scale-95",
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
                            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1 w-48 bg-surface-container-high border border-outline-variant/20 rounded-lg shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                              <div className="p-1 grid grid-cols-1 gap-0.5 max-h-[250px] overflow-y-auto custom-scrollbar">
                                {Object.entries(STATUS_CONFIG).map(([value, config]) => (
                                  <button
                                    key={value}
                                    onClick={() => handleStatusUpdate(plan.id, value)}
                                    className={cn(
                                      "flex items-center justify-between px-2 py-1.5 rounded-md text-[9px] font-bold uppercase transition-colors",
                                      plan.status === value ? "bg-primary/10 text-primary" : "hover:bg-white/5 text-on-surface-variant"
                                    )}
                                  >
                                    <span>{config.label}</span>
                                    {plan.status === value && <Check className="w-2.5 h-2.5" />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}
                      </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeletePlan(plan.id);
                          }}
                          disabled={isPending}
                          className="text-on-surface-variant hover:text-error transition-colors p-1.5 rounded-md hover:bg-error/10 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
        <div className="px-4 py-2 bg-surface-container-high/30 border-t border-outline-variant/5 flex items-center justify-between">
          <span className="text-[10px] text-on-surface-variant">Mostrando {filteredPlans.length} de {plans.length} planos</span>
          <div className="flex gap-1">
            <button className="p-1 rounded bg-surface-container hover:bg-surface-container-highest disabled:opacity-30">
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button className="p-1 rounded bg-surface-container hover:bg-surface-container-highest">
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      <Modal 
        isOpen={isModalOpen} 
        onClose={closeModal} 
        title={editingPlan ? "Editar Plano 5W1H" : "Novo Plano 5W1H"}
      >
        <div className="space-y-6">
          {editingPlan && (
            <div className="p-4 rounded-xl bg-surface-container-highest/50 border border-outline-variant/10 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <UserCircle className="w-3.5 h-3.5" />
                <span>Aberto por: <span className="text-on-surface font-semibold">{(editingPlan as any).leader?.name || 'Sistema'}</span></span>
              </div>
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <Calendar className="w-3.5 h-3.5" />
                <span>Data de abertura: <span className="text-on-surface font-semibold">{new Date((editingPlan as any).createdAt).toLocaleDateString('pt-BR')} às {new Date((editingPlan as any).createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></span>
              </div>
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
                <option value="EM_ANDAMENTO" className="bg-[#0f1115]">EM ANDAMENTO</option>
                <option value="CONCLUIDA" className="bg-[#0f1115]">CONCLUÍDA</option>
                <option value="ATRASADA" className="bg-[#0f1115]">ATRASADA</option>
                <option value="CANCELADA" className="bg-[#0f1115]">CANCELADA</option>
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
                    <div className="w-6 h-6 rounded-full overflow-hidden border border-white/10">
                      <Image 
                        src={responsibles.find(m => m.id === formData.whoId)!.image!} 
                        alt="" 
                        width={24} 
                        height={24} 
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
              <label className="block text-sm font-semibold text-white/70 mb-2">Onde? (Where)</label>
              <input 
                type="text" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                placeholder="Setor / Máquina" 
                value={formData.where}
                onChange={(e) => setFormData({...formData, where: e.target.value})}
              />
            </div>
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
              <label className="block text-sm font-semibold text-white/70 mb-2">Prioridade (SLA)</label>
              <select 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                value={formData.prioritySLA}
                onChange={(e) => {
                  const val = e.target.value;
                  let p = 'media';
                  if (val === 'URGENTE_24H') p = 'URGENTE';
                  else if (val === 'IMPORTANTE_7D') p = 'alta';
                  else if (val === 'MEDIO_15D') p = 'media';
                  else p = 'baixa';
                  setFormData({...formData, prioritySLA: val, priority: p});
                }}
              >
                <option value="URGENTE_24H" className="bg-[#0f1115]">URGENTE (24H)</option>
                <option value="IMPORTANTE_7D" className="bg-[#0f1115]">IMPORTANTE (7 DIAS)</option>
                <option value="MEDIO_15D" className="bg-[#0f1115]">MÉDIO (15 DIAS)</option>
                <option value="VERIFICACAO_MAIOR_15D" className="bg-[#0f1115]">VERIFICAÇÃO (&gt;15 DIAS)</option>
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
              <label className="block text-sm font-semibold text-white/70 mb-2">Quando? (When)</label>
              <input 
                type="date" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none [color-scheme:dark]" 
                value={formData.when}
                onChange={(e) => setFormData({...formData, when: e.target.value})}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Como? (How)</label>
              <input 
                type="text" 
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                placeholder="Ação a ser tomada" 
                value={formData.how}
                onChange={(e) => setFormData({...formData, how: e.target.value})}
              />
            </div>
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
