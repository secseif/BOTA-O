'use client';

import { useState, useEffect } from 'react';
import { CheckCircle2, MoreVertical, Edit2, Play, Check, X, CloudUpload, FileText, Image as ImageIcon, FileSpreadsheet, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/Modal';
import { TeamMember, initialTeam } from '@/lib/data';

interface ActionPlan {
  id: string;
  what: string;
  category: string;
  who: string;
  priority: 'URGENTE' | 'MÉDIO' | 'BAIXO';
  status: 'ABERTA' | 'EM_ANDAMENTO' | 'CONCLUÍDA' | 'ATRASADA' | 'CANCELADA';
  why?: string;
  where?: string;
  when?: string;
  how?: string;
  custo?: string;
  participants?: string[];
  eventId?: string;
  eventName?: string;
}

const initialPlans: ActionPlan[] = [
  { id: '1', what: 'beber cerveja', category: 'Plano Social Interno', who: 'Eng. Marcos', priority: 'URGENTE', status: 'INICIAR', why: 'Comemoração', where: 'Buteco', when: '2026-03-24', how: 'Reunião' },
  { id: '2', what: 'Limpar reator 163-v2', category: 'Manutenção Preventiva', who: 'Eng. Marcos', priority: 'URGENTE', status: 'CONCLUÍDA', why: 'Preventiva', where: 'Reator', when: '2026-03-15', how: 'Química' },
  { id: '3', what: 'Limpar reator 163-v1', category: 'Manutenção Preventiva', who: 'Eng. Marcos', priority: 'MÉDIO', status: 'CONCLUÍDA', why: 'Preventiva', where: 'Reator', when: '2026-03-31', how: 'Química' },
];

export function ActionPlanTable() {
  const [plans, setPlans] = useState<ActionPlan[]>([]);
  const [editingPlan, setEditingPlan] = useState<ActionPlan | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPlansFromDB = async () => {
    try {
      const res = await fetch('/api/plans');
      if (res.ok) {
        const data = await res.json();
        // Map DB fields to UI fields
        const mappedPlans = data.map((p: any) => ({
          id: p.id,
          what: p.what,
          why: p.why,
          where: p.where,
          when: p.when?.split('T')[0],
          who: p.who?.name || 'N/A',
          how: p.how,
          custo: p.custo || p.budget,
          category: 'Geral', // Default
          priority: p.prioritySLA === 'URGENTE_24H' ? 'URGENTE' : p.prioritySLA === 'IMPORTANTE_7D' ? 'MÉDIO' : 'BAIXO',
          status: p.status === 'CONCLUIDA' ? 'CONCLUÍDA' : p.status === 'EM_ANDAMENTO' ? 'EM_ANDAMENTO' : p.status === 'ABERTA' ? 'ABERTA' : 'ATRASADA',
          participants: [],
          eventId: p.eventId,
          eventName: p.event?.title
        }));
        setPlans(mappedPlans);
      }
    } catch (error) {
      console.error('Error loading plans from DB:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Load team from DB instead of localStorage to ensure new members appear
    const loadTeam = async () => {
      try {
        const res = await fetch('/api/users');
        if (res.ok) {
          const data = await res.json();
          setTeam(data.map((u: any) => ({
            id: u.id,
            name: u.name,
            position: u.role,
            whatsapp: u.whatsapp || '',
            image: u.image
          })));
        } else {
          setTeam(initialTeam);
        }
      } catch (error) {
        console.error('Error loading team:', error);
        setTeam(initialTeam);
      }
    };

    const timer = setTimeout(() => {
      loadTeam();
      loadPlansFromDB();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleStatusChange = async (id: string, newStatus: ActionPlan['status']) => {
    // Optimistic update
    const oldPlans = [...plans];
    const updatedPlans = plans.map(p => p.id === id ? { ...p, status: newStatus } : p);
    setPlans(updatedPlans);

    try {
      const dbStatus = newStatus === 'EM_ANDAMENTO' ? 'EM_ANDAMENTO' : 'CONCLUIDA';
      const res = await fetch('/api/plans', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: dbStatus }),
      });
      if (!res.ok) throw new Error('Failed to update status');
    } catch (error) {
      console.error(error);
      setPlans(oldPlans); // Rollback
    }
  };

  const handleSaveEdit = async () => {
    if (!editingPlan) return;
    
    try {
      const dbStatus = editingPlan.status === 'EM_ANDAMENTO' ? 'EM_ANDAMENTO' : 'CONCLUIDA';
      const res = await fetch('/api/plans', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingPlan.id,
          what: editingPlan.what,
          why: editingPlan.why,
          where: editingPlan.where,
          when: editingPlan.when,
          how: editingPlan.how,
          status: dbStatus
        }),
      });
      if (res.ok) {
        loadPlansFromDB();
        setEditingPlan(null);
      }
    } catch (error) {
      console.error('Error saving edit:', error);
    }
  };

  // Listen for updates from other pages
  useEffect(() => {
    window.addEventListener('plansUpdated', loadPlansFromDB);
    return () => window.removeEventListener('plansUpdated', loadPlansFromDB);
  }, []);

  const toggleParticipant = (id: string) => {
    setSelectedParticipants(prev => 
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  const handleWhatsAppShare = (plan: ActionPlan) => {
    const leader = team.find(m => m.name === plan.who);
    const phoneNumber = leader?.whatsapp || '';
    
    const message = `*Plano de Ação 5W1H*%0A%0A` +
      `*O Que:* ${plan.what}%0A` +
      `*Por Que:* ${plan.why || 'N/A'}%0A` +
      `*Onde:* ${plan.where || 'N/A'}%0A` +
      `*Quando:* ${plan.when || 'N/A'}%0A` +
      `*Quem:* ${plan.who}%0A` +
      `*Como:* ${plan.how || 'N/A'}%0A%0A` +
      `*Prioridade:* ${plan.priority}%0A` +
      `*Status:* ${plan.status}`;

    const url = `https://wa.me/${phoneNumber.replace(/\D/g, '')}?text=${message}`;
    window.open(url, '_blank');
  };

  return (
    <div className="bg-surface-container-low rounded-xl overflow-hidden flex flex-col border border-outline-variant/10">
      <div className="p-6 bg-surface-container-high/50 flex justify-between items-center">
        <div>
          <h4 className="text-lg font-bold text-on-surface tracking-tight">Prioridades de Ação (5W1H)</h4>
          <p className="text-xs text-on-surface-variant font-medium">Cronograma de execuções prioritárias</p>
        </div>
        <span className="text-[10px] font-bold tracking-widest uppercase text-primary border border-primary/30 px-3 py-1 rounded-full">SEMANA ATUAL</span>
      </div>
      
      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="bg-surface-container-low">
              <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant opacity-60">Tarefa / Atividade</th>
              <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant opacity-60">Responsável</th>
              <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant opacity-60 text-center">Prioridade</th>
              <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant opacity-60 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/5">
            {plans.map((plan) => (
              <tr key={plan.id} className="hover:bg-primary-container/5 transition-colors group">
                <td className="px-6 py-5">
                  <div className="flex flex-col">
                    <p className={cn("text-sm font-bold text-on-surface flex items-center gap-2", plan.status === 'CONCLUÍDA' && "opacity-60")}>
                      {plan.what}
                      {plan.eventName && (
                        <span className="text-[8px] font-black bg-blue-500/10 text-blue-500 px-1.5 py-0.5 rounded border border-blue-500/20 uppercase tracking-tighter">
                          Evento: {plan.eventName}
                        </span>
                      )}
                    </p>
                    {plan.custo && (
                      <span className="text-[10px] text-green-500 font-bold">Custo: {plan.custo}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-[10px] text-on-surface-variant font-black uppercase tracking-tighter opacity-50">Risco: {plan.category}</p>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className={cn("flex items-center gap-2", plan.status === 'CONCLUÍDA' && "opacity-60")}>
                    <div className="w-6 h-6 rounded-full bg-surface-container-highest flex items-center justify-center text-[10px] font-bold border border-outline-variant/20">
                      {plan.who.charAt(0)}
                    </div>
                    <span className="text-sm text-on-surface-variant">{plan.who}</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className={cn(
                    "px-3 py-1 rounded text-[10px] font-black",
                    plan.priority === 'URGENTE' ? "bg-error/10 text-error" : "bg-tertiary/10 text-tertiary",
                    plan.status === 'CONCLUÍDA' && "opacity-60"
                  )}>
                    {plan.priority}
                  </span>
                </td>
                <td className="px-6 py-5 text-right">
                  <div className="flex justify-end items-center gap-3">
                    {plan.status === 'CONCLUÍDA' ? (
                      <span className="flex items-center gap-1 text-xs font-bold text-tertiary">
                        <CheckCircle2 className="w-4 h-4" />
                        Concluída
                      </span>
                    ) : plan.status === 'EM_ANDAMENTO' ? (
                       <button 
                        onClick={() => handleStatusChange(plan.id, 'CONCLUÍDA')}
                        className="flex items-center gap-1 text-xs font-bold text-emerald-500 hover:scale-105 transition-transform"
                      >
                        <Check className="w-4 h-4" />
                        Finalizar
                      </button>
                    ) : (
                      <button 
                        onClick={() => handleStatusChange(plan.id, 'EM_ANDAMENTO')}
                        className="flex items-center gap-1 text-xs font-bold text-blue-500 hover:scale-105 transition-transform"
                      >
                        <Play className="w-4 h-4" />
                        Iniciar
                      </button>
                    )}
                    <button 
                      onClick={() => openEditModal(plan)}
                      className="text-on-surface-variant hover:text-on-surface p-1.5 hover:bg-surface-container-high rounded transition-colors"
                      title="Editar"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => handleWhatsAppShare(plan)}
                      className="text-[#25D366] hover:bg-[#25D366]/10 p-1.5 rounded transition-colors"
                      title="Compartilhar via WhatsApp"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal 
        isOpen={!!editingPlan} 
        onClose={() => setEditingPlan(null)} 
        title="Editar Plano 5W1H"
      >
        {editingPlan && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-white/70 mb-2">O Que? (What)</label>
                <input 
                  type="text" 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                  placeholder="Ex: Vazamento de óleo" 
                  value={editingPlan.what}
                  onChange={(e) => setEditingPlan({...editingPlan, what: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-white/70 mb-2">Por Que? (Why)</label>
                <input 
                  type="text" 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                  placeholder="Desgaste na junta" 
                  value={editingPlan.why}
                  onChange={(e) => setEditingPlan({...editingPlan, why: e.target.value})}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-white/70 mb-2">Líder Responsável (Owner)</label>
                <div className="relative">
                  <select 
                    className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none appearance-none cursor-pointer"
                    value={team.find(m => m.name === editingPlan.who)?.id || ''}
                    onChange={(e) => {
                      const member = team.find(m => m.id === e.target.value);
                      if (member) setEditingPlan({...editingPlan, who: member.name});
                    }}
                  >
                    <option value="" className="bg-[#0f1115]">Selecione o Líder</option>
                    {team.filter(m => m.position === 'Líder').map(member => (
                      <option key={member.id} value={member.id} className="bg-[#0f1115]">{member.name}</option>
                    ))}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">
                    <MoreVertical className="w-4 h-4 rotate-90" />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-white/70 mb-2">Onde? (Where)</label>
                <input 
                  type="text" 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                  placeholder="Setor / Máquina" 
                  value={editingPlan.where}
                  onChange={(e) => setEditingPlan({...editingPlan, where: e.target.value})}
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
                      <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${
                        selectedParticipants.includes(member.id) 
                          ? "bg-[#2563eb] border-[#2563eb]" 
                          : "border-white/20 bg-transparent"
                      }`}>
                        {selectedParticipants.includes(member.id) && <Check className="w-3 h-3 text-white" />}
                      </div>
                      <input 
                        type="checkbox" 
                        className="hidden"
                        checked={selectedParticipants.includes(member.id)}
                        onChange={() => toggleParticipant(member.id)}
                      />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-white/90">{member.name}</span>
                        <span className="text-[10px] text-white/40 uppercase tracking-wider">{member.position}</span>
                      </div>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-white/70 mb-2">Quando? (When)</label>
                <input 
                  type="date" 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none [color-scheme:dark]" 
                  value={editingPlan.when}
                  onChange={(e) => setEditingPlan({...editingPlan, when: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-white/70 mb-2">Como? (How)</label>
                <input 
                  type="text" 
                  className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all outline-none" 
                  placeholder="Ação a ser tomada" 
                  value={editingPlan.how}
                  onChange={(e) => setEditingPlan({...editingPlan, how: e.target.value})}
                />
              </div>
            </div>

            <div className="pt-4 flex justify-end gap-4">
              <button 
                onClick={() => setEditingPlan(null)}
                className="px-8 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
              >
                Cancelar
              </button>
              <button 
                onClick={handleSaveEdit}
                className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-blue-500/20 transition-all active:scale-95"
              >
                Salvar Alterações
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
