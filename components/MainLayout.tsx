'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { 
  LayoutDashboard, 
  Users, 
  ClipboardList, 
  Target, 
  LogOut,
  Trophy,
  Activity,
  Calendar,
  Settings
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface MainLayoutProps {
  children: React.ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  const pathname = usePathname()

  const menuItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/equipe', label: 'Equipe', icon: Users },
    { href: '/rotinas', label: 'Rotinas', icon: ClipboardList },
    { href: '/planos-5w1h', label: 'Planos de Ação', icon: Target },
    { href: '/gamificacao', label: 'Gamificação', icon: Trophy },
  ]

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex">
      {/* Sidebar */}
      <aside className="w-64 bg-[#0f1115] border-r border-white/5 flex flex-col fixed inset-y-0 z-50">
        <div className="p-6">
          <h1 className="text-xl font-black italic tracking-tighter uppercase">
            Ops<span className="text-blue-500">Center</span>
          </h1>
        </div>

        <nav className="flex-1 px-4 space-y-2">
          {menuItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all uppercase tracking-widest",
                pathname === item.href 
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20" 
                  : "text-white/40 hover:text-white hover:bg-white/5"
              )}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="p-4 mt-auto border-t border-white/5">
          <button 
            onClick={() => {/* Logout logic */}}
            className="flex items-center gap-3 px-4 py-3 w-full rounded-xl text-sm font-bold text-white/40 hover:text-error hover:bg-error/10 transition-all uppercase tracking-widest"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 ml-64 p-8 min-h-screen">
        <div className="max-w-7xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  )
}
