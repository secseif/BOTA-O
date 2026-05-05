'use client';

import { useState, useEffect, useCallback } from 'react';
import { getEvents, approveEvent, joinEvent, endEvent } from '@/app/actions/events';
import { 
  Trophy, Users, Calendar, ArrowRight, CheckCircle2, 
  Hourglass, Globe, Lock, Loader2, MoreVertical, XCircle, Info
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Image from 'next/image';

export function ActiveEvents() {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    const data = await getEvents();
    setEvents(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleAction = async (eventId: string, action: 'approve' | 'join' | 'end') => {
    setIsProcessing(eventId);
    try {
      if (action === 'approve') await approveEvent(eventId);
      if (action === 'join') await joinEvent(eventId);
      if (action === 'end') await endEvent(eventId);
      await loadEvents();
    } catch (error: any) {
      alert(error.message);
    } finally {
      setIsProcessing(null);
    }
  };

  if (loading && !events.length) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 opacity-30">
        <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
        <p className="text-[10px] font-black uppercase tracking-widest text-blue-500">Buscando eventos ativos...</p>
      </div>
    );
  }

  if (!loading && events.length === 0) {
    return (
      <div className="bg-white/5 border border-white/10 rounded-[2rem] p-12 text-center">
        <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-white/10">
          <Info className="w-8 h-8 text-white/20" />
        </div>
        <h4 className="text-sm font-black text-white uppercase tracking-widest mb-2">Sem Eventos no Momento</h4>
        <p className="text-xs text-white/40 font-medium max-w-xs mx-auto">
          Fique atento às notificações da sua área para participar de novos desafios e ganhar pontos!
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {events.map((event) => {
        const totalActions = event._count?.actionPlans || 0;
        const completedActions = event.actionPlans?.filter((a: any) => a.status === 'CONCLUIDA').length || 0;
        const progress = totalActions > 0 ? (completedActions / totalActions) * 100 : 0;
        
        return (
          <div 
            key={event.id}
            className={cn(
              "group relative bg-[#0f1115] rounded-[2rem] border border-white/5 overflow-hidden transition-all hover:border-blue-500/30",
              event.status === 'COMPLETED' && "opacity-60 grayscale"
            )}
          >
            {/* Header com Status e Visibilidade */}
            <div className="p-6 pb-4">
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-2">
                  <div className={cn(
                    "px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5",
                    event.status === 'ACTIVE' ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" :
                    event.status === 'PENDING' ? "bg-amber-500/10 text-amber-500 border border-amber-500/20 animate-pulse" :
                    "bg-white/5 text-white/40 border border-white/10"
                  )}>
                    {event.status === 'ACTIVE' ? <CheckCircle2 className="w-3 h-3" /> : <Hourglass className="w-3 h-3" />}
                    {event.status === 'ACTIVE' ? 'Ativo' : event.status === 'PENDING' ? 'Aguardando Aprovação' : 'Concluído'}
                  </div>
                  
                  <div className="px-3 py-1 bg-white/5 border border-white/10 rounded-full text-[9px] font-black uppercase tracking-widest text-white/40 flex items-center gap-1.5">
                    {event.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    {event.isPublic ? 'Público' : 'Área'}
                  </div>
                </div>
                
                <p className="text-[10px] font-black text-blue-500 italic">
                  {event.area || 'Diversos'}
                </p>
              </div>

              <h4 className="text-lg font-black text-white uppercase italic tracking-tighter leading-tight mb-2 group-hover:text-blue-500 transition-colors">
                {event.title}
              </h4>
              <p className="text-xs text-white/40 font-medium line-clamp-2 min-h-[2rem]">
                {event.description || 'Sem descrição definida para este evento.'}
              </p>
            </div>

            {/* Progresso e Meta Info */}
            <div className="px-6 py-4 bg-white/5 border-y border-white/5 flex items-center justify-between">
              <div className="flex flex-col gap-1">
                <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Progresso</p>
                <p className="text-xs font-black text-white italic">
                  {completedActions}/{totalActions} <span className="text-[8px] text-blue-500 not-italic uppercase">Ações</span>
                </p>
              </div>
              <div className="h-10 w-px bg-white/5" />
              <div className="flex flex-col gap-1 text-right">
                <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Criador</p>
                <div className="flex items-center gap-2 justify-end">
                  <span className="text-[10px] font-bold text-white line-clamp-1">{event.creator.name}</span>
                  {event.creator.image && (
                    <Image src={event.creator.image} alt="" width={20} height={20} className="w-5 h-5 rounded-lg object-cover grayscale opacity-50" />
                  )}
                </div>
              </div>
            </div>

            {/* Barra de Progresso Real */}
            <div className="absolute left-0 bottom-0 w-full h-1 bg-white/5">
              <div 
                className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-1000"
                style={{ width: `${progress}%` }}
              />
            </div>

            {/* Actions Footer */}
            <div className="p-4 flex gap-3">
              {event.status === 'PENDING' ? (
                <button 
                  onClick={() => handleAction(event.id, 'approve')}
                  disabled={isProcessing === event.id}
                  className="flex-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border border-amber-500/20 flex items-center justify-center gap-2 transition-all"
                >
                  {isProcessing === event.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Users className="w-3 h-3" />}
                  Aprovar Evento
                </button>
              ) : event.status === 'ACTIVE' ? (
                <>
                  <button 
                    onClick={() => handleAction(event.id, 'join')}
                    disabled={isProcessing === event.id}
                    className="flex-1 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-600/20"
                  >
                    {isProcessing === event.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowRight className="w-3 h-3" />}
                    Participar
                  </button>
                  <button 
                    onClick={() => handleAction(event.id, 'end')}
                    disabled={isProcessing === event.id}
                    className="p-2.5 bg-white/5 hover:bg-red-500/10 text-white/20 hover:text-red-500 rounded-xl border border-white/5 hover:border-red-500/20 transition-all group/btn"
                    title="Encerrar Evento (Gestor)"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <div className="flex-1 py-2.5 text-center text-[10px] font-black uppercase tracking-[0.2em] text-white/20">
                  Evento Finalizado
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
