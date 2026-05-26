'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  LayoutDashboard, 
  ClipboardList, 
  RotateCcw, 
  Trophy, 
  Users,
  Clock,
  MessageSquare,
  X
} from 'lucide-react';
import { cn } from '@/lib/utils';

const menuItems = [
  { name: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  { name: 'Planos 5W1H', icon: ClipboardList, href: '/planos-5w1h' },
  { name: 'Gestão de Rotinas', icon: RotateCcw, href: '/rotinas' },
  { name: 'Turnos', icon: Clock, href: '/turnos' },
  { name: 'Equipe', icon: Users, href: '/equipe' },
  { name: 'Gamificação', icon: Trophy, href: '/gamificacao' },
];

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isCollapsed?: boolean;
  onToggleCollapsed?: () => void;
}

export function Sidebar({ isOpen, onClose, isCollapsed, onToggleCollapsed }: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      {/* Overlay for mobile */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[45] lg:hidden transition-opacity duration-300"
          onClick={onClose}
        />
      )}

      <aside className={cn(
        "h-screen w-72 fixed left-0 top-0 flex flex-col bg-surface border-r border-outline/10 py-10 z-50 transition-all duration-300",
        // Mobile visibility
        isOpen ? "translate-x-0" : "-translate-x-full",
        // Desktop visibility
        isCollapsed ? "lg:-translate-x-full" : "lg:translate-x-0"
      )}>
        <div className="px-10 mb-12 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white leading-none">BOTACAO</h1>
              <p className="text-[10px] text-primary font-medium mt-1">Control Panel</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="lg:hidden p-2 text-white/40 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      
      <nav className="flex-1 px-6 space-y-2">
        {menuItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-4 px-6 py-4 rounded-xl transition-all duration-300 group",
                isActive 
                  ? "bg-primary text-white shadow-lg shadow-primary/20" 
                  : "text-white/40 hover:text-white hover:bg-white/5"
              )}
            >
              <item.icon className={cn(
                "w-5 h-5 transition-colors",
                isActive ? "text-white" : "group-hover:text-white"
              )} />
              <span className="font-semibold">{item.name}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto px-6 pt-6">
        <div className="w-full flex items-center gap-4 px-6 py-4 text-white/40 border border-white/5 rounded-xl">
          <div className="w-2 h-2 bg-[#107c41] rounded-full animate-pulse" />
          <span className="text-xs font-bold uppercase tracking-widest text-[#107c41]">Sistema Ativo</span>
        </div>
      </div>
    </aside>
    </>
  );
}
