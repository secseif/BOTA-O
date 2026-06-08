'use client'


import { useState, useEffect, useCallback } from 'react'
import { MainLayout } from '@/components/MainLayout'
import { getDashboardStats, getTeamStats, getDashboardActions } from '@/app/actions/stats'
import { updateActionPlan } from '@/app/actions/plans'
import { cn } from '@/lib/utils'
import { LayoutDashboard, CheckCircle2, TrendingUp, Calendar, Clock, Trophy, FileDown } from 'lucide-react'
import { FormattedDate } from '@/components/FormattedDate'
import { usePusher } from '@/hooks/usePusher'
import { useClientCache } from '@/lib/client-cache'
import Image from 'next/image'
import { toast } from 'sonner'

export default function DashboardPage() {
  const { getCacheValue, setCacheValue } = useClientCache()

  
  const cachedStats = getCacheValue<any>('dashboard_stats')
  const cachedTeamStats = getCacheValue<any[]>('dashboard_team_stats')
  const cachedActions = getCacheValue<any[]>('dashboard_actions')

  const [stats, setStats] = useState<any>(cachedStats)
  const [teamStats, setTeamStats] = useState<any[]>(cachedTeamStats || [])
  const [dashboardActions, setDashboardActions] = useState<any[]>(cachedActions || [])
  const [isLoading, setIsLoading] = useState(!cachedStats)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isGeneratingReport, setIsGeneratingReport] = useState(false)

  const handleGenerateReport = async () => {
    setIsGeneratingReport(true)
    toast.message('Construindo relatório e enviando e-mails...', {
      description: 'Consultando as ações de hoje para analistas e supervisores.'
    })
    
    try {
      const res = await fetch('/api/cron/daily-report')
      const data = await res.json()
      
      if (data.success) {
        toast.success('Relatório enviado com sucesso!', {
          description: data.emailStatus || 'Disparo concluído.'
        })
        
        // Inicia download direto do PDF para conferência visual
        window.location.href = '/api/cron/daily-report?download=true'
      } else {
        toast.error('Ocorreu um erro ao emitir o relatório.', {
          description: data.error || 'Verifique os logs.'
        })
      }
    } catch (err: any) {
      console.error(err)
      toast.error('Erro de conexão ao gerar relatório diário.')
    } finally {
      setIsGeneratingReport(false)
    }
  }

  const loadData = useCallback(async (showLoading = true) => {
    const hasCache = getCacheValue('dashboard_stats')
    if (showLoading && !hasCache) setIsLoading(true)
    else setIsRefreshing(true)
    
    try {
      const [dashboardStats, tStats, actions] = await Promise.all([
        getDashboardStats(),
        getTeamStats(),
        getDashboardActions()
      ])
      setStats(dashboardStats)
      setTeamStats(tStats)
      setDashboardActions(actions || [])
      
      setCacheValue('dashboard_stats', dashboardStats)
      setCacheValue('dashboard_team_stats', tStats)
      setCacheValue('dashboard_actions', actions || [])
    } catch (error) {
      console.error('Error loading dashboard stats:', error)
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [getCacheValue, setCacheValue])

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

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="text-3xl font-black tracking-tighter text-on-surface leading-none mb-1 italic uppercase">
            Visão <span className="text-primary">Geral</span>
            {isRefreshing && (
              <span className="ml-4 inline-flex items-center gap-2 text-[10px] bg-primary/20 text-primary px-2 py-1 rounded-full animate-pulse tracking-widest normal-case italic font-bold">
                <Clock className="w-3 h-3" /> Atualizando...
              </span>
            )}
          </h2>
          <p className="text-on-surface-variant text-[10px] max-w-2xl font-bold opacity-60 uppercase tracking-[0.2em]">Resumo executivo de performance e metas.</p>
        </div>

        <button
          onClick={handleGenerateReport}
          disabled={isGeneratingReport}
          className="flex items-center gap-2 px-4 py-2 bg-slate-900 border border-white/10 hover:border-primary/40 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shrink-0 hover:bg-slate-800 disabled:opacity-50"
        >
          <FileDown className="w-4 h-4 text-primary" />
          {isGeneratingReport ? 'Processando...' : 'Disparar Relatório (16h30)'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        {[
          { label: 'Concluídas', value: stats?.counts?.CONCLUIDA || 0, icon: CheckCircle2, color: 'text-tertiary', bg: 'bg-tertiary/10' },
          { label: 'Atrasadas', value: stats?.counts?.ATRASADA || 0, icon: Calendar, color: 'text-error', bg: 'bg-error/10' },
          { label: 'Em Andamento', value: stats?.counts?.EM_ANDAMENTO || 0, icon: TrendingUp, color: 'text-primary', bg: 'bg-primary/10' },
          { label: 'Total Aberta', value: (stats?.counts?.EM_ANDAMENTO || 0) + (stats?.counts?.ATRASADA || 0), icon: LayoutDashboard, color: 'text-orange-500', bg: 'bg-orange-500/10' }
        ].map((item, i) => (
          <div key={i} className="bg-surface-container p-5 rounded-2xl border border-outline/10 flex items-center gap-4 hover:border-primary/30 transition-all group shadow-xl">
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

      <div className="mt-12">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-xl font-black text-white uppercase italic tracking-tighter">
              Ações do <span className="text-primary">Dia & Urgentes</span>
            </h3>
            <p className="text-white/40 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Monitoramento em tempo real de prioridades críticas.</p>
          </div>
        </div>

        <div className="bg-surface-container rounded-3xl border border-outline/10 overflow-hidden shadow-2xl">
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
                              <span className="bg-primary text-[8px] font-black text-white px-1.5 py-0.5 rounded uppercase tracking-widest">Novo</span>
                            )}
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[10px] text-white/30 uppercase tracking-wider">{action.category}</span>
                            {action.risk && (
                              <span className="text-[9px] text-white/20 font-medium uppercase tracking-widest">
                                Risco: {action.risk}
                              </span>
                            )}
                            {action.event && (
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <Trophy className="w-2.5 h-2.5 text-primary/70" />
                                <span className="text-[9px] text-primary font-bold uppercase tracking-widest bg-primary/10 px-1.5 py-0.5 rounded">
                                  Evento: {action.event.title}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center text-[10px] font-bold text-primary border border-white/10 overflow-hidden">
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
                          <span className="text-primary font-bold"><FormattedDate date={action.when} /></span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={cn(
                          "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter",
                          action.prioritySLA === 'URGENTE_24H' ? "bg-error/20 text-error" : 
                          action.prioritySLA === 'IMPORTANTE_7D' ? "bg-orange-500/20 text-orange-500" :
                          "bg-primary/20 text-primary"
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
                            className="w-8 h-8 rounded-lg bg-tertiary/10 text-tertiary flex items-center justify-center hover:bg-tertiary hover:text-white transition-all group/btn"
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
