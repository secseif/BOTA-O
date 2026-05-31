'use client';

import { useState, useTransition, useEffect } from 'react';
import { Modal } from '@/components/Modal';
import { Trophy, Star, CheckCircle2, Loader2, AlertCircle, Send, Target, ChevronRight, ChevronLeft, X, Users, UserCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { submitMissionResponses } from '@/app/actions/gamification';
import { getAllTeamMembers } from '@/app/actions/users';
import { motion, AnimatePresence } from 'motion/react';
import Image from 'next/image';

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
  
  // Custom Flow: Start at step -2 (Responsible selection) and -1 (Participants selection)
  const [currentStepIdx, setCurrentStepIdx] = useState(-2);
  const [members, setMembers] = useState<any[]>([]);
  const [selectedWhoId, setSelectedWhoId] = useState<string>('');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);

  // Load team members
  useEffect(() => {
    if (isOpen) {
      void getAllTeamMembers().then((res) => {
        setMembers(res || []);
      });
    }
  }, [isOpen]);

  // Initialize responses state based on event template steps
  const [responses, setResponses] = useState<{ [stepId: string]: string }>(() => {
    const initial: { [stepId: string]: string } = {};
    event?.template?.steps?.forEach((step: any) => {
      initial[step.id] = '';
    });
    return initial;
  });

  const steps = event?.template?.steps?.sort((a: any, b: any) => (a.order || 0) - (b.order || 0)) || [];

  // Filter visible steps based on logic
  const getVisibleSteps = () => {
    return steps.filter((step: any) => {
      if (!step.parentStepId) return true;
      const parentResponse = responses[step.parentStepId];
      return parentResponse === step.triggerValue;
    });
  };

  const visibleSteps = getVisibleSteps();
  const currentStep = visibleSteps[currentStepIdx] || null;
  const totalSteps = visibleSteps.length;
  const totalStepsWithIntro = totalSteps + 2;

  const handleNext = () => {
    if (currentStepIdx < totalSteps - 1) {
      setCurrentStepIdx(currentStepIdx + 1);
    } else {
      void handleSubmit();
    }
  };

  const handlePrev = () => {
    if (currentStepIdx > -2) {
      setCurrentStepIdx(currentStepIdx - 1);
    }
  };

  const handleSubmit = () => {
    const visibleStepIds = visibleSteps.map((s: any) => s.id);
    const formattedResponses = Object.entries(responses)
      .filter(([stepId]) => visibleStepIds.includes(stepId))
      .map(([stepId, value]) => ({
        stepId,
        value
      }));

    startTransition(async () => {
      try {
        const result = await submitMissionResponses(event.id, formattedResponses, selectedWhoId, selectedParticipants);
        if (result.success) {
          setSuccessPoints(result.earnedPoints || 0);
          onSuccess();
          setTimeout(() => {
            onClose();
            setSuccessPoints(null);
            setResponses({});
            setCurrentStepIdx(-2);
          }, 3000);
        } else {
          setError(result.error || 'Erro ao enviar missões.');
        }
      } catch (err) {
        setError('Erro de conexão com o servidor.');
      }
    });
  };

  if (!isOpen) return null;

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
            <p className="text-white/60 font-bold uppercase tracking-widest text-[10px] mt-2">Missão Concluída & Plano Gerado</p>
          </div>
          <div className="bg-white/5 border border-yellow-500/20 rounded-3xl p-6 py-8 inline-block min-w-[200px]">
            <p className="text-[10px] font-black text-yellow-500 uppercase tracking-[0.2em] mb-1">Pontos Ganhos</p>
            <p className="text-5xl font-black text-white tracking-tighter">+{successPoints}</p>
          </div>
          <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-4 max-w-sm mx-auto">
            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Ação 5W1H Criada</p>
            <p className="text-white/40 text-[9px] mt-1 uppercase">Verifique o menu &apos;Planos&apos; para acompanhar o progresso desta tarefa.</p>
          </div>
        </div>
      </Modal>
    );
  }

  // Offset computation for progress bar
  const currentStepNum = currentStepIdx === -2 ? 1 : (currentStepIdx === -1 ? 2 : currentStepIdx + 3);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm" 
      />
      
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative w-full max-w-xl bg-[#0f1115] border border-white/10 rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
      >
        <div className="p-8 pb-4">
          <div className="flex justify-between items-start mb-6">
            <div>
              <h2 className="text-xl font-black text-white uppercase tracking-tighter leading-tight flex items-center gap-2">
                <Target className="w-5 h-5 text-blue-500" />
                {event.title}
              </h2>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/20 mt-1">
                Etapa {currentStepNum} de {totalStepsWithIntro}
              </p>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-full transition-colors">
              <X className="w-5 h-5 text-white/40" />
            </button>
          </div>

          <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden mb-8">
            <motion.div 
              className="h-full bg-blue-500"
              initial={{ width: 0 }}
              animate={{ width: `${(currentStepNum / totalStepsWithIntro) * 100}%` }}
            />
          </div>
        </div>

        <div className="px-8 pb-8 flex-1 overflow-y-auto custom-scrollbar">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-500 p-4 rounded-xl text-xs font-bold mb-6 flex items-center gap-3">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}

          <AnimatePresence mode="wait">
            {currentStepIdx === -2 && (
              <motion.div
                key="step-intro-responsible"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-black uppercase tracking-widest text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded flex items-center gap-1">
                      <UserCheck className="w-3 h-3" /> Responsável
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/20">
                      Identificação do Executor
                    </span>
                  </div>
                  <h3 className="text-xl font-bold text-white leading-tight">
                    Quem será o executor responsável?
                  </h3>
                  <p className="text-xs text-white/40 leading-relaxed">
                    Sinalize qual colaborador será o responsável principal pela execução das ações deste chamado na planta.
                  </p>
                </div>

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {members.map((member) => {
                    const isSelected = selectedWhoId === member.id;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setSelectedWhoId(member.id)}
                        className={cn(
                          "w-full relative p-4 rounded-2xl border text-left flex items-center gap-3 transition-all",
                          isSelected
                            ? "bg-blue-500/15 border-blue-500 text-white shadow-lg shadow-blue-500/5"
                            : "bg-white/[0.02] border-white/5 text-white/60 hover:bg-white/5"
                        )}
                      >
                        <div className="w-8 h-8 rounded-full border border-white/10 bg-white/5 relative overflow-hidden flex-shrink-0 flex items-center justify-center text-xs font-bold text-white uppercase">
                          {member.image ? (
                            <Image src={member.image} alt={member.name} fill className="object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            member.name?.charAt(0) || '?'
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white uppercase">{member.name}</div>
                          <div className="text-[10px] text-white/40 uppercase font-mono">{member.role || 'Operador'} • Turno {member.shift || 'ADM'}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {currentStepIdx === -1 && (
              <motion.div
                key="step-intro-participants"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-black uppercase tracking-widest text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded flex items-center gap-1">
                      <Users className="w-3 h-3" /> Participantes
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/20">
                      Metas da Equipe
                    </span>
                  </div>
                  <h3 className="text-xl font-bold text-white leading-tight">
                    Quem mais participará dessa atividade?
                  </h3>
                  <p className="text-xs text-white/40 leading-relaxed">
                    Selecione outros integrantes da equipe para participar do chamado (opcional). Os pontos serão divididos adequadamente.
                  </p>
                </div>

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {members.map((member) => {
                    if (member.id === selectedWhoId) return null;
                    const isSelected = selectedParticipants.includes(member.id);
                    const toggleParticipant = () => {
                      if (isSelected) {
                        setSelectedParticipants(prev => prev.filter(id => id !== member.id));
                      } else {
                        setSelectedParticipants(prev => [...prev, member.id]);
                      }
                    };
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={toggleParticipant}
                        className={cn(
                          "w-full relative p-4 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all",
                          isSelected
                            ? "bg-blue-500/15 border-blue-500 text-white shadow-lg shadow-blue-500/5"
                            : "bg-white/[0.02] border-white/5 text-white/60 hover:bg-white/5"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full border border-white/10 bg-white/5 relative overflow-hidden flex-shrink-0 flex items-center justify-center text-xs font-bold text-white uppercase">
                            {member.image ? (
                              <Image src={member.image} alt={member.name} fill className="object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              member.name?.charAt(0) || '?'
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-white uppercase">{member.name}</div>
                            <div className="text-[10px] text-white/40 uppercase font-mono">{member.role || 'Operador'} • Turno {member.shift || 'ADM'}</div>
                          </div>
                        </div>
                        <div className="w-4 h-4 rounded border border-white/20 flex items-center justify-center text-white text-[10px] bg-black/20">
                          {isSelected && "✓"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {currentStepIdx >= 0 && currentStep && (
              <motion.div
                key={currentStep.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-black uppercase tracking-widest text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded">
                      Questão {currentStepIdx + 1}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/20">
                      {currentStep.points} PTS • {currentStep.category}
                    </span>
                  </div>
                  <h3 className="text-xl font-bold text-white leading-tight">
                    {currentStep.question}
                  </h3>
                </div>

                <div className="space-y-4">
                  {currentStep.type === 'SELECT' ? (
                    <div className="grid grid-cols-1 gap-2">
                       {currentStep.options.map((opt: string, optIdx: number) => {
                        const optionPoints = currentStep.optionPoints?.[optIdx];
                        const isSelected = responses[currentStep.id] === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setResponses(prev => ({ ...prev, [currentStep.id]: opt }))}
                            className={cn(
                              "relative p-5 rounded-2xl border text-left flex items-center justify-between transition-all group/opt",
                              isSelected
                                ? "bg-blue-500/20 border-blue-500 shadow-lg shadow-blue-500/10"
                                : "bg-white/5 border-white/5 text-white/40 hover:bg-white/10"
                            )}
                          >
                            <span className={cn(
                              "text-xs font-bold uppercase tracking-wider",
                              isSelected ? "text-white" : "text-white/60"
                            )}>
                              {opt}
                            </span>
                            {optionPoints !== undefined && optionPoints > 0 && (
                              <span className={cn(
                                "text-[10px] font-black font-mono",
                                isSelected ? "text-blue-500" : "text-white/20"
                              )}>
                                +{optionPoints} PTS
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea
                      value={responses[currentStep.id] || ''}
                      onChange={(e) => setResponses(prev => ({ ...prev, [currentStep.id]: e.target.value }))}
                      placeholder="Digite sua resposta aqui..."
                      className="w-full bg-black/40 border border-white/10 rounded-2xl p-5 text-white text-sm font-medium outline-none focus:border-blue-500/50 transition-all min-h-[150px] resize-none"
                    />
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="p-8 pt-4 border-t border-white/5 bg-white/[0.01] flex justify-between gap-4">
          <button
            type="button"
            onClick={currentStepIdx === -2 ? onClose : handlePrev}
            className="flex-1 px-6 py-4 text-[10px] font-black uppercase tracking-widest text-white/40 hover:text-white transition-all flex items-center justify-center gap-2"
          >
            {currentStepIdx === -2 ? <X className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            {currentStepIdx === -2 ? 'Cancelar' : 'Voltar'}
          </button>
          
          <button
            type="button"
            disabled={
              (currentStepIdx === -2 && !selectedWhoId) || 
              (currentStepIdx >= 0 && currentStep && !responses[currentStep.id]) || 
              isPending
            }
            onClick={handleNext}
            className="flex-[2] bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white px-10 py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-xl shadow-blue-600/20 transition-all active:scale-95 flex items-center justify-center gap-2"
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Gerando Ação 5W1H...
              </>
            ) : (
              <>
                {currentStepIdx === totalSteps - 1 ? 'Finalizar & Abrir Chamado' : 'Próxima Etapa'}
                <ChevronRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
