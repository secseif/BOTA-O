'use client'


import { useState, useEffect, useCallback } from 'react'
import { MainLayout } from '@/components/MainLayout'
import { getDashboardStats, getTeamStats, getDashboardActions, getShiftStats } from '@/app/actions/stats'
import { updateActionPlan } from '@/app/actions/plans'
import { getLoggedBadgeUser } from '@/app/actions/auth'
import { cn } from '@/lib/utils'
import { LayoutDashboard, CheckCircle2, TrendingUp, Users, Calendar, AlertCircle, Clock } from 'lucide-react'
import { FormattedDate } from '@/components/FormattedDate'
import { usePusher } from '@/hooks/usePusher'
import { AIBottleneckInsights } from '@/components/AIBottleneckInsights'
import { OperationalReports } from '@/components/OperationalReports'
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
  const [shiftStats, setShiftStats] = useState<any[]>([])
  const [dashboardActions, setDashboardActions] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [currentUser, setCurrentUser] = useState<any>(null)

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setIsLoading(true)
    else setIsRefreshing(true)
    
    try {
      const [dashboardStats, tStats, sStats, actions, user] = await Promise.all([
        getDashboardStats(),
        getTeamStats(),
        getShiftStats(),
        getDashboardActions(),
        getLoggedBadgeUser()
      ])
      setStats(dashboardStats)
      setTeamStats(tStats)
      setShiftStats(sStats)
      setDashboardActions(actions)
      setCurrentUser(user)
    } catch (error) {
      console.error('Error loading dashboard stats:', error)
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Listen for real-time updates via Pusher
  usePusher('main-updates', 'new-action', () => loadData(false))
  usePusher('main-updates', 'action-updated', () => loadData(false))
  usePusher('main-updates', 'action-deleted', () => loadData(false))
  usePusher('main-updates', 'new-routine', () => loadData(false))
  usePusher('main-updates', 'routine-updated', () => loadData(false))

  const currentMonth = stats?.month || 0
  const lastMonth = stats?.lastMonth || 0
  
  const improvement = lastMonth > 0 
    ? ((currentMonth - lastMonth) / lastMonth) * 100 
    : currentMonth > 0 ? 100 : 0

  const progressData = [
    { name: 'Este Mês', value: currentMonth, fill: '#3b82f6' },
    { name: 'Mês Passado', value: lastMonth, fill: '#1e293b' }
  ]

  const isAuthorized = currentUser && ['ADMIN', 'SUPERVISOR', 'COORDENADOR', 'ANALISTA'].includes(currentUser.role?.toUpperCase())

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-3xl font-black tracking-tighter text-on-surface leading-none mb-1 italic uppercase">
            Visão <span className="text-blue-500">Geral</span>
            {isRefreshing && (
              <span className="ml-4 inline-flex items-center gap-2 text-[10px] bg-blue-500/20 text-blue-500 px-2 py-1 rounded-full animate-pulse tracking-widest normal-case italic font-bold">
                <Clock className="w-3 h-3" /> Atualizando...
              </span>
            )}
          </h2>
          <p className="text-on-surface-variant text-[10px] max-w-2xl font-bold opacity-60 uppercase tracking-[0.2em]">Resumo executivo de performance e metas.</p>
        </div>
      </div>

      <div className="mb-12">
        <AIBottleneckInsights />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        {[
          { label: 'Concluídas', value: stats?.counts?.CONCLUIDA || 0, icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
          { label: 'Atrasadas', value: stats?.counts?.ATRASADA || 0, icon: Calendar, color: 'text-error', bg: 'bg-error/10' },
          { label: 'Em Andamento', value: stats?.counts?.EM_ANDAMENTO || 0, icon: TrendingUp, color: 'text-blue-500', bg: 'bg-blue-500/10' },
          { label: 'Total Aberta', value: (stats?.counts?.EM_ANDAMENTO || 0) + (stats?.counts?.ATRASADA || 0), icon: LayoutDashboard, color: 'text-orange-500', bg: 'bg-orange-500/10' }
        ].map((item, i) => (
          <div key={i} className="bg-[#0f1115] p-5 rounded-2xl border border-white/5 flex items-center gap-4 hover:border-blue-500/30 transition-all group shadow-xl">
            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 shrink-0", item.bg)}>
              <item.icon className={cn("w-5 h-5", item.color)} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-white/40">{item.label}</p>
              <h3 className="text-3xl font-black text-white tracking-tighter">{item.value}</h3>
            </div>
          </div>
        ))}
      </div>

      {isAuthorized && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12">
          {/* Desempenho por Turno */}
          <div className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl">
            <h3 className="text-lg font-black text-white uppercase italic tracking-tighter mb-6">
              Desempenho por <span className="text-blue-500">Turno</span>
            </h3>
            <div className="h-[300px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shiftStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
                  <XAxis 
                    dataKey="name" 
                    stroke="#4b5563" 
                    fontSize={10} 
                    fontWeight="bold"
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis 
                    stroke="#4b5563" 
                    fontSize={10} 
                    fontWeight="bold"
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#111827', border: '1px solid #1f2937', borderRadius: '12px' }}
                    itemStyle={{ color: '#3b82f6', fontWeight: 'bold' }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={40}>
                    {shiftStats.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#3b82f6' : '#1d4ed8'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Crescimento de Ações */}
          <div className="bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl overflow-hidden relative group">
            <div className="absolute top-0 right-0 p-8 opacity-10">
              <TrendingUp className="w-32 h-32 text-blue-500" />
            </div>
            <h3 className="text-lg font-black text-white uppercase italic tracking-tighter mb-1">
              Crescimento de <span className="text-blue-500">Ações</span>
            </h3>
            <p className="text-[10px] text-white/40 uppercase font-black tracking-widest mb-6">Comparativo mensal de conclusões</p>
            
            <div className="flex items-center gap-8 mb-8">
              <div>
                <span className="text-[10px] font-black text-white/40 uppercase tracking-widest block mb-1">Este Mês</span>
                <span className="text-3xl font-black text-white tracking-tighter">{currentMonth}</span>
              </div>
              <div className="w-px h-12 bg-white/5" />
              <div>
                <span className="text-[10px] font-black text-white/40 uppercase tracking-widest block mb-1">Evolução</span>
                <span className={cn(
                  "text-xl font-black tracking-tighter flex items-center gap-1",
                  improvement >= 0 ? "text-emerald-500" : "text-error"
                )}>
                  {improvement >= 0 ? '+' : ''}{improvement.toFixed(1)}%
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div className="h-[180px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={progressData}
                    cx="50%"
                    cy="80%"
                    innerRadius={60}
                    outerRadius={100}
                    startAngle={180}
                    endAngle={0}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {progressData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {isAuthorized && (
        <div className="mb-12">
          <OperationalReports />
        </div>
      )}

      <div className="mt-12">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-xl font-black text-white uppercase italic tracking-tighter">
              Ações do <span className="text-blue-500">Dia & Urgentes</span>
            </h3>
            <p className="text-white/40 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Monitoramento em tempo real de prioridades críticas.</p>
          </div>
        </div>

        <div className="bg-[#0f1115] rounded-[2.5rem] border border-white/5 overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/5">
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-white/40">O Que (What)</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-white/40">Responsável</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 text-center">Datas (Criação / Limite)</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 text-center">Prioridade</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-white/40 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-white/20 italic">Carregando ações...</td>
                  </tr>
                ) : dashboardActions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-white/20 italic">Nenhuma ação crítica para hoje.</td>
                  </tr>
                ) : (
                  dashboardActions.map((action) => (
                    <tr key={action.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-6 py-4">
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
                      <td className="px-6 py-4">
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
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-2 text-xs font-mono">
                          <span className="text-white/40"><FormattedDate date={action.createdAt} /></span>
                          <span className="text-white/20">/</span>
                          <span className="text-blue-500 font-bold"><FormattedDate date={action.when} /></span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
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
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-4">
                          <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase text-white/40">
                            <Clock className="w-3 h-3" />
                            {action.status?.replace('_', ' ') || ''}
                          </span>
                          <button 
                            onClick={async (e) => {
                              e.preventDefault();
                              try {
                                await updateActionPlan(action.id, { status: 'CONCLUIDA' });
                                // Refresh data
                                const [actions, dashboardStats] = await Promise.all([
                                  getDashboardActions(),
                                  getDashboardStats()
                                ]);
                                setDashboardActions(actions || []);
                                setStats(dashboardStats);
                              } catch (error) {
                                console.error('Error completing action:', error);
                              }
                              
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
