'use client'

import { useState, useEffect } from 'react'
import { MainLayout } from '@/components/MainLayout'
import { getDashboardStats, getTeamStats, getDashboardActions } from '@/app/actions/stats'
import { cn } from '@/lib/utils'
import { LayoutDashboard, CheckCircle2, TrendingUp, Users, Calendar, AlertCircle, Clock } from 'lucide-react'
import { FormattedDate } from '@/components/FormattedDate'
import Image from 'next/image'
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  PieChart,
  Pie
} from 'recharts'

export default function DashboardPage() {
  const [stats, setStats] = useState<any>(null)
  const [teamStats, setTeamStats] = useState<any[]>([])
  const [dashboardActions, setDashboardActions] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true)
      try {
        const [dashboardStats, tStats, actions] = await Promise.all([
          getDashboardStats(),
          getTeamStats(),
          getDashboardActions()
        ])
        setStats(dashboardStats)
        setTeamStats(tStats)
        setDashboardActions(actions)
      } catch (error) {
        console.error('Error loading dashboard stats:', error)
      } finally {
        setIsLoading(false)
      }
    }
    loadData()
  }, [])

  const currentMonth = stats?.month || 0
  const lastMonth = stats?.lastMonth || 0
  
  const improvement = lastMonth > 0 
    ? ((currentMonth - lastMonth) / lastMonth) * 100 
    : currentMonth > 0 ? 100 : 0

  const progressData = [
    { name: 'Este Mês', value: currentMonth, fill: '#3b82f6' },
    { name: 'Mês Passado', value: lastMonth, fill: '#1e293b' }
  ]

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-[2.75rem] font-extrabold tracking-tight text-on-surface leading-none mb-2 italic uppercase">
            Visão <span className="text-blue-500">Geral</span>
          </h2>
          <p className="text-on-surface-variant text-sm max-w-2xl font-medium opacity-80 uppercase tracking-widest">Resumo executivo de performance e metas.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        {[
          { label: 'Concluídas', value: stats?.counts?.CONCLUIDA || 0, icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
          { label: 'Atrasadas', value: stats?.counts?.ATRASADA || 0, icon: Calendar, color: 'text-error', bg: 'bg-error/10' },
          { label: 'Em Andamento', value: stats?.counts?.EM_ANDAMENTO || 0, icon: TrendingUp, color: 'text-blue-500', bg: 'bg-blue-500/10' },
          { label: 'Total Aberta', value: (stats?.counts?.EM_ANDAMENTO || 0) + (stats?.counts?.ATRASADA || 0), icon: LayoutDashboard, color: 'text-orange-500', bg: 'bg-orange-500/10' }
        ].map((item, i) => (
          <div key={i} className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 flex flex-col gap-6 hover:border-blue-500/30 transition-all group shadow-2xl">
            <div className={cn("w-5 h-5 rounded-md flex items-center justify-center transition-transform group-hover:scale-110", item.bg)}>
              <item.icon className={cn("w-2.5 h-2.5", item.color)} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40 mb-2">{item.label}</p>
              <h3 className="text-5xl font-black text-white tracking-tighter">{item.value}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-12">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-2xl font-black text-white uppercase italic tracking-tighter">
              Ações do <span className="text-blue-500">Dia & Urgentes</span>
            </h3>
            <p className="text-white/40 text-xs font-medium uppercase tracking-widest mt-1">Monitoramento em tempo real de prioridades críticas.</p>
          </div>
        </div>

        <div className="bg-[#0f1115] rounded-[2.5rem] border border-white/5 overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/5">
                  <th className="px-8 py-5 text-[10px] font-black uppercase tracking-[0.2em] text-white/40">O Que (What)</th>
                  <th className="px-8 py-5 text-[10px] font-black uppercase tracking-[0.2em] text-white/40">Responsável</th>
                  <th className="px-8 py-5 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 text-center">Datas (Criação / Limite)</th>
                  <th className="px-8 py-5 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 text-center">Prioridade</th>
                  <th className="px-8 py-5 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-8 py-12 text-center text-white/20 italic">Carregando ações...</td>
                  </tr>
                ) : dashboardActions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-8 py-12 text-center text-white/20 italic">Nenhuma ação crítica para hoje.</td>
                  </tr>
                ) : (
                  dashboardActions.map((action) => (
                    <tr key={action.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-8 py-6">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-bold text-white">{action.what}</span>
                            {new Date(action.createdAt).toDateString() === new Date().toDateString() && (
                              <span className="bg-blue-500 text-[8px] font-black text-white px-1.5 py-0.5 rounded uppercase tracking-widest">Novo</span>
                            )}
                          </div>
                          <span className="text-[10px] text-white/30 uppercase tracking-wider">{action.category}</span>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center text-[10px] font-bold text-blue-500 border border-white/10 overflow-hidden">
                            {action.who?.image ? (
                              <Image src={action.who.image} alt="" width={32} height={32} className="object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              action.who?.name?.charAt(0) || '?'
                            )}
                          </div>
                          <span className="text-sm text-white/60 font-medium">{action.who?.name || 'N/A'}</span>
                        </div>
                      </td>
                      <td className="px-8 py-6 text-center">
                        <div className="flex items-center justify-center gap-2 text-xs font-mono">
                          <span className="text-white/40"><FormattedDate date={action.createdAt} /></span>
                          <span className="text-white/20">/</span>
                          <span className="text-blue-500 font-bold"><FormattedDate date={action.when} /></span>
                        </div>
                      </td>
                      <td className="px-8 py-6 text-center">
                        <span className={cn(
                          "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter",
                          action.prioritySLA === 'URGENTE_24H' ? "bg-error/20 text-error" : 
                          action.prioritySLA === 'IMPORTANTE_7D' ? "bg-orange-500/20 text-orange-500" :
                          "bg-blue-500/20 text-blue-500"
                        )}>
                          {action.prioritySLA === 'URGENTE_24H' ? 'URGENTE' : 
                           action.prioritySLA === 'IMPORTANTE_7D' ? 'MÉDIO' : 'NORMAL'}
                        </span>
                      </td>
                      <td className="px-8 py-6 text-right">
                        <div className="flex items-center justify-end gap-4">
                          <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase text-white/40">
                            <Clock className="w-3 h-3" />
                            {action.status.replace('_', ' ')}
                          </span>
                          <button 
                            onClick={async (e) => {
                              e.preventDefault();
                              const { updateActionPlan } = await import('@/app/actions/plans');
                              await updateActionPlan(action.id, { status: 'CONCLUIDA' });
                              // Refresh data
                              const actions = await getDashboardActions();
                              setDashboardActions(actions);
                              const dashboardStats = await getDashboardStats();
                              setStats(dashboardStats);
                            }}
                            className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center hover:bg-emerald-500 hover:text-white transition-all group/btn"
                            title="Concluir Ação"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </MainLayout>
  )
}
