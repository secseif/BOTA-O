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
  Cell,
  PieChart,
  Pie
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
          { label: 'Total Aberta', value: stats?.counts?.ABERTA || 0, icon: LayoutDashboard, color: 'text-orange-500', bg: 'bg-orange-500/10' }
        ].map((item, i) => (
          <div key={i} className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 flex flex-col gap-6 hover:border-blue-500/30 transition-all group shadow-2xl">
            <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-110", item.bg)}>
              <item.icon className={cn("w-7 h-7", item.color)} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40 mb-2">{item.label}</p>
              <h3 className="text-5xl font-black text-white tracking-tighter">{item.value}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-12 bg-[#0f1115] p-10 rounded-[3rem] border border-white/5 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-96 h-96 bg-blue-600/5 blur-[120px] rounded-full -mr-48 -mt-48"></div>
          
          <div className="flex flex-col md:flex-row items-center justify-between gap-12 relative z-10">
            <div className="flex-1">
              <h3 className="text-2xl font-black text-white uppercase italic tracking-tighter mb-4">
                Avanço de <span className="text-blue-500">Performance</span>
              </h3>
              <p className="text-white/40 text-sm font-medium max-w-md leading-relaxed mb-8">
                Comparativo de conclusão de ações em relação ao mês anterior. O gráfico reflete o crescimento da eficiência operacional da equipe.
              </p>
              
              <div className="grid grid-cols-2 gap-8">
                <div className="p-6 bg-white/5 rounded-3xl border border-white/5">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Mês Passado</p>
                  <p className="text-3xl font-black text-white">{lastMonth}</p>
                </div>
                <div className="p-6 bg-blue-600/10 rounded-3xl border border-blue-500/20">
                  <p className="text-[10px] font-black text-blue-500/60 uppercase tracking-widest mb-1">Este Mês</p>
                  <p className="text-3xl font-black text-white">{currentMonth}</p>
                </div>
              </div>
            </div>

            <div className="w-full md:w-[400px] h-[300px] flex flex-col items-center justify-center relative">
              <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
                <span className={cn(
                  "text-6xl font-black tracking-tighter",
                  improvement >= 0 ? "text-emerald-500" : "text-error"
                )}>
                  {improvement > 0 ? '+' : ''}{improvement.toFixed(0)}%
                </span>
                <span className="text-[10px] font-black text-white/20 uppercase tracking-[0.3em] mt-2">Evolução Mensal</span>
              </div>
              
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={[{ value: 100 }]}
                    innerRadius={80}
                    outerRadius={100}
                    fill="#1e293b"
                    dataKey="value"
                    stroke="none"
                    isAnimationActive={false}
                  />
                  <Pie
                    data={[
                      { value: Math.abs(improvement) > 100 ? 100 : Math.abs(improvement) },
                      { value: 100 - (Math.abs(improvement) > 100 ? 100 : Math.abs(improvement)) }
                    ]}
                    innerRadius={80}
                    outerRadius={100}
                    startAngle={90}
                    endAngle={-270}
                    dataKey="value"
                    stroke="none"
                  >
                    <Cell fill={improvement >= 0 ? '#10b981' : '#ef4444'} />
                    <Cell fill="transparent" />
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </MainLayout>
  )
}
