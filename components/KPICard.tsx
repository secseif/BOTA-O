'use client';

import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface KPICardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  badgeText: string;
  badgeType: 'success' | 'warning' | 'error' | 'info';
  isAlert?: boolean;
}

export function KPICard({ 
  title, 
  value, 
  icon: Icon, 
  badgeText, 
  badgeType,
  isAlert 
}: KPICardProps) {
  const badgeColors = {
    success: "bg-tertiary/10 text-tertiary",
    warning: "bg-secondary/10 text-secondary",
    error: "bg-error/10 text-error",
    info: "bg-primary/10 text-primary",
  };

  return (
    <div className={cn(
      "bg-surface-container-low p-6 rounded-xl border border-outline-variant/5 hover:border-outline-variant/20 transition-all group",
      isAlert && "border-l-4 border-l-error/60"
    )}>
      <div className="flex justify-between items-start mb-4">
        <span className={cn(
          "p-3 rounded-lg",
          badgeType === 'success' ? "bg-tertiary-container/20 text-tertiary" :
          badgeType === 'warning' ? "bg-secondary-container/30 text-secondary" :
          badgeType === 'error' ? "bg-error-container/30 text-error" :
          "bg-primary-container/20 text-primary"
        )}>
          <Icon className="w-6 h-6" />
        </span>
        <span className={cn(
          "text-[10px] font-bold tracking-tighter uppercase px-2 py-1 rounded-full",
          badgeColors[badgeType],
          isAlert && "animate-pulse"
        )}>
          {badgeText}
        </span>
      </div>
      <p className="text-on-surface-variant text-xs font-bold tracking-widest uppercase mb-1">{title}</p>
      <h3 className="text-5xl font-extrabold text-on-surface tracking-tighter">{value}</h3>
    </div>
  );
}
