'use client'

import { useState, useEffect } from 'react'
import { MainLayout } from '@/components/MainLayout'
import { getDashboardStats, getTeamStats } from '@/app/actions/stats'
import { cn } from '@/lib/utils'
import { LayoutDashboard, CheckCircle2, TrendingUp, Users, Calendar } from 'lucide-react'
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell 
} from 'recharts'

export default function DashboardPage() {
  const [stats, setStats] = useState<any>(null)
  const [teamStats, setTeamStats] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true)
      try {
        const [dashboardStats, tStats] = await Promise.all([
          getDashboardStats(),
          getTeamStats()
        ])
        setStats(dashboardStats)
        setTeamStats(tStats)
      } catch (error) {
        console.error('Error loading dashboard stats:', error)
      } finally {
        setIsLoading(false)
      }
    }
    loadData()
  }, [])

  const chartData = teamStats.map(s => ({
    name: s.role.replace('_', ' '),
    concluidas: s.year
  })).filter(d => d.concluidas > 0)

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-[2.75rem] font-extrabold tracking-tight text-on-surface leading-none mb-2">Dashboard</h2>
          <p className="text-on-surface-variant text-sm max-w-2xl font-medium opacity-80">Visão geral do desempenho e conclusão de ações em tempo real.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {[
          { label: 'Concluída', value: stats?.counts?.CONCLUIDA || 0, icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
          { label: 'Em Andamento', value: stats?.counts?.EM_ANDAMENTO || 0, icon: TrendingUp, color: 'text-blue-500', bg: 'bg-blue-500/10' },
          { label: 'Atrasada', value: stats?.counts?.ATRASADA || 0, icon: Calendar, color: 'text-error', bg: 'bg-error/10' },
          { label: 'Aberta', value: stats?.counts?.ABERTA || 0, icon: LayoutDashboard, color: 'text-orange-500', bg: 'bg-orange-500/10' }
        ].map((item, i) => (
          <div key={i} className="bg-[#0f1115] p-6 rounded-3xl border border-white/5 flex items-center gap-6">
            <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center", item.bg)}>
              <item.icon className={cn("w-7 h-7", item.color)} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40 mb-1">{item.label}</p>
              <h3 className="text-3xl font-black text-white">{item.value}</h3>
              <p className="text-[10px] font-medium text-white/20">Total de Ações</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 mb-6">
        <div className="h-px flex-1 bg-white/5"></div>
        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-white/20">Ações Concluídas por Período</span>
        <div className="h-px flex-1 bg-white/5"></div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {[
          { label: 'Hoje', value: stats?.today || 0, icon: CheckCircle2, color: 'text-blue-500', bg: 'bg-blue-500/10' },
          { label: 'Semana', value: stats?.week || 0, icon: TrendingUp, color: 'text-purple-500', bg: 'bg-purple-500/10' },
          { label: 'Mês', value: stats?.month || 0, icon: Calendar, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
          { label: 'Ano', value: stats?.year || 0, icon: LayoutDashboard, color: 'text-orange-500', bg: 'bg-orange-500/10' }
        ].map((item, i) => (
          <div key={i} className="bg-[#0f1115] p-6 rounded-3xl border border-white/5 flex items-center gap-6">
            <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center", item.bg)}>
              <item.icon className={cn("w-7 h-7", item.color)} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-white/40 mb-1">{item.label}</p>
              <h3 className="text-3xl font-black text-white">{item.value}</h3>
              <p className="text-[10px] font-medium text-white/20">Ações Concluídas</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#0f1115] p-8 rounded-3xl border border-white/5">
          <div className="flex items-center justify-between mb-8">
            <h3 className="text-lg font-bold text-white flex items-center gap-3">
              <TrendingUp className="w-5 h-5 text-blue-500" />
              Desempenho por Equipe (Ano)
            </h3>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: '#ffffff40', fontSize: 10, fontWeight: 700 }}
                  dy={10}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: '#ffffff40', fontSize: 10, fontWeight: 700 }}
                />
                <Tooltip 
                  cursor={{ fill: '#ffffff05' }}
                  contentStyle={{ 
                    backgroundColor: '#0f1115', 
                    border: '1px solid rgba(255,255,255,0.05)',
                    borderRadius: '16px',
                    fontSize: '12px',
                    fontWeight: 700
                  }}
                />
                <Bar dataKey="concluidas" radius={[6, 6, 0, 0]} barSize={40}>
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#06b6d4'][index % 6]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#0f1115] p-8 rounded-3xl border border-white/5">
          <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-3">
            <Users className="w-5 h-5 text-purple-500" />
            Resumo por Setor
          </h3>
          <div className="space-y-4">
            {teamStats.map((s, i) => (
              <div key={i} className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                <div>
                  <p className="text-xs font-bold text-white/60 uppercase tracking-tighter">{s.role.replace('_', ' ')}</p>
                  <p className="text-[10px] text-white/20 font-medium">{s.year} concluídas no ano</p>
                </div>
                <div className="text-right">
                  <span className="text-lg font-black text-white">{s.month}</span>
                  <p className="text-[8px] font-bold text-blue-500 uppercase">Este Mês</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </MainLayout>
  )
}
