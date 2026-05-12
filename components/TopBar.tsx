'use client';

import { useState, useEffect, useRef } from 'react';
import { Bell, HelpCircle, UserCircle, Search, Menu, LogOut, AlertCircle, Clock, ChevronRight, Loader2, PanelLeftClose, PanelLeftOpen, Maximize, Minimize } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { logout } from '@/app/actions/auth';
import { getActionPlans } from '@/app/actions/plans';
import { ProfileModal } from '@/components/ProfileModal';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import Image from 'next/image';
import { FormattedDate } from '@/components/FormattedDate';

interface TopBarProps {
  onMenuClick: () => void;
  onToggleSidebar?: () => void;
  isSidebarCollapsed?: boolean;
}

export function TopBar({ onMenuClick, onToggleSidebar, isSidebarCollapsed }: TopBarProps) {
  const { data: session, update } = useSession();
  const [overduePlans, setOverduePlans] = useState<any[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
      });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const loadNotifications = async () => {
    try {
      const plans = await getActionPlans();
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const overdue = plans.filter((plan: any) => {
        const planDate = new Date(plan.when);
        planDate.setHours(0, 0, 0, 0);
        return planDate < today && plan.status !== 'CONCLUIDA';
      });

      setOverduePlans(overdue);
    } catch (error) {
      console.error('Error loading notifications:', error);
    }
  };

  useEffect(() => {
    // Initial load
    const initLoad = async () => {
      await loadNotifications();
    };
    initLoad();

    // Refresh every 5 minutes
    const interval = setInterval(loadNotifications, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className={cn(
      "fixed top-0 right-0 h-16 z-40 bg-surface/70 backdrop-blur-xl border-b border-outline-variant/15 flex items-center justify-between px-4 md:px-8 transition-all duration-300",
      isSidebarCollapsed ? "w-full" : "w-full lg:w-[calc(100%-18rem)]"
    )}>
      <div className="flex items-center gap-4">
        <button 
          onClick={onMenuClick}
          className="lg:hidden p-2 text-on-surface-variant hover:text-on-surface transition-colors"
        >
          <Menu className="w-6 h-6" />
        </button>
        <button 
          onClick={onToggleSidebar}
          className="hidden lg:flex p-2 text-on-surface-variant hover:text-on-surface transition-colors"
          title={isSidebarCollapsed ? "Mostrar Menu" : "Esconder Menu"}
        >
          {isSidebarCollapsed ? <PanelLeftOpen className="w-6 h-6" /> : <PanelLeftClose className="w-6 h-6" />}
        </button>
        <span className="text-on-surface-variant font-medium text-[10px] md:text-xs tracking-widest uppercase truncate max-w-[150px] md:max-w-none">
          Sistema de Controle de Produção
        </span>
      </div>
      
      <div className="flex items-center gap-6">
        <div className="relative group hidden lg:block">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
          <input 
            type="text" 
            placeholder="Pesquisar..." 
            className="bg-surface-container-low border-none rounded-lg py-1.5 pl-10 pr-4 text-sm text-on-surface focus:ring-2 focus:ring-primary/20 w-64"
          />
        </div>
        
        <div className="flex items-center gap-6">
          <div className="relative" ref={notificationRef}>
            <button 
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 text-on-surface-variant hover:text-on-surface transition-colors outline-none"
            >
              <Bell className="w-5 h-5" />
              {overduePlans.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-error text-[10px] font-bold text-white rounded-full flex items-center justify-center ring-2 ring-background animate-pulse">
                  {overduePlans.length}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-surface-container-high border border-outline-variant/20 rounded-2xl shadow-2xl overflow-hidden z-50 animate-in fade-in zoom-in duration-200">
                <div className="p-4 border-b border-outline-variant/10 flex items-center justify-between bg-surface-container-highest/50">
                  <h3 className="text-sm font-bold text-on-surface">Notificações</h3>
                  <span className="text-[10px] font-black uppercase tracking-widest text-error bg-error/10 px-2 py-0.5 rounded">
                    {overduePlans.length} Atrasadas
                  </span>
                </div>
                
                <div className="max-h-[400px] overflow-y-auto custom-scrollbar">
                  {overduePlans.length === 0 ? (
                    <div className="p-8 text-center">
                      <div className="w-12 h-12 bg-surface-container rounded-full flex items-center justify-center mx-auto mb-3">
                        <Bell className="w-6 h-6 text-outline" />
                      </div>
                      <p className="text-xs text-on-surface-variant font-medium">Nenhuma ação atrasada no momento.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-outline-variant/5">
                      {overduePlans.map((plan) => (
                        <Link 
                          key={plan.id}
                          href="/planos-5w1h"
                          onClick={() => setShowNotifications(false)}
                          className="flex items-start gap-3 p-4 hover:bg-primary/5 transition-colors group"
                        >
                          <div className="w-8 h-8 rounded-full bg-error/10 flex items-center justify-center shrink-0">
                            <AlertCircle className="w-4 h-4 text-error" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-on-surface truncate group-hover:text-primary transition-colors">
                              {plan.what}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <Clock className="w-3 h-3 text-on-surface-variant" />
                              <span className="text-[10px] text-on-surface-variant font-medium">
                                Vencido em <FormattedDate date={plan.when} />
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-outline group-hover:text-primary transition-colors self-center" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
                
                {overduePlans.length > 0 && (
                  <Link 
                    href="/planos-5w1h"
                    onClick={() => setShowNotifications(false)}
                    className="block p-3 text-center text-[10px] font-bold uppercase tracking-widest text-primary hover:bg-primary/5 border-t border-outline-variant/10 transition-colors"
                  >
                    Ver todos os planos
                  </Link>
                )}
              </div>
            )}
          </div>
          
          <HelpCircle className="w-5 h-5 text-on-surface-variant hover:text-on-surface cursor-pointer" />
          
          <button 
            onClick={toggleFullscreen}
            className="p-2 text-on-surface-variant hover:text-on-surface transition-colors"
            title={isFullscreen ? "Sair da Tela Cheia" : "Tela Cheia"}
          >
            {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
          </button>

          <div className="flex items-center gap-3 pl-4 border-l border-outline-variant/20">
            <button 
              onClick={() => setIsProfileModalOpen(true)}
              className="text-right hidden sm:block hover:opacity-80 transition-opacity"
            >
              <p className="text-xs font-bold text-on-surface">{session?.user?.name || 'Usuário'}</p>
              <p className="text-[10px] text-on-surface-variant">{(session?.user as any)?.role || 'Operador'}</p>
            </button>
            
            <div className="relative group">
              <button 
                onClick={() => setIsProfileModalOpen(true)}
                className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-primary/20 hover:border-primary transition-all group/avatar flex items-center justify-center"
              >
                {session?.user?.image ? (
                  <Image 
                    src={session.user.image} 
                    alt="Profile" 
                    width={40}
                    height={40}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-primary/10 flex items-center justify-center">
                    <UserCircle className="w-8 h-8 text-primary fill-primary/20" />
                  </div>
                )}
              </button>
            </div>

            <form action={logout}>
              <button 
                type="submit"
                className="p-2 text-on-surface-variant hover:text-error transition-colors"
                title="Sair"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </form>
          </div>
        </div>
      </div>
      <ProfileModal isOpen={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} />
    </header>
  );
}
