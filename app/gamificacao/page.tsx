'use client';

import { useState, useEffect, useCallback } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { 
  Trophy, Rocket, CheckCircle2, Users, Medal, 
  ShieldCheck, Star, Lock, Info, Filter, Loader2,
  Calendar, ChevronRight, Plus, XCircle, ArrowRight
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getGamificationLeaderboard } from '@/app/actions/stats';
import { getEvents, approveEvent, createEvent } from '@/app/actions/events';
import { COMPANY_AREAS } from '@/lib/constants';
import Image from 'next/image';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';

export default function GamificationPage() {
  const { data: session } = useSession();
  const [data, setData] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSector, setActiveSector] = useState<string>('Todos');
  const [activeTab, setActiveTab] = useState<'ranking' | 'eventos'>('ranking');
  const [showEventModal, setShowEventModal] = useState(false);
  const [newEvent, setNewEvent] = useState({ title: '', description: '', isPublic: false });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [leaderboard, eventsData] = await Promise.all([
        getGamificationLeaderboard(activeSector === 'Todos' ? undefined : activeSector),
        getEvents()
      ]);
      setData(leaderboard);
      setEvents(eventsData);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, [activeSector]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateEvent = async () => {
    if (!newEvent.title) return toast.error("Título é obrigatório");
    try {
      await createEvent(newEvent);
      toast.success("Evento criado e aguardando aprovação!");
      setShowEventModal(false);
      setNewEvent({ title: '', description: '', isPublic: false });
      loadData();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await approveEvent(id);
      toast.success("Evento ativado com sucesso!");
      loadData();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const isManager = ['SUPERVISOR', 'COORDENADOR', 'COORDENACAO', 'DIRETOR', 'ADMIN'].includes(session?.user?.role as string);
  const totalPoints = data?.globalPoints || 0;

  return (
    <MainLayout>
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-[3.5rem] font-black tracking-tighter text-on-surface leading-none uppercase italic animate-in fade-in slide-in-from-left duration-700">
            Gamificação <span className="text-blue-500">BOTACAO</span>
          </h2>
          <div className="flex items-center gap-4 mt-3">
            <button 
              onClick={() => setActiveTab('ranking')}
              className={cn(
                "px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all",
                activeTab === 'ranking' ? "bg-blue-500 text-white shadow-lg shadow-blue-500/20" : "bg-white/5 text-white/40 hover:bg-white/10"
              )}
            >
              Ranking Mensal
            </button>
            <button 
              onClick={() => setActiveTab('eventos')}
              className={cn(
                "px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-2",
                activeTab === 'eventos' ? "bg-blue-500 text-white shadow-lg shadow-blue-500/20" : "bg-white/5 text-white/40 hover:bg-white/10"
              )}
            >
              Campanhas & Eventos
              {events.filter(e => e.status === 'PENDING').length > 0 && isManager && (
                <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              )}
            </button>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 p-1 rounded-2xl">
            <div className="flex items-center gap-2 px-3 py-1 text-blue-500">
              <Filter className="w-3.5 h-3.5" />
              <span className="text-[10px] font-black uppercase tracking-widest">Filtrar:</span>
            </div>
            <select 
              value={activeSector}
              onChange={(e) => setActiveSector(e.target.value)}
              className="bg-transparent text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 outline-none cursor-pointer"
            >
              <option value="Todos" className="bg-[#0f1115]">Todos os Setores</option>
              {COMPANY_AREAS.map(area => (
                <option key={area.id} value={area.id} className="bg-[#0f1115]">
                  {area.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-[#0f1115] px-6 py-3 rounded-2xl flex items-center gap-4 border border-blue-500/20 shadow-lg shadow-blue-500/5">
            <div className="p-2 bg-blue-500/10 rounded-xl">
              <Star className="w-6 h-6 text-blue-500 fill-blue-500" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-white/40 font-black">XP Acumulado</p>
              <p className="text-2xl font-black text-white tracking-tighter line-clamp-1">
                {totalPoints.toLocaleString()} <span className="text-xs text-blue-500 ml-1 italic">PTS</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-40 gap-4 opacity-50">
          <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
          <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-500">Sincronizando dados...</p>
        </div>
      ) : activeTab === 'ranking' ? (
        <>
          {/* PODIUM SECTION */}
          {data?.top3 && data.top3.length > 0 && (
            <section className="mb-16">
              <div className="flex flex-col items-center gap-12">
                <div className="flex items-end justify-center gap-2 sm:gap-6 w-full max-w-4xl px-4">
                  {/* 2ND PLACE */}
                  {data.top3[1] && (
                    <div className="flex flex-col items-center group flex-1">
                      <div className="mb-4 text-center animate-in fade-in slide-in-from-bottom-4 duration-700 delay-200">
                        <div className="relative inline-block mb-3">
                          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-white/10 p-1 bg-[#0f1115]">
                            {data.top3[1].image ? (
                              <Image src={data.top3[1].image} alt={data.top3[1].name} width={80} height={80} className="w-full h-full object-cover rounded-xl" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-2xl font-black bg-blue-500/10 text-blue-500">
                                {data.top3[1].name.charAt(0)}
                              </div>
                            )}
                          </div>
                          <div className="absolute -bottom-2 -right-2 bg-slate-400 text-white w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black shadow-lg">2º</div>
                        </div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-white/60 line-clamp-1">{data.top3[1].name}</p>
                        <p className="text-sm font-black text-white italic">{data.top3[1].points} <span className="text-[8px] text-blue-500 not-italic">PTS</span></p>
                      </div>
                      <div className="w-full h-32 sm:h-40 bg-gradient-to-t from-slate-600/20 to-slate-600/40 rounded-t-3xl border-x border-t border-white/10 relative overflow-hidden group-hover:from-slate-600/30 transition-all">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.1),transparent)]" />
                      </div>
                    </div>
                  )}

                  {/* 1ST PLACE */}
                  {data.top3[0] && (
                    <div className="flex flex-col items-center group flex-1 -mb-4">
                      <div className="mb-4 text-center animate-in fade-in zoom-in duration-700">
                        <Trophy className="w-8 h-8 text-yellow-500 mx-auto mb-3 drop-shadow-[0_0_15px_rgba(234,179,8,0.5)] animate-bounce" />
                        <div className="relative inline-block mb-3 scale-110">
                          <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-4 border-yellow-500 p-1.5 bg-[#0f1115] shadow-[0_0_30px_rgba(234,179,8,0.2)]">
                            {data.top3[0].image ? (
                              <Image src={data.top3[0].image} alt={data.top3[0].name} width={112} height={112} className="w-full h-full object-cover rounded-xl" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-3xl font-black bg-yellow-500/10 text-yellow-500">
                                {data.top3[0].name.charAt(0)}
                              </div>
                            )}
                          </div>
                          <div className="absolute -bottom-2 -right-2 bg-yellow-500 text-black w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black shadow-lg">1º</div>
                        </div>
                        <p className="text-xs font-black uppercase tracking-[0.2em] text-white line-clamp-1">{data.top3[0].name}</p>
                        <p className="text-xl font-black text-yellow-500 italic mt-1">{data.top3[0].points} <span className="text-[10px] text-white/40 not-italic">PTS</span></p>
                      </div>
                      <div className="w-full h-48 sm:h-64 bg-gradient-to-t from-yellow-600/20 to-yellow-600/40 rounded-t-3xl border-x border-t border-yellow-500/30 relative overflow-hidden group-hover:from-yellow-600/30 transition-all">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,241,184,0.1),transparent)]" />
                      </div>
                    </div>
                  )}

                  {/* 3RD PLACE */}
                  {data.top3[2] && (
                    <div className="flex flex-col items-center group flex-1">
                      <div className="mb-4 text-center animate-in fade-in slide-in-from-bottom-4 duration-700 delay-400">
                        <div className="relative inline-block mb-3">
                          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-white/10 p-1 bg-[#0f1115]">
                            {data.top3[2].image ? (
                              <Image src={data.top3[2].image} alt={data.top3[2].name} width={80} height={80} className="w-full h-full object-cover rounded-xl" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-2xl font-black bg-orange-500/10 text-orange-500">
                                {data.top3[2].name.charAt(0)}
                              </div>
                            )}
                          </div>
                          <div className="absolute -bottom-2 -right-2 bg-orange-700 text-white w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black shadow-lg">3º</div>
                        </div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-white/60 line-clamp-1">{data.top3[2].name}</p>
                        <p className="text-sm font-black text-white italic">{data.top3[2].points} <span className="text-[8px] text-blue-500 not-italic">PTS</span></p>
                      </div>
                      <div className="w-full h-24 sm:h-32 bg-gradient-to-t from-orange-800/20 to-orange-800/40 rounded-t-3xl border-x border-t border-white/10 relative overflow-hidden group-hover:from-orange-800/30 transition-all">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.1),transparent)]" />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12">
            {/* INDIVIDUAL RANKING */}
            <div className="bg-[#0f1115] rounded-[2.5rem] overflow-hidden shadow-2xl border border-white/5 flex flex-col h-full">
              <div className="p-6 bg-white/5 border-b border-white/5 flex justify-between items-center">
                <h3 className="font-black text-white uppercase italic tracking-tighter flex items-center gap-3 text-lg">
                  <div className="p-2 rounded-xl bg-blue-500/10">
                    <Users className="w-5 h-5 text-blue-500" />
                  </div>
                  Ranking Individual
                </h3>
                <span className="text-[8px] font-black px-2 py-1 rounded-lg uppercase tracking-widest bg-blue-500/20 text-blue-500">
                  EFICIÊNCIA MENSAL
                </span>
              </div>
              <div className="flex-1 overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-left border-b border-white/5 bg-white/[0.02]">
                      <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20">Rank</th>
                      <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20">Colaborador</th>
                      <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20 text-center">Abertos</th>
                      <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20 text-center">Fec.</th>
                      <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20 text-right">XP</th>
                    </td>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data?.individualRanking?.length > 0 ? data.individualRanking.slice(0, 50).map((item: any) => (
                      <tr key={item.id} className="group hover:bg-white/[0.02] transition-colors">
                        <td className="px-6 py-5">
                          <div className={cn(
                            "flex items-center justify-center w-7 h-7 rounded-lg text-[10px] font-black transition-all",
                            item.rank === 1 ? "bg-yellow-500 text-black shadow-[0_0_15px_rgba(234,179,8,0.3)]" :
                            item.rank === 2 ? "bg-slate-400 text-black" :
                            item.rank === 3 ? "bg-orange-700 text-white" :
                            "bg-white/5 text-white/40 group-hover:bg-white/10 group-hover:text-white"
                          )}>
                            {item.rank}
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center text-xs font-black text-blue-500">
                              {item.image ? (
                                <Image src={item.image} alt={item.name} width={36} height={36} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                item.name.charAt(0)
                              )}
                            </div>
                            <div className="flex flex-col">
                              <span className="text-xs font-bold text-white uppercase tracking-tight line-clamp-1">{item.name}</span>
                              <span className="text-[8px] font-black text-white/20 uppercase tracking-widest">{item.shift}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-5 text-center">
                          <span className="bg-blue-500/10 text-blue-500 text-[10px] font-black px-2 py-0.5 rounded-md">{item.opened}</span>
                        </td>
                        <td className="px-6 py-5 text-center">
                          <span className="bg-emerald-500/10 text-emerald-500 text-[10px] font-black px-2 py-0.5 rounded-md">{item.closed}</span>
                        </td>
                        <td className="px-6 py-5 text-right">
                          <span className="font-black text-sm tracking-tighter text-white">{item.points.toLocaleString()}</span>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center opacity-20 italic text-[10px] uppercase font-black tracking-widest">
                          Sem dados este mês
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* SHIFT RANKING */}
            <div className="flex flex-col gap-8">
              <div className="bg-[#0f1115] rounded-[2.5rem] overflow-hidden shadow-2xl border border-white/5 flex flex-col">
                <div className="p-6 bg-white/5 border-b border-white/5 flex justify-between items-center">
                  <h3 className="font-black text-white uppercase italic tracking-tighter flex items-center gap-3 text-lg">
                    <div className="p-2 rounded-xl bg-violet-500/10">
                      <Trophy className="w-5 h-5 text-violet-500" />
                    </div>
                    Ranking por Turno
                  </h3>
                  <div className="text-[8px] font-black px-2 py-1 rounded-lg uppercase tracking-widest bg-violet-500/20 text-violet-500">
                    META COLETIVA
                  </div>
                </div>
                <div className="p-6 space-y-6">
                  {data?.shiftRanking?.map((shift: any, index: number) => (
                    <div key={shift.name} className="relative group cursor-default">
                      <div className="flex justify-between items-end mb-2">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs",
                            index === 0 ? "bg-yellow-500 text-black" : "bg-white/5 text-white/40"
                          )}>
                            {index + 1}º
                          </div>
                          <span className="text-sm font-black text-white uppercase italic tracking-tight">{shift.name}</span>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-black text-white uppercase italic tracking-widest">
                            {shift.points.toLocaleString()} <span className="text-violet-500">PTS</span>
                          </p>
                        </div>
                      </div>
                      <div className="h-3 bg-white/5 rounded-full overflow-hidden border border-white/5 p-0.5">
                        <div 
                          className={cn(
                            "h-full rounded-full transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(139,92,246,0.3)]",
                            index === 0 ? "bg-gradient-to-r from-violet-600 to-indigo-500" : "bg-white/10"
                          )}
                          style={{ width: `${(shift.points / (data.shiftRanking[0].points || 1)) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* RULES CARD */}
              <div className="bg-gradient-to-br from-blue-600/20 to-transparent p-8 rounded-[2.5rem] border border-white/10 shadow-2xl relative overflow-hidden group">
                <Info className="absolute -right-8 -top-8 w-40 h-40 opacity-5 transition-transform group-hover:scale-110 duration-700" />
                <h3 className="text-xl font-black text-white mb-6 flex items-center gap-2 italic uppercase tracking-tighter">
                  Regulamento de Pontos
                </h3>
                <ul className="space-y-4">
                  <ScoreItem label="Geração de Plano (5W1H)" points="+50 pts" color="text-blue-500" />
                  <ScoreItem label="Conclusão de Plano" points="+100 pts" color="text-emerald-500" />
                  <ScoreItem label="Participação em Equipe" points="+25 pts" color="text-violet-500" />
                  <ScoreItem label="Bônus em Eventos/Risco" points="+50 pts" color="text-yellow-500" />
                </ul>
              </div>
            </div>
          </section>

          {/* ACHIEVEMENTS SECTION */}
          <section className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl">
            <h3 className="text-xl font-black text-white uppercase italic tracking-tighter flex items-center gap-3 mb-8">
              <div className="p-2 bg-blue-500/10 rounded-xl">
                <ShieldCheck className="w-6 h-6 text-blue-500" />
              </div>
              Conquistas em Destaque
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6">
              <AchievementCard title="Líder do Mês" desc="Foco em Resultados" icon={Trophy} color="#eab308" />
              <AchievementCard title="Mestre 5W1H" desc="10 Planos Criados" icon={ShieldCheck} color="#3b82f6" />
              <AchievementCard title="Fiel Cumpridor" desc="100% Rotinas" icon={CheckCircle2} color="#10b981" />
              <AchievementCard title="Engajado" desc="5 Colaborações" icon={Star} color="#f59e0b" />
              <AchievementCard title="Foco Absoluto" desc="Zero Atrasos" icon={Rocket} color="#ec4899" />
              <AchievementCard title="Gargalo Killer" desc="Em breve" icon={Lock} color="#374151" locked />
            </div>
          </section>
        </>
      ) : (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          {/* EVENTS TAB CONTENT */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 mb-8">
            <h3 className="text-2xl font-black text-white uppercase italic tracking-tighter flex items-center gap-4">
              <div className="p-3 bg-blue-500/10 rounded-2xl">
                <Calendar className="w-6 h-6 text-blue-500" />
              </div>
              Portal de Campanhas Ativas
            </h3>
            <button 
              onClick={() => setShowEventModal(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-widest px-6 py-3 rounded-xl transition-all flex items-center gap-2 shadow-xl shadow-blue-500/10 w-full sm:w-auto text-center justify-center"
            >
              <Plus className="w-4 h-4" /> Propor Novo Evento
            </button>
          </div>

          {/* APPROVALS SECTION FOR MANAGERS */}
          {isManager && events.some(e => e.status === 'PENDING') && (
            <div className="mb-12">
              <h4 className="text-[10px] font-black text-red-500 uppercase tracking-[0.3em] mb-4 flex items-center gap-2">
                <Rocket className="w-3 h-3" /> Pendente de Aprovação Administrativa
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.filter(e => e.status === 'PENDING').map(event => (
                  <div key={event.id} className="bg-[#0f1115] p-6 rounded-3xl border border-red-500/20 shadow-xl relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-3">
                      <span className="text-[8px] font-black bg-red-500/20 text-red-500 px-2 py-1 rounded-lg uppercase tracking-widest">Aguardando</span>
                    </div>
                    <h5 className="text-lg font-black text-white uppercase italic tracking-tight mb-2 pr-12">{event.title}</h5>
                    <p className="text-xs text-white/40 line-clamp-2 mb-6 font-medium">{event.description || 'Sem descrição detalhada.'}</p>
                    <div className="flex items-center justify-between border-t border-white/5 pt-4">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-[10px] font-black text-blue-500 uppercase">
                          {event.creator.name?.charAt(0)}
                        </div>
                        <span className="text-[9px] font-black text-white/30 uppercase tracking-widest">{event.creator.area}</span>
                      </div>
                      <button 
                        onClick={() => handleApprove(event.id)}
                        className="bg-emerald-500 hover:bg-emerald-400 text-black text-[9px] font-black uppercase tracking-widest px-4 py-2 rounded-lg transition-all"
                      >
                        Aprovar Evento
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ACTIVE EVENTS LIST */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {events.filter(e => e.status === 'ACTIVE').length > 0 ? (
              events.filter(e => e.status === 'ACTIVE').map(event => {
                const total = event._count.actionPlans;
                const completed = event.actionPlans?.filter((p: any) => p.status === 'CONCLUIDA').length || 0;
                const progress = total > 0 ? (completed / total) * 100 : 0;

                return (
                  <div key={event.id} className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl group hover:border-blue-500/30 transition-all flex flex-col h-full overflow-hidden relative">
                    <div className="flex items-start justify-between mb-6">
                      <div className={cn(
                        "px-3 py-1 rounded-lg text-[8px] font-black uppercase tracking-[0.2em]",
                        event.isPublic ? "bg-blue-500/20 text-blue-500" : "bg-violet-500/20 text-violet-500"
                      )}>
                        {event.isPublic ? 'Corporativo' : `Área: ${event.area}`}
                      </div>
                      <div className="text-blue-500 opacity-20 group-hover:opacity-100 transition-opacity">
                        <ArrowRight className="w-5 h-5" />
                      </div>
                    </div>
                    
                    <h4 className="text-xl font-black text-white uppercase italic tracking-tighter mb-3 leading-tight">{event.title}</h4>
                    <p className="text-sm text-white/40 mb-8 flex-1 font-medium leading-relaxed">{event.description}</p>

                    <div className="space-y-4">
                      <div className="flex justify-between items-end">
                        <p className="text-[10px] font-black text-white/20 uppercase tracking-widest">Execução Consolidada</p>
                        <p className="text-lg font-black text-white italic tracking-tighter">
                          {completed}/{total} <span className="text-[10px] text-blue-500 not-italic">AÇÕES</span>
                        </p>
                      </div>
                      <div className="h-2.5 bg-white/5 rounded-full overflow-hidden border border-white/5 p-0.5">
                        <div 
                          className="h-full bg-gradient-to-r from-blue-600 to-indigo-500 rounded-full transition-all duration-1000 shadow-[0_0_15px_rgba(59,130,246,0.3)]"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-8 pt-6 border-t border-white/5 flex items-center justify-between">
                      <div className="flex -space-x-2">
                        <div className="w-8 h-8 rounded-full border-2 border-[#0f1115] bg-blue-500/20 flex items-center justify-center text-[10px] font-black text-blue-500">
                          AP
                        </div>
                        <div className="w-8 h-8 rounded-full border-2 border-[#0f1115] bg-emerald-500/20 flex items-center justify-center text-[10px] font-black text-emerald-500">
                          OK
                        </div>
                      </div>
                      <button 
                        onClick={() => toast.info("Para participar, vincule uma ação a este evento ou selecione 'Risco' no seu plano.")}
                        className="text-[10px] font-black text-white/40 uppercase tracking-widest hover:text-white transition-colors flex items-center gap-2"
                      >
                        Visualizar <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full py-24 text-center">
                <div className="w-20 h-20 bg-white/5 rounded-[2rem] flex items-center justify-center mx-auto mb-6">
                  <Lock className="w-8 h-8 text-white/10" />
                </div>
                <p className="text-xs font-black uppercase text-white/20 tracking-[0.3em]">Nenhuma campanha ativa no momento</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE EVENT MODAL */}
      {showEventModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#12141a] w-full max-w-lg rounded-[2.5rem] border border-white/10 shadow-3xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-8 border-b border-white/5 flex justify-between items-center bg-white/[0.02]">
              <h3 className="text-xl font-black text-white italic uppercase tracking-tighter flex items-center gap-3">
                <Plus className="w-5 h-5 text-blue-500" />
                Novo Evento / Campanha
              </h3>
              <button onClick={() => setShowEventModal(false)} className="p-2 hover:bg-white/5 rounded-full transition-colors text-white/20 hover:text-white">
                <XCircle className="w-5 h-5" /> 
              </button>
            </div>
            
            <div className="p-8 space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest ml-1">Título da Campanha</label>
                <input 
                  type="text" 
                  value={newEvent.title}
                  onChange={e => setNewEvent({...newEvent, title: e.target.value})}
                  placeholder="Ex: Operação Risco Zero"
                  className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-sm font-bold text-white outline-none focus:border-blue-500/50 transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest ml-1">Objetivos Detalhados</label>
                <textarea 
                  rows={3}
                  value={newEvent.description}
                  onChange={e => setNewEvent({...newEvent, description: e.target.value})}
                  placeholder="Explique os critérios de sucesso desta campanha..."
                  className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-sm font-bold text-white outline-none focus:border-blue-500/50 transition-all resize-none"
                />
              </div>

              <div className="flex items-center gap-4 bg-white/[0.03] p-4 rounded-2xl border border-white/5">
                <button 
                  onClick={() => setNewEvent({...newEvent, isPublic: !newEvent.isPublic})}
                  className={cn(
                    "w-12 h-6 rounded-full relative transition-all duration-300",
                    newEvent.isPublic ? "bg-blue-600" : "bg-white/10"
                  )}
                >
                  <div className={cn(
                    "absolute top-1 w-4 h-4 rounded-full bg-white transition-all shadow-md",
                    newEvent.isPublic ? "left-7" : "left-1"
                  )} />
                </button>
                <div className="flex flex-col">
                  <span className="text-[10px] font-black text-white uppercase tracking-widest">Visibilidade Pública</span>
                  <span className="text-[8px] font-bold text-white/40 uppercase">Se ativo, todo o grupo poderá visualizar e participar.</span>
                </div>
              </div>

              <div className="pt-4 flex gap-4">
                <button 
                  onClick={() => setShowEventModal(false)}
                  className="flex-1 py-4 text-[10px] font-black uppercase tracking-widest text-white/40 hover:text-white transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleCreateEvent}
                  className="flex-1 bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-widest py-4 rounded-2xl transition-all shadow-xl shadow-blue-500/20"
                >
                  Submeter Proposta
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </MainLayout>
  );
}

function ScoreItem({ label, points, color }: any) {
  return (
    <li className="flex justify-between items-center group">
      <span className="text-[10px] font-black text-white/40 uppercase tracking-widest group-hover:text-white/60 transition-colors">{label}</span>
      <div className="flex items-center gap-3">
        <div className="h-px w-8 bg-white/10 group-hover:w-12 transition-all" />
        <span className={cn("font-black text-sm tracking-tighter", color)}>{points}</span>
      </div>
    </li>
  );
}

function AchievementCard({ title, desc, icon: Icon, color, locked }: any) {
  return (
    <div className={cn(
      "bg-white/5 p-6 rounded-[2rem] text-center space-y-4 border border-white/5 hover:border-blue-600/30 transition-all group cursor-pointer",
      locked && "opacity-40 grayscale pointer-events-none"
    )}>
      <div className="relative inline-block">
        <div className="p-4 rounded-2xl bg-white/5 group-hover:bg-blue-600/10 transition-colors">
          <Icon className="w-8 h-8 mx-auto transition-transform group-hover:scale-110" style={{ color: locked ? '#4b5563' : color }} />
        </div>
        {!locked && <div className="absolute -top-1 -right-1 bg-emerald-500 w-3 h-3 rounded-full border-2 border-[#0f1115] shadow-lg" />}
      </div>
      <div>
        <h4 className="text-[10px] font-black text-white uppercase tracking-widest leading-tight mb-1">{title}</h4>
        <p className="text-[8px] text-white/30 font-bold uppercase tracking-tighter">{desc}</p>
      </div>
    </div>
  );
}
