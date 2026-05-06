'use client';

import { useState, useEffect, useTransition } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { 
  ClipboardList, Plus, Trash2, ChevronLeft, 
  Settings2, HelpCircle, Save, Loader2, AlertCircle,
  Type, ListFilter, Star
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getEventTemplates, createTemplate, updateTemplate, deleteTemplate } from '@/app/actions/events';
import Link from 'next/link';

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const initialTemplate = {
    name: '',
    description: '',
    steps: [
      { question: '', type: 'TEXT', options: [] as string[], points: 0, category: 'INDIVIDUAL', optionPoints: [] as number[], parentStepIndex: null as number | null, triggerValue: null as string | null }
    ]
  };

  const [newTemplate, setNewTemplate] = useState(initialTemplate);

  const loadTemplates = async () => {
    setLoading(true);
    const data = await getEventTemplates();
    setTemplates(data);
    setLoading(false);
  };

  useEffect(() => {
    void loadTemplates();
  }, []);

  const handleEdit = (template: any) => {
    setEditingId(template.id);
    setIsCreating(true);
    
    const mappedSteps = template.steps.map((step: any) => {
      let parentStepIndex = null;
      if (step.parentStepId) {
        parentStepIndex = template.steps.findIndex((s: any) => s.id === step.parentStepId);
      }
      return {
        ...step,
        parentStepIndex
      };
    });

    setNewTemplate({
      name: template.name,
      description: template.description || '',
      steps: mappedSteps
    });
    
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async () => {
    if (!newTemplate.name) {
      setError('O nome do modelo é obrigatório.');
      return;
    }
    if (newTemplate.steps.some(s => !s.question)) {
      setError('Todas as perguntas precisam de um texto.');
      return;
    }

    startTransition(async () => {
      const result = editingId 
        ? await updateTemplate(editingId, newTemplate)
        : await createTemplate(newTemplate);

      if (result.success) {
        setNewTemplate(initialTemplate);
        setEditingId(null);
        setIsCreating(false);
        void loadTemplates();
      } else {
        setError(result.error || 'Erro ao processar modelo.');
      }
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Deseja realmente excluir este modelo?')) return;
    const result = await deleteTemplate(id);
    if (result.success) loadTemplates();
  };

  const addStep = () => {
    setNewTemplate({
      ...newTemplate,
      steps: [...newTemplate.steps, { question: '', type: 'TEXT', options: [], points: 0, category: 'INDIVIDUAL', optionPoints: [], parentStepIndex: null, triggerValue: null }]
    });
  };

  const removeStep = (index: number) => {
    const steps = [...newTemplate.steps];
    steps.splice(index, 1);
    setNewTemplate({ ...newTemplate, steps });
  };

  const updateStep = (index: number, field: string, value: any) => {
    const steps = [...newTemplate.steps];
    (steps[index] as any)[field] = value;
    setNewTemplate({ ...newTemplate, steps });
  };

  return (
    <MainLayout>
      <div className="flex items-center gap-4 mb-8">
        <Link 
          href="/gamificacao"
          className="p-2 bg-white/5 hover:bg-white/10 rounded-xl transition-all border border-white/5"
        >
          <ChevronLeft className="w-5 h-5 text-white/60" />
        </Link>
        <div>
          <h2 className="text-3xl font-black tracking-tighter text-white uppercase italic">
            Gerenciar <span className="text-blue-500">Modelos</span>
          </h2>
          <p className="text-xs font-black uppercase tracking-widest text-white/40">Questionários para eventos</p>
        </div>

        {!isCreating && (
          <button 
            onClick={() => setIsCreating(true)}
            className="ml-auto bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-2xl flex items-center gap-2 border border-blue-400/20 shadow-lg shadow-blue-600/20 transition-all font-black text-[10px] uppercase tracking-widest"
          >
            <Plus className="w-4 h-4" />
            Novo Modelo
          </button>
        )}
      </div>

      {isCreating ? (
        <div className="bg-[#0f1115] border border-white/5 rounded-[2.5rem] p-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex justify-between items-center bg-white/5 -m-8 mb-8 p-8 border-b border-white/5">
            <h3 className="font-black text-white uppercase italic tracking-tighter text-xl flex items-center gap-3">
              <div className="p-2 bg-blue-500/10 rounded-xl">
                {editingId ? <Settings2 className="w-5 h-5 text-blue-500" /> : <Plus className="w-5 h-5 text-blue-500" />}
              </div>
              {editingId ? 'Editar Modelo' : 'Criar Novo Modelo'}
            </h3>
            <div className="flex gap-3">
              <button 
                onClick={() => {
                  setIsCreating(false);
                  setEditingId(null);
                  setNewTemplate(initialTemplate);
                }}
                className="text-[10px] font-black uppercase tracking-widest text-white/40 hover:text-white px-4 py-2"
              >
                Cancelar
              </button>
              <button 
                onClick={handleSave}
                disabled={isPending}
                className="bg-blue-600 hover:bg-blue-500 text-white px-8 py-2.5 rounded-2xl flex items-center gap-2 border border-blue-400/20 shadow-lg shadow-blue-600/20 transition-all font-black text-[10px] uppercase tracking-widest disabled:opacity-50"
              >
                {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {editingId ? 'Atualizar Modelo' : 'Salvar Modelo'}
              </button>
            </div>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-500 p-4 rounded-xl text-xs font-bold flex items-center gap-3">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Nome do Modelo</label>
              <input 
                type="text" 
                placeholder="Ex: Checklist de Manutenção"
                className="w-full bg-black/40 border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-blue-500/50 transition-all"
                value={newTemplate.name}
                onChange={e => setNewTemplate({ ...newTemplate, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-white/40 ml-1">Descrição</label>
              <input 
                type="text" 
                placeholder="Breve descrição do propósito..."
                className="w-full bg-black/40 border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-blue-500/50 transition-all"
                value={newTemplate.description}
                onChange={e => setNewTemplate({ ...newTemplate, description: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="text-xs font-black uppercase tracking-widest text-white/60 mb-6 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-blue-500" />
              Perguntas do Questionário
            </h4>
            
            {newTemplate.steps.map((step, idx) => (
              <div key={idx} className="bg-white/[0.02] border border-white/5 rounded-3xl p-6 space-y-4 group relative">
                <button 
                  onClick={() => removeStep(idx)}
                  className="absolute top-4 right-4 text-white/10 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>

                <div className="flex gap-4">
                  <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-500 flex items-center justify-center font-black text-xs shrink-0 mt-1">
                    {idx + 1}
                  </div>
                  <div className="flex-1 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                      <div className="md:col-span-3">
                        <input 
                          type="text" 
                          placeholder="Nome da Missao (Ex: Adicionar Linha Nova)"
                          className="w-full bg-black/40 border border-white/10 rounded-xl p-3 text-white text-sm font-bold outline-none focus:border-blue-500/50 transition-all"
                          value={step.question}
                          onChange={e => updateStep(idx, 'question', e.target.value)}
                        />
                      </div>
                      <div>
                        <select 
                          className="w-full bg-black/40 border border-white/10 rounded-xl p-3 text-white text-xs font-black uppercase tracking-widest outline-none focus:border-blue-500/50 transition-all cursor-pointer"
                          value={step.type}
                          onChange={e => {
                            const newType = e.target.value;
                            const steps = [...newTemplate.steps];
                            steps[idx] = { ...steps[idx], type: newType };
                            if (newType === 'SELECT' && (!steps[idx].options || steps[idx].options.length === 0)) {
                              steps[idx].options = ['Opção 1'];
                              steps[idx].optionPoints = [0];
                            }
                            setNewTemplate({ ...newTemplate, steps });
                          }}
                        >
                          <option value="TEXT">Resposta Texto</option>
                          <option value="SELECT">Múltipla Escolha</option>
                        </select>
                      </div>
                      <div>
                        <input 
                          type="number" 
                          placeholder="Pts"
                          className="w-full bg-black/40 border border-white/10 rounded-xl p-3 text-white text-sm font-bold outline-none focus:border-blue-500/50 transition-all"
                          value={step.points}
                          onChange={e => updateStep(idx, 'points', parseInt(e.target.value) || 0)}
                        />
                      </div>
                      <div>
                        <select 
                          className="w-full bg-black/40 border border-white/10 rounded-xl p-3 text-white text-xs font-black uppercase tracking-widest outline-none focus:border-blue-500/50 transition-all cursor-pointer"
                          value={step.category}
                          onChange={e => updateStep(idx, 'category', e.target.value)}
                        >
                          <option value="INDIVIDUAL">Individual</option>
                          <option value="EQUIPE">Equipe</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-white/20">Lógica Condicional (Opcional)</label>
                        <div className="flex gap-2">
                          <select 
                            className="flex-1 bg-black/40 border border-white/10 rounded-xl p-2 text-white text-[10px] font-bold outline-none"
                            value={step.parentStepIndex || ''}
                            onChange={e => {
                              const val = e.target.value;
                              const steps = [...newTemplate.steps];
                              steps[idx] = { ...steps[idx], parentStepIndex: val === '' ? null : parseInt(val) };
                              setNewTemplate({ ...newTemplate, steps });
                            }}
                          >
                            <option value="">Sempre Visível</option>
                            {newTemplate.steps.slice(0, idx).map((s: any, sIdx: number) => {
                              if (s.type !== 'SELECT') return null;
                              return (
                                <option key={sIdx} value={sIdx}>Depende da pergunta {sIdx + 1}</option>
                              );
                            })}
                          </select>
                          
                          {step.parentStepIndex !== undefined && step.parentStepIndex !== null && (
                            <select 
                              className="flex-1 bg-black/40 border border-white/10 rounded-xl p-2 text-white text-[10px] font-bold outline-none"
                              value={step.triggerValue || ''}
                              onChange={e => updateStep(idx, 'triggerValue', e.target.value)}
                            >
                              <option value="">Selecione o Valor...</option>
                              {newTemplate.steps[step.parentStepIndex]?.options?.map((opt: string) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </div>

                    {step.type === 'SELECT' && (
                      <div className="space-y-3 pl-4 border-l-2 border-blue-500/20">
                        <label className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center justify-between">
                          Configurar Opções e Pontos
                          <button 
                            type="button"
                            onClick={() => {
                              const steps = [...newTemplate.steps];
                              steps[idx].options = [...(steps[idx].options || []), `Opção ${(steps[idx].options?.length || 0) + 1}`];
                              steps[idx].optionPoints = [...(steps[idx].optionPoints || []), 0];
                              setNewTemplate({ ...newTemplate, steps });
                            }}
                            className="bg-blue-500/10 text-blue-500 px-2 py-1 rounded-lg hover:bg-blue-500/20 transition-all text-[8px]"
                          >
                            + Adicionar Opção
                          </button>
                        </label>
                        
                        <div className="space-y-2">
                          {(step.options || []).map((opt: string, optIdx: number) => (
                            <div key={optIdx} className="flex gap-2 items-center">
                              <input 
                                type="text" 
                                placeholder={`Opção ${optIdx + 1}`}
                                className="flex-1 bg-black/20 border border-white/5 rounded-xl p-2 text-white text-xs outline-none focus:border-blue-500/30 transition-all"
                                value={opt}
                                onChange={e => {
                                  const steps = [...newTemplate.steps];
                                  steps[idx].options[optIdx] = e.target.value;
                                  setNewTemplate({ ...newTemplate, steps });
                                }}
                              />
                              <div className="flex items-center gap-2 bg-black/20 border border-white/5 rounded-xl px-2">
                                <Star className="w-3 h-3 text-yellow-500" />
                                <input 
                                  type="number" 
                                  placeholder="Pts"
                                  className="w-12 bg-transparent text-white text-xs font-bold p-2 outline-none"
                                  value={step.optionPoints?.[optIdx] || 0}
                                  onChange={e => {
                                    const steps = [...newTemplate.steps];
                                    if (!steps[idx].optionPoints) steps[idx].optionPoints = [];
                                    steps[idx].optionPoints[optIdx] = parseInt(e.target.value) || 0;
                                    setNewTemplate({ ...newTemplate, steps });
                                  }}
                                />
                              </div>
                              <button 
                                type="button"
                                onClick={() => {
                                  const steps = [...newTemplate.steps];
                                  steps[idx].options.splice(optIdx, 1);
                                  steps[idx].optionPoints.splice(optIdx, 1);
                                  setNewTemplate({ ...newTemplate, steps });
                                }}
                                className="p-2 text-white/10 hover:text-red-500 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}

            <button 
              onClick={addStep}
              className="w-full py-4 border-2 border-dashed border-white/5 hover:border-blue-500/30 rounded-3xl flex items-center justify-center gap-2 text-white/20 hover:text-blue-500 transition-all group"
            >
              <Plus className="w-5 h-5 group-hover:scale-110 transition-transform" />
              <span className="font-black text-[10px] uppercase tracking-[0.2em]">Adicionar Pergunta</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-48 bg-white/5 rounded-[2.5rem] animate-pulse" />
            ))
          ) : templates.length > 0 ? (
            templates.map(template => (
              <div key={template.id} className="bg-[#0f1115] border border-white/5 rounded-[2.5rem] p-8 h-full flex flex-col group hover:border-blue-500/30 transition-all">
                <div className="flex justify-between items-start mb-6">
                  <div className="p-3 bg-blue-500/10 rounded-2xl text-blue-500">
                    <ClipboardList className="w-6 h-6" />
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleEdit(template)}
                      className="p-2.5 bg-white/5 border border-white/5 rounded-xl text-white/40 hover:text-blue-500 hover:bg-blue-500/10 transition-all"
                    >
                      <Settings2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => handleDelete(template.id)}
                      className="p-2 text-white/10 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1">
                  <h4 className="text-lg font-black text-white italic uppercase tracking-tighter mb-2 group-hover:text-blue-500 transition-colors">
                    {template.name}
                  </h4>
                  <p className="text-xs text-white/40 font-medium line-clamp-2 mb-6">
                    {template.description || 'Sem descrição.'}
                  </p>
                </div>

                <div className="pt-6 border-t border-white/5 flex items-center justify-between">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <HelpCircle className="w-3.5 h-3.5 text-blue-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/60">
                        {template.steps?.length || 0} Missões
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Star className="w-3.5 h-3.5 text-yellow-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/60">
                        {template.steps?.reduce((acc: number, s: any) => acc + (s.points || 0), 0)} Pontos Totais
                      </span>
                    </div>
                  </div>
                  <div className="flex -space-x-2">
                    {template.steps?.slice(0, 3).map((s: any, i: number) => (
                      <div key={i} className="w-6 h-6 rounded-lg bg-white/5 border border-[#0f1115] flex items-center justify-center text-[8px] font-black">
                        {s.type === 'SELECT' ? <ListFilter className="w-2.5 h-2.5 opacity-40" /> : <Type className="w-2.5 h-2.5 opacity-40" />}
                      </div>
                    ))}
                    {template.steps?.length > 3 && (
                      <div className="w-6 h-6 rounded-lg bg-white/5 border border-[#0f1115] flex items-center justify-center text-[8px] font-black text-white/40">
                        +{template.steps.length - 3}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="col-span-full py-20 bg-white/5 rounded-[3rem] border border-dashed border-white/10 flex flex-col items-center justify-center gap-4 opacity-50">
              <ClipboardList className="w-12 h-12" />
              <p className="text-xs font-black uppercase tracking-widest">Nenhum modelo criado ainda</p>
            </div>
          )}
        </div>
      )}
    </MainLayout>
  );
}
