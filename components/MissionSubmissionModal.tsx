'use client';

import { useState, useTransition } from 'react';
import { Modal } from '@/components/Modal';
import { Trophy, Star, CheckCircle2, Loader2, AlertCircle, Send, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { submitMissionResponses } from '@/app/actions/gamification';

interface MissionSubmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: any;
  onSuccess: () => void;
}

export function MissionSubmissionModal({ isOpen, onClose, event, onSuccess }: MissionSubmissionModalProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [successPoints, setSuccessPoints] = useState<number | null>(null);

  // Initialize responses state based on event template steps
  const [responses, setResponses] = useState<{ [stepId: string]: string }>(() => {
    const initial: { [stepId: string]: string } = {};
    event?.template?.steps?.forEach((step: any) => {
      initial[step.id] = '';
    });
    return initial;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const formattedResponses = Object.entries(responses).map(([stepId, value]) => ({
      stepId,
      value
    }));

    if (formattedResponses.length === 0) {
      setError('Nenhuma missão para enviar.');
      return;
    }

    startTransition(async () => {
      try {
        const result = await submitMissionResponses(event.id, formattedResponses);
        if (result.success) {
          setSuccessPoints(result.earnedPoints || 0);
          onSuccess();
          setTimeout(() => {
            onClose();
            setSuccessPoints(null);
            setResponses({});
          }, 3000);
        } else {
          setError(result.error || 'Erro ao enviar missões.');
        }
      } catch (err) {
        setError('Erro de conexão com o servidor.');
      }
    });
  };

  if (successPoints !== null) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Missão Concluída!">
        <div className="py-12 text-center space-y-6">
          <div className="relative inline-block">
            <Trophy className="w-20 h-20 text-yellow-500 mx-auto animate-bounce shadow-yellow-500/20" />
            <div className="absolute inset-0 bg-yellow-500/20 blur-3xl rounded-full" />
          </div>
          <div>
            <h3 className="text-3xl font-black text-white italic uppercase tracking-tighter">Parabéns!</h3>
            <p className="text-white/60 font-bold uppercase tracking-widest text-[10px] mt-2">Você concluiu as missões do evento</p>
          </div>
          <div className="bg-white/5 border border-yellow-500/20 rounded-3xl p-6 py-8 inline-block min-w-[200px]">
            <p className="text-[10px] font-black text-yellow-500 uppercase tracking-[0.2em] mb-1">Pontos Ganhos</p>
            <p className="text-5xl font-black text-white tracking-tighter">+{successPoints}</p>
          </div>
          <p className="text-white/40 text-xs font-medium">Seus pontos foram adicionados ao seu ranking.</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Missões: ${event.title}`}>
      <form onSubmit={handleSubmit} className="space-y-8 py-2">
        <div className="bg-blue-500/5 border border-blue-500/10 rounded-2xl p-4 flex items-start gap-4">
          <div className="p-2 bg-blue-500/10 rounded-xl">
            <Target className="w-5 h-5 text-blue-500" />
          </div>
          <div>
            <p className="text-white/60 text-[10px] font-black uppercase tracking-widest mb-1">Objetivo do Evento</p>
            <p className="text-white/80 text-xs font-medium leading-relaxed">{event.description || 'Complete as tarefas abaixo para ganhar pontos.'}</p>
          </div>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-500 p-4 rounded-xl text-xs font-bold flex items-center gap-3">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        <div className="space-y-6">
          {event?.template?.steps?.sort((a: any, b: any) => (a.order || 0) - (b.order || 0)).map((step: any) => (
            <div key={step.id} className="relative bg-white/[0.02] border border-white/5 rounded-3xl p-6 space-y-4 group hover:border-blue-500/20 transition-all">
              <div className="flex justify-between items-start gap-4">
                <div className="flex gap-4">
                  <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-500 flex items-center justify-center font-black text-xs shrink-0 mt-0.5">
                    {step.order + 1}
                  </div>
                  <div>
                    <h4 className="text-white font-bold text-sm mb-1">{step.question}</h4>
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-black uppercase tracking-widest text-primary">
                        {step.points || 0} PTS
                      </span>
                      <span className="w-1 h-1 rounded-full bg-white/10" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/20">
                        {step.category === 'EQUIPE' ? 'Equipe' : 'Individual'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {step.type === 'SELECT' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">
                  {step.options.map((opt: string, optIdx: number) => {
                    const optionPoints = step.optionPoints?.[optIdx];
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setResponses({ ...responses, [step.id]: opt })}
                        className={cn(
                          "relative p-4 rounded-2xl border text-left flex flex-col gap-1 transition-all group/opt",
                          responses[step.id] === opt
                            ? "bg-primary/20 border-primary shadow-lg shadow-primary/10"
                            : "bg-white/5 border-white/5 text-white/40 hover:bg-white/10"
                        )}
                      >
                        <span className={cn(
                          "text-[10px] font-black uppercase tracking-widest",
                          responses[step.id] === opt ? "text-primary" : "text-white/60"
                        )}>
                          {opt}
                        </span>
                        {optionPoints !== undefined && (
                          <span className={cn(
                            "text-[8px] font-black uppercase tracking-widest opacity-40",
                            responses[step.id] === opt ? "text-primary opacity-100" : ""
                          )}>
                            +{optionPoints} PTS
                          </span>
                        )}
                        {responses[step.id] === opt && (
                          <div className="absolute top-2 right-2">
                            <CheckCircle2 className="w-3 h-3 text-primary" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  value={responses[step.id] || ''}
                  onChange={(e) => setResponses({ ...responses, [step.id]: e.target.value })}
                  placeholder="Descreva a conclusão ou observações..."
                  className="w-full bg-black/40 border border-white/10 rounded-xl p-4 text-white text-xs font-medium outline-none focus:border-blue-500/50 transition-all min-h-[80px] resize-none"
                />
              )}
            </div>
          ))}
        </div>

        <div className="pt-4 flex justify-end gap-3">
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
            className="bg-primary hover:bg-blue-500 text-white px-10 py-3.5 rounded-2xl font-black text-[10px] uppercase tracking-[0.2em] shadow-lg shadow-blue-500/20 transition-all active:scale-95 disabled:opacity-50 flex items-center gap-2"
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Enviando...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Enviar Conclusão
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
