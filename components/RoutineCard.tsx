'use client';

import { 
  Eye, 
  RotateCcw, 
  ClipboardCheck, 
  User, 
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface RoutineCardProps {
  title: string;
  responsible: string;
  frequency: string;
  icon: any;
  badgeColor: string;
  setor?: string;
}

export function RoutineCard({ title, responsible, frequency, icon: Icon, badgeColor, setor }: RoutineCardProps) {
  return (
    <div className="bg-[#0f1115] border border-white/5 rounded-[2rem] overflow-hidden group hover:translate-y-[-4px] transition-all duration-300 shadow-2xl hover:border-blue-600/20">
      <div className="p-8">
        <div className="flex justify-between items-start mb-6">
          <div className="p-4 rounded-2xl bg-blue-600/10 text-blue-500 group-hover:scale-110 transition-transform">
            <Icon className="w-8 h-8" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className={cn(
              "px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.2em] rounded-full shadow-lg",
              badgeColor
            )}>
              {frequency}
            </span>
            {setor && (
              <span className="text-[9px] font-black text-white/20 uppercase tracking-widest">{setor}</span>
            )}
          </div>
        </div>
        <h3 className="text-xl font-black text-white mb-3 leading-tight uppercase italic tracking-tighter">{title}</h3>
        <div className="flex items-center gap-3 text-white/40 text-xs font-bold uppercase tracking-widest mb-6">
          <User className="w-4 h-4 text-blue-500" />
          <span>{responsible}</span>
        </div>
      </div>
      <div className="grid grid-cols-3 border-t border-white/5 bg-black/20">
        <button className="py-5 px-1 text-[9px] font-black text-white/20 hover:text-white hover:bg-white/5 transition-all flex flex-col items-center gap-2 uppercase tracking-widest">
          <Eye className="w-4 h-4" /> PONTOS
        </button>
        <button className="py-5 px-1 text-[9px] font-black text-blue-500 hover:bg-blue-600/10 transition-all border-x border-white/5 flex flex-col items-center gap-2 uppercase tracking-widest">
          <ClipboardCheck className="w-4 h-4" /> CHECKLIST
        </button>
        <button className="py-5 px-1 text-[9px] font-black text-white/20 hover:text-white hover:bg-white/5 transition-all flex flex-col items-center gap-2 uppercase tracking-widest">
          <RotateCcw className="w-4 h-4" /> HISTÓRICO
        </button>
      </div>
    </div>
  );
}
