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
}

export function RoutineCard({ title, responsible, frequency, icon: Icon, badgeColor }: RoutineCardProps) {
  return (
    <div className="bg-surface-container-low rounded-xl overflow-hidden group hover:translate-y-[-4px] transition-all duration-300">
      <div className="p-6">
        <div className="flex justify-between items-start mb-4">
          <div className="p-3 rounded-lg bg-surface-container-highest text-primary">
            <Icon className="w-8 h-8" />
          </div>
          <span className={cn(
            "px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full",
            badgeColor
          )}>
            {frequency}
          </span>
        </div>
        <h3 className="text-lg font-bold text-on-surface mb-2 leading-snug">{title}</h3>
        <div className="flex items-center gap-2 text-on-surface-variant text-sm mb-6">
          <User className="w-4 h-4" />
          <span>{responsible}</span>
        </div>
      </div>
      <div className="grid grid-cols-3 border-t border-outline-variant/15">
        <button className="py-3 px-1 text-[10px] font-bold text-on-surface-variant hover:bg-surface-container-highest transition-colors flex flex-col items-center gap-1">
          <Eye className="w-4 h-4" /> PONTOS
        </button>
        <button className="py-3 px-1 text-[10px] font-bold text-primary hover:bg-surface-container-highest transition-colors border-x border-outline-variant/15 flex flex-col items-center gap-1">
          <ClipboardCheck className="w-4 h-4" /> CHECKLIST
        </button>
        <button className="py-3 px-1 text-[10px] font-bold text-on-surface-variant hover:bg-surface-container-highest transition-colors flex flex-col items-center gap-1">
          <RotateCcw className="w-4 h-4" /> HISTÓRICO
        </button>
      </div>
    </div>
  );
}
