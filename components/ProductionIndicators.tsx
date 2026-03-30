'use client';

import { BarChart3, Info } from 'lucide-react';

export function ProductionIndicators() {
  return (
    <div className="flex flex-col gap-6">
      <div className="bg-surface-container-low p-6 rounded-xl border border-outline-variant/10 shadow-lg">
        <h4 className="text-lg font-bold text-on-surface mb-6 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-primary" />
          Indicadores de Produção
        </h4>
        
        <div className="space-y-8">
          <div>
            <div className="flex justify-between items-end mb-2">
              <div>
                <p className="text-xs font-bold text-on-surface-variant uppercase tracking-widest">Ton/Hora</p>
                <h5 className="text-xl font-extrabold text-on-surface">110 <span className="text-xs text-on-surface-variant font-medium">/ 100 meta</span></h5>
              </div>
              <span className="text-tertiary text-xs font-black">+10%</span>
            </div>
            <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
              <div className="h-full bg-tertiary rounded-full shadow-[0_0_10px_rgba(74,225,118,0.4)]" style={{ width: '100%' }}></div>
            </div>
          </div>
          
          <div>
            <div className="flex justify-between items-end mb-2">
              <div>
                <p className="text-xs font-bold text-on-surface-variant uppercase tracking-widest">Eficiência OEE</p>
                <h5 className="text-xl font-extrabold text-on-surface">78% <span className="text-xs text-on-surface-variant font-medium">/ 85% meta</span></h5>
              </div>
              <span className="text-error text-xs font-black">-7%</span>
            </div>
            <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
              <div className="h-full bg-[#f97316] rounded-full shadow-[0_0_10px_rgba(249,115,22,0.4)]" style={{ width: '78%' }}></div>
            </div>
          </div>
        </div>
      </div>
      
      <div className="bg-surface-container-highest/40 p-5 rounded-xl border border-primary/20 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-primary"></div>
        <div className="flex gap-3">
          <Info className="w-5 h-5 text-primary shrink-0" />
          <div>
            <p className="text-xs font-bold text-primary uppercase tracking-widest mb-1">Nota do Gestor</p>
            <p className="text-sm text-on-surface-variant leading-relaxed italic">
              &quot;A eficiência caiu devido à parada na bomba P-04 reportada no Painel 5W1H.&quot;
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
