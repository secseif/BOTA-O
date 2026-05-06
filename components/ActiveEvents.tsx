'use client';

import { Trophy, Users, Clock, ChevronRight, CheckCircle2, Play, Settings2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion } from 'motion/react';
import Image from 'next/image';
import { useState } from 'react';
import { MissionSubmissionModal } from '@/components/MissionSubmissionModal';
import { CreateEventModal } from '@/components/CreateEventModal';

interface ActiveEventsProps {
  events: any[];
  onRefresh?: () => void;
}

export function ActiveEvents({ events, onRefresh }: ActiveEventsProps) {
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [editingEvent, setEditingEvent] = useState<any>(null);

  if (!events || events.length === 0) {
    return (
      <div className="bg-surface-container-low rounded-2xl p-8 border border-white/5 text-center">
        <Trophy className="w-12 h-12 text-on-surface-variant/20 mx-auto mb-3" />
        <p className="text-on-surface-variant font-medium">Nenhum evento ativo no momento.</p>
        <p className="text-xs text-on-surface-variant/60 mt-1">Crie um novo evento para começar a gamificação.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {events.map((event, index) => {
        const totalActions = event.actionPlans?.length || 0;
        const completedActions = event.actionPlans?.filter((a: any) => a.status === 'CONCLUIDA').length || 0;
        const progress = totalActions > 0 ? Math.round((completedActions / totalActions) * 100) : 0;

        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
            key={event.id}
            className="bg-surface-container-low border border-white/5 rounded-2xl p-5 hover:bg-surface-container transition-all group overflow-hidden relative"
          >
            {/* Background Accent */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl -mr-16 -mt-16 group-hover:bg-primary/10 transition-colors" />

            <div className="flex justify-between items-start mb-4 relative z-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-on-surface group-hover:text-primary transition-colors">{event.title}</h4>
                  <div className="flex items-center gap-2 text-[10px] text-on-surface-variant font-medium uppercase tracking-wider uppercase">
                    <span>{event.area || 'Geral'}</span>
                    <span className="w-1 h-1 rounded-full bg-outline-variant" />
                    <span className={cn(
                      "px-1.5 py-0.5 rounded",
                      event.isPublic ? "bg-green-500/10 text-green-400" : "bg-blue-500/10 text-blue-400"
                    )}>
                      {event.isPublic ? 'Público' : 'Privado'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-black text-on-surface-variant opacity-60">LÍDER</span>
                <p className="text-xs font-bold text-on-surface">{event.creator?.name?.split(' ')[0] || 'Admin'}</p>
              </div>
            </div>

            <p className="text-xs text-on-surface-variant line-clamp-2 mb-6 h-8 opacity-80 leading-relaxed relative z-10">
              {event.description || 'Nenhum detalhe adicional fornecido para este evento.'}
            </p>

            <div className="space-y-3 relative z-10">
              <div className="flex justify-between items-end">
                <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                  <span className="text-primary">{progress}%</span>
                  <span className="text-on-surface-variant/40 font-medium">Concluído</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-on-surface-variant font-bold">
                  {completedActions}/{totalActions} Ações
                </div>
              </div>

              <div className="h-2 bg-black/20 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 1, ease: "easeOut" }}
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    progress === 100 ? "bg-green-500" : "bg-primary"
                  )}
                />
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-white/5 flex items-center justify-between relative z-10">
              <div className="flex -space-x-2">
                {event.participations?.slice(0, 3).map((p: any) => (
                  <div key={p.id} className="w-6 h-6 rounded-full border-2 border-surface-container-low bg-surface-container flex items-center justify-center text-[8px] font-bold overflow-hidden">
                    {p.user?.image ? (
                      <Image 
                        src={p.user.image} 
                        alt={p.user.name} 
                        width={24}
                        height={24}
                        className="w-full h-full object-cover" 
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      p.user?.name?.charAt(0) || '?'
                    )}
                  </div>
                ))}
                {event.participations?.length > 3 && (
                  <div className="w-6 h-6 rounded-full border-2 border-surface-container-low bg-surface-container flex items-center justify-center text-[8px] font-bold text-on-surface-variant">
                    +{event.participations.length - 3}
                  </div>
                )}
                {(!event.participations || event.participations.length === 0) && (
                  <span className="text-[10px] text-on-surface-variant/40 font-medium italic">Sem participantes</span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button 
                  onClick={() => setSelectedEvent(event)}
                  className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-primary hover:text-primary-container transition-colors"
                >
                  {event.templateId ? (
                    <>Missions <Play className="w-3 h-3" /></>
                  ) : (
                    <>Detalhes <ChevronRight className="w-3 h-3" /></>
                  )}
                </button>
                <button 
                  onClick={() => setEditingEvent(event)}
                  className="p-1.5 bg-white/5 rounded-lg text-white/20 hover:text-white hover:bg-white/10 transition-all"
                  title="Editar Evento"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        );
      })}

      {selectedEvent && (
        <MissionSubmissionModal
          isOpen={!!selectedEvent}
          onClose={() => setSelectedEvent(null)}
          event={selectedEvent}
          onSuccess={() => onRefresh?.()}
        />
      )}

      {editingEvent && (
        <CreateEventModal
          isOpen={!!editingEvent}
          onClose={() => setEditingEvent(null)}
          onSuccess={() => onRefresh?.()}
          editingEvent={editingEvent}
        />
      )}
    </div>
  );
}
