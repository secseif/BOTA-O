'use client';

import { MainLayout } from '@/components/MainLayout';
import { RoutineCard } from '@/components/RoutineCard';
import { 
  Brush, 
  Eye, 
  Trash2, 
  Zap, 
  Plus, 
  Search,
  Camera,
  Check,
  X
} from 'lucide-react';
import { useState } from 'react';
import { Modal } from '@/components/Modal';

const routines = [
  { id: '1', title: 'Rota de Limpeza e Organização 5S - Reatores', responsible: 'Eng. Marcos', frequency: 'Diária', icon: Brush, badgeColor: 'bg-tertiary/10 text-tertiary' },
  { id: '2', title: 'Inspeção Técnica de Bombas Centrífugas - Área A', responsible: 'Téc. Roberto Silva', frequency: 'Semanal', icon: Eye, badgeColor: 'bg-secondary-container text-on-secondary-container' },
  { id: '3', title: 'Auditoria 5S Permanente - Almoxarifado Central', responsible: 'Eng. Amanda', frequency: 'Diária', icon: Trash2, badgeColor: 'bg-tertiary/10 text-tertiary' },
  { id: '4', title: 'Ronda de Painéis Elétricos - Subestação Norte', responsible: 'Elet. Carlos', frequency: 'Mensal', icon: Zap, badgeColor: 'bg-secondary-container text-on-secondary-container' },
];

export default function RoutinesPage() {
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);

  return (
    <MainLayout>
      <div className="mb-10">
        <h1 className="text-[2.75rem] font-bold tracking-tight text-on-surface leading-tight mb-2">Gestão de Rotinas Industriais</h1>
        <p className="text-on-surface-variant max-w-2xl leading-relaxed">Painel operacional para controle de inspeções técnicas, limpezas programadas e auditorias de 5S em tempo real.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {routines.map((routine) => (
          <div key={routine.id} onClick={() => setIsChecklistOpen(true)} className="cursor-pointer">
            <RoutineCard {...routine} />
          </div>
        ))}
        
        <div className="border-2 border-dashed border-outline-variant/30 rounded-xl flex flex-col items-center justify-center p-8 group hover:border-primary/50 cursor-pointer transition-colors">
          <div className="w-12 h-12 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant group-hover:text-primary transition-colors mb-3">
            <Plus className="w-6 h-6" />
          </div>
          <span className="font-bold text-on-surface-variant group-hover:text-on-surface transition-colors">Nova Rota de Rotina</span>
        </div>
      </div>

      <Modal 
        isOpen={isChecklistOpen} 
        onClose={() => setIsChecklistOpen(false)} 
        title="Checklist da Rota: 5S Reatores"
      >
        <div className="space-y-8">
          <section>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center text-[10px] font-bold text-on-primary-container">1</div>
              <h4 className="font-bold text-on-surface uppercase tracking-wider text-sm">Seiri (Utilização / Senso de Descarte)</h4>
            </div>
            <div className="space-y-4">
              <div className="bg-surface-container-high p-4 rounded-lg flex items-center justify-between gap-6">
                <span className="text-sm text-on-surface leading-tight">Existem itens desnecessários ou obsoletos na área do reator?</span>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-md overflow-hidden border border-outline-variant/30">
                    <button className="px-3 py-1.5 text-xs font-bold bg-surface-container-highest text-on-surface-variant hover:bg-tertiary/20">SIM</button>
                    <button className="px-3 py-1.5 text-xs font-bold bg-tertiary-container text-on-tertiary-container">NÃO</button>
                    <button className="px-3 py-1.5 text-xs font-bold bg-surface-container-highest text-on-surface-variant hover:bg-primary/20">N/A</button>
                  </div>
                  <button className="p-2 rounded-md bg-surface-container-highest text-on-surface-variant hover:text-primary transition-colors">
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center text-[10px] font-bold text-on-primary-container">2</div>
              <h4 className="font-bold text-on-surface uppercase tracking-wider text-sm">Seiton (Arrumação / Senso de Ordenação)</h4>
            </div>
            <div className="space-y-4">
              <div className="bg-surface-container-high p-4 rounded-lg flex items-center justify-between gap-6">
                <span className="text-sm text-on-surface leading-tight">Ferramentas de manutenção estão identificadas e em seus devidos suportes?</span>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-md overflow-hidden border border-outline-variant/30">
                    <button className="px-3 py-1.5 text-xs font-bold bg-tertiary-container text-on-tertiary-container">SIM</button>
                    <button className="px-3 py-1.5 text-xs font-bold bg-surface-container-highest text-on-surface-variant">NÃO</button>
                    <button className="px-3 py-1.5 text-xs font-bold bg-surface-container-highest text-on-surface-variant">N/A</button>
                  </div>
                  <button className="p-2 rounded-md bg-surface-container-highest text-on-surface-variant">
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="mt-8 flex justify-end gap-3">
          <button 
            onClick={() => setIsChecklistOpen(false)}
            className="px-6 py-2.5 rounded-lg font-bold text-sm text-on-surface hover:bg-surface-container-high transition-colors"
          >
            Cancelar
          </button>
          <button className="px-8 py-2.5 rounded-lg font-bold text-sm bg-primary-container text-on-primary-container shadow-lg shadow-primary-container/20 hover:scale-[1.02] active:scale-[0.98] transition-all">
            Finalizar Checklist
          </button>
        </div>
      </Modal>
    </MainLayout>
  );
}
