'use client';

import { useState, useEffect, useCallback } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { usePusher } from '@/hooks/usePusher';
import { useClientCache } from '@/lib/client-cache';
import { 
  Trophy, Rocket, CheckCircle2, Users, Medal, 
  ShieldCheck, Star, Lock, Info, BookOpen, Filter, Loader2, Settings2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getGamificationLeaderboard } from '@/app/actions/stats';
import { getEvents } from '@/app/actions/events';
import { COMPANY_AREAS } from '@/lib/constants';
import { ActiveEvents } from '@/components/ActiveEvents';
import { CreateEventModal } from '@/components/CreateEventModal';
import { Plus } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

export default function GamificationPage() {
  const { getCacheValue, setCacheValue } = useClientCache();

  const [activeSector, setActiveSector] = useState<string>('Todos');
  const [activeEvent, setActiveEvent] = useState<string>('Todos');

  const cacheKeyData = `gamificacao_data_${activeSector}_${activeEvent}`;
  const cacheKeyEvents = 'gamificacao_events';

  const cachedData = getCacheValue<any>(cacheKeyData);
  const cachedEvents = getCacheValue<any[]>(cacheKeyEvents);

  const [data, setData] = useState<any>(cachedData);
  const [events, setEvents] = useState<any[]>(cachedEvents || []);
  const [loading, setLoading] = useState(!cachedData);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [isUrlLoaded, setIsUrlLoaded] = useState(false);

  // Load initial filters from URL on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const sector_q = params.get('sector');
      const event_q = params.get('event');

      if (sector_q !== null) setActiveSector(sector_q);
      if (event_q !== null) setActiveEvent(event_q);
    }
    setIsUrlLoaded(true);
  }, []);

  // Update URL query parameters when activeSector or activeEvent changes
  useEffect(() => {
    if (!isUrlLoaded) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams();
      if (activeSector && activeSector !== 'Todos') params.set('sector', activeSector);
      if (activeEvent && activeEvent !== 'Todos') params.set('event', activeEvent);

      const qs = params.toString();
      const newUrl = window.location.pathname + (qs ? `?${qs}` : '');
      window.history.replaceState({ ...window.history.state, as: newUrl, url: newUrl }, '', newUrl);
    }
  }, [activeSector, activeEvent, isUrlLoaded]);

  const loadLeaderboard = useCallback(async () => {
    const hasCache = getCacheValue(cacheKeyData);
    if (!hasCache) setLoading(true);
    try {
      const [leaderboard, eventsData] = await Promise.all([
        getGamificationLeaderboard(
          activeSector === 'Todos' ? undefined : activeSector,
          activeEvent === 'Todos' ? undefined : activeEvent
        ),
        getEvents()
      ]);
      setData(leaderboard);
      setEvents(eventsData);
      setCacheValue(cacheKeyData, leaderboard);
      setCacheValue(cacheKeyEvents, eventsData);
    } catch (error) {
      console.error('Error loading gamification data:', error);
    } finally {
      setLoading(false);
    }
  }, [activeSector, activeEvent, getCacheValue, setCacheValue, cacheKeyData, cacheKeyEvents]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  // Listen for real-time updates via Pusher
  usePusher('main-updates', 'new-action', () => void loadLeaderboard());
  usePusher('main-updates', 'action-updated', () => void loadLeaderboard());
  usePusher('main-updates', 'action-deleted', () => void loadLeaderboard());
  usePusher('main-updates', 'user-updated', () => void loadLeaderboard());
  usePusher('main-updates', 'event-created', () => void loadLeaderboard());
  usePusher('main-updates', 'event-updated', () => void loadLeaderboard());
  usePusher('main-updates', 'event-completed', () => void loadLeaderboard());
  usePusher('main-updates', 'event-joined', () => void loadLeaderboard());

  const filteredEventsForSelect = events.filter(event => {
    if (activeSector === 'Todos') return true;
    return event.area === activeSector;
  });

  // Reset selected event when sector changes
  useEffect(() => {
    setActiveEvent('Todos');
  }, [activeSector]);

  const totalPoints = data?.globalPoints || 0;

  return (
    <MainLayout>
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-[3.5rem] font-black tracking-tighter text-on-surface leading-none uppercase italic animate-in fade-in slide-in-from-left duration-700">
            Gamificação <span className="text-blue-500">BOTACAO</span>
          </h2>
          <p className="text-on-surface-variant text-base mt-2 max-w-2xl font-bold uppercase tracking-widest opacity-60">
            Engajamento e reconhecimento da equipe através de performance.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 p-1 rounded-2xl">
            <div className="flex items-center gap-2 px-3 py-1 text-blue-500">
              <Filter className="w-3.5 h-3.5" />
              <span className="text-[10px] font-black uppercase tracking-widest">Área:</span>
            </div>
            <select 
              value={activeSector}
              onChange={(e) => setActiveSector(e.target.value)}
              className="bg-transparent text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 outline-none cursor-pointer"
            >
              <option value="Todos" className="bg-[#0f1115]">Todos</option>
              {COMPANY_AREAS.map(area => (
                <option key={area.id} value={area.id} className="bg-[#0f1115]">
                  {area.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-white/5 border border-white/10 p-1 rounded-2xl">
            <div className="flex items-center gap-2 px-3 py-1 text-blue-500">
              <Trophy className="w-3.5 h-3.5" />
              <span className="text-[10px] font-black uppercase tracking-widest">Eventos:</span>
            </div>
            <select 
              value={activeEvent}
              onChange={(e) => setActiveEvent(e.target.value)}
              className="bg-transparent text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 outline-none cursor-pointer max-w-[150px] truncate"
            >
              <option value="Todos" className="bg-[#0f1115]">Todos</option>
              {filteredEventsForSelect.map(evt => (
                <option key={evt.id} value={evt.id} className="bg-[#0f1115]">
                  {evt.title}
                </option>
              ))}
            </select>
          </div>

          <button 
            onClick={() => setIsEventModalOpen(true)}
            className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-2.5 rounded-2xl flex items-center gap-2 border border-blue-400/20 shadow-lg shadow-blue-600/20 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span className="text-[10px] font-black uppercase tracking-widest">Novo Evento</span>
          </button>

          <Link
            href="/gamificacao/templates"
            className="bg-white/5 hover:bg-white/10 text-white px-5 py-2.5 rounded-2xl flex items-center gap-2 border border-white/10 transition-all active:scale-95"
          >
            <Settings2 className="w-4 h-4 text-blue-500" />
            <span className="text-[10px] font-black uppercase tracking-widest">Modelos</span>
          </Link>

          <div className="bg-[#0f1115] px-6 py-3 rounded-2xl flex items-center gap-4 border border-blue-500/20 shadow-lg shadow-blue-500/5">
            <div className="p-2 bg-blue-500/10 rounded-xl">
              <Star className="w-6 h-6 text-blue-500 fill-blue-500" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-white/40 font-black">Pontos Globais</p>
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
          <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-500">Sincronizando rankings...</p>
        </div>
      ) : (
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
                  TOP 50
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
                      <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20 text-right">Pontos</th>
                    </tr>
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
                    Soma de Equipe
                  </div>
                </div>
                <div className="p-6 space-y-6">
                  {data?.shiftRanking?.map((shift: any, index: number) => (
                    <div key={shift.name} className="relative group">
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
                      <div className="flex justify-between mt-2 px-1 opacity-40">
                        <span className="text-[8px] font-black uppercase tracking-widest">{shift.opened} Abertos</span>
                        <span className="text-[8px] font-black uppercase tracking-widest">{shift.closed} Fechados</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* WINNER HIGHLIGHT */}
              <div className="bg-gradient-to-br from-violet-600 to-indigo-700 p-8 rounded-[2.5rem] shadow-2xl relative overflow-hidden group">
                <Trophy className="absolute -right-8 -top-8 w-40 h-40 opacity-10 transition-transform group-hover:scale-110 duration-700" />
                <div className="relative z-10">
                  <p className="text-[10px] font-black text-white/60 uppercase tracking-[0.2em] mb-2">Turno em Destaque</p>
                  <h4 className="text-4xl font-black text-white italic uppercase tracking-tighter mb-4">
                    {data?.winnerShift?.name || 'Turno A'}
                  </h4>
                  <p className="text-sm font-bold text-white/80 leading-relaxed mb-6">
                    A maior cooperação operacional do mês atual com <span className="text-white font-black">{data?.winnerShift?.points?.toLocaleString()} pontos</span> acumulados.
                  </p>
                  <div className="flex items-center gap-4">
                    <div className="h-px flex-1 bg-white/20" />
                    <Medal className="w-6 h-6 text-yellow-400 group-hover:rotate-12 transition-transform" />
                    <div className="h-px flex-1 bg-white/20" />
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="mb-16">
            <div className="flex items-center justify-between mb-8">
              <h3 className="text-xl font-black text-white uppercase italic tracking-tighter flex items-center gap-3">
                <div className="p-2 bg-blue-500/10 rounded-xl">
                  <Rocket className="w-6 h-6 text-blue-500" />
                </div>
                Eventos Ativos
              </h3>
            </div>
            <ActiveEvents events={events} onRefresh={() => loadLeaderboard()} />
          </section>

          <section className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl mb-12">
            <div className="flex items-center justify-between mb-8">
              <h3 className="text-xl font-black text-white uppercase italic tracking-tighter flex items-center gap-3">
                <div className="p-2 bg-blue-500/10 rounded-xl">
                  <ShieldCheck className="w-6 h-6 text-blue-500" />
                </div>
                Conquistas Ativas
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6">
              <AchievementCard title="Líder do Mês"    desc="Foco em Resultados" icon={Trophy}      color="#eab308" />
              <AchievementCard title="Mestre 5W1H"     desc="10 Planos Criados"  icon={ShieldCheck}  color="#3b82f6" />
              <AchievementCard title="Fiel Cumpridor"  desc="100% Rotinas"       icon={CheckCircle2} color="#10b981" />
              <AchievementCard title="Engajado"        desc="5 Colaborações"     icon={Star}         color="#f59e0b" />
              <AchievementCard title="Foco Absoluto"   desc="Zero Atrasos"       icon={Rocket}       color="#ec4899" />
              <AchievementCard title="Gargalo Killer"  desc="Bloqueado"          icon={Lock}         color="#374151" locked />
            </div>
          </section>
        </>
      )}

      <CreateEventModal 
        isOpen={isEventModalOpen} 
        onClose={() => setIsEventModalOpen(false)} 
        onSuccess={() => {
          loadLeaderboard();
        }}
      />
    </MainLayout>
  );
}

function Leaderboard({ title, icon: Icon, data, badge, color }: any) {
  return (
    <div className="bg-[#0f1115] rounded-[2.5rem] overflow-hidden shadow-2xl border border-white/5 flex flex-col">
      <div className="p-6 bg-white/5 border-b border-white/5 flex justify-between items-center">
        <h3 className="font-black text-white uppercase italic tracking-tighter flex items-center gap-3">
          <div className="p-2 rounded-xl" style={{ backgroundColor: `${color}15` }}>
            <Icon className="w-5 h-5" style={{ color }} />
          </div>
          {title}
        </h3>
        <span className="text-[8px] font-black px-2 py-1 rounded-lg uppercase tracking-widest" style={{ backgroundColor: `${color}20`, color }}>
          {badge}
        </span>
      </div>
      <div className="flex-1 overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-left border-b border-white/5">
              <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20">Rank</th>
              <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20">Colaborador</th>
              <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {data.length > 0 ? data.map((item: any) => (
              <tr key={item.id} className="group hover:bg-white/[0.02] transition-colors">
                <td className="px-6 py-5">
                  <div className="flex items-center justify-center w-6 h-6 rounded-lg bg-white/5 text-[10px] font-black text-white/40 group-hover:bg-white/10 group-hover:text-white transition-all">
                    {item.rank === 1 ? <Trophy className="w-3 h-3 text-yellow-500" /> : item.rank}
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center text-xs font-black text-blue-500">
                      {item.image ? (
                        <Image src={item.image} alt={item.name} width={32} height={32} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        item.name.charAt(0)
                      )}
                    </div>
                    <span className="text-xs font-bold text-white uppercase tracking-tight">{item.name}</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-right">
                  <span className="font-black text-sm tracking-tighter" style={{ color }}>{item.count}</span>
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={3} className="px-6 py-12 text-center opacity-20 italic text-[10px] uppercase font-black tracking-widest">
                  Sem dados este mês
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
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
