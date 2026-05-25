'use client';

import { useState } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { FloatingChat } from './FloatingChat';
import { cn } from '@/lib/utils';

export function MainLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar 
        isOpen={isSidebarOpen} 
        onClose={() => setIsSidebarOpen(false)} 
        isCollapsed={isSidebarCollapsed}
        onToggleCollapsed={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />
      <div className={cn(
        "min-h-screen transition-all duration-300 pt-16",
        isSidebarCollapsed ? "lg:ml-0" : "lg:ml-72"
      )}>
        <TopBar 
          onMenuClick={() => setIsSidebarOpen(true)} 
          onToggleSidebar={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          isSidebarCollapsed={isSidebarCollapsed}
        />
        <main className="p-4 md:p-8 max-w-[1600px] mx-auto">
          {children}
        </main>
      </div>
      <FloatingChat />
    </div>
  );
}
