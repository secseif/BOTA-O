// components/AIBottleneckInsights.tsx
'use client'

import { useState, useEffect, useCallback } from 'react'
import { Loader2, AlertCircle, RefreshCw, TrendingUp, TrendingDown, Clock } from 'lucide-react'
import { getAIAnalysis, type AnalysisResult, type InsightResult } from '@/app/actions/ai-insights'

// ─── Constants ────────────────────────────────────────────────────────────────

type TagType = InsightResult['tag']

const TAG_STYLES: Record<TagType, string> = {
  'Crítico':  'bg-red-50   text-red-700   border border-red-200   dark:bg-red-950/60   dark:text-red-300   dark:border-red-900',
  'Atenção':  'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900',
  'Padrão':   'bg-blue-50  text-blue-700  border border-blue-200  dark:bg-blue-950/60  dark:text-blue-300  dark:border-blue-900',
  'Positivo': 'bg-green-50 text-green-700 border border-green-200 dark:bg-green-950/60 dark:text-green-300 dark:border-green-900',
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function MetricSkeleton() {
  return (
    <div className="grid grid-cols-4 border-b border-neutral-200 dark:border-neutral-800 animate-pulse">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="px-5 py-4 border-r border-neutral-200 dark:border-neutral-800 last:border-r-0 space-y-2">
          <div className="h-2 w-24 bg-neutral-200 dark:bg-neutral-700 rounded" />
          <div className="h-6 w-16 bg-neutral-200 dark:bg-neutral-700 rounded" />
          <div className="h-2 w-20 bg-neutral-100 dark:bg-neutral-800 rounded" />
        </div>
      ))}
    </div>
  )
}

function InsightSkeleton() {
  return (
    <div className="space-y-3 animate-pulse py-1">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 py-2">
          <div className="w-5 h-5 rounded bg-neutral-200 dark:bg-neutral-700 shrink-0" />
          <div className="flex-1 space-y-1.5">
            <div className="h-2.5 bg-neutral-200 dark:bg-neutral-700 rounded w-full" />
            <div className="h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded w-3/4" />
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function AIBottleneckInsights() {
  const [result,      setResult]      = useState<AnalysisResult | null>(null)
  const [isLoading,   setIsLoading]   = useState(true)
  const [error,       setError]       = useState<string | null>(null)
  const [retryIn,     setRetryIn]     = useState<number>(0)
  const [lastUpdated, setLastUpdated] = useState<string>('')

  // Countdown para retry automático após 429
  useEffect(() => {
    if (retryIn <= 0) return
    const timer = setTimeout(() => setRetryIn(s => s - 1), 1_000)
    return () => clearTimeout(timer)
  }, [retryIn])

  useEffect(() => {
    if (retryIn === 1) analyze()   // dispara quando chega a 1 (vai virar 0)
  }, [retryIn])

  const analyze = useCallback(async () => {
    if (retryIn > 0) return
    setIsLoading(true)
    setError(null)

    try {
      const data = await getAIAnalysis()
      setResult(data)
      setLastUpdated(
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      )
    } catch (err: unknown) {
      if (err instanceof Error && err.message.startsWith('RATE_LIMITED:')) {
        const secs = parseInt(err.message.split(':')[1]) || 60
        setRetryIn(secs)
        setError(`Limite de requisições atingido. Tentando novamente em ${secs}s.`)
      } else {
        setError('Não foi possível gerar a análise. Tente novamente.')
      }
    } finally {
      setIsLoading(false)
    }
  }, [retryIn])

  useEffect(() => { analyze() }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  const m = result?.metrics

  const metricCards = m
    ? [
        {
          label: 'Ações atrasadas',
          value: m.totalOverdue,
          delta: 'Total não concluídas',
          bad:   m.totalOverdue > 0,
        },
        {
          label: 'Taxa de conclusão',
          value: `${m.completionRate}%`,
          delta: m.gapVsTarget >= 0
            ? `+${m.gapVsTarget}pp vs. meta`
            : `${m.gapVsTarget}pp vs. meta`,
          bad:   m.gapVsTarget < 0,
        },
        {
          label: 'Risco (próx. 48h)',
          value: m.atRiskCount,
          delta: m.atRiskCount > 0 ? 'Vencem em breve' : 'Nenhuma crítica',
          bad:   m.atRiskCount > 0,
        },
        {
          label: 'Prazo médio excedido',
          value: `${m.avgDelay}d`,
          delta: `${m.overloadedUsers} usuário(s) sobrecarregado(s)`,
          bad:   parseFloat(m.avgDelay) > 2,
        },
      ]
    : []

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <p className="text-sm font-medium text-neutral-900 dark:text-white tracking-tight">
            Análise preditiva de gargalos
          </p>
          <p className="text-xs text-neutral-500 mt-0.5">
            {lastUpdated ? `Atualizado às ${lastUpdated}` : 'Aguardando dados…'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-widest text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2.5 py-1 rounded-full select-none">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
            IA ativa
          </span>
          <button
            onClick={analyze}
            disabled={isLoading || retryIn > 0}
            aria-label="Atualizar análise"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors disabled:opacity-30"
          >
            {retryIn > 0
              ? <span className="text-[10px] font-mono text-amber-500 w-6 text-center">{retryIn}s</span>
              : <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            }
          </button>
        </div>
      </div>

      {/* Metrics */}
      {isLoading && !result ? (
        <MetricSkeleton />
      ) : (
        <div className="grid grid-cols-4 border-b border-neutral-200 dark:border-neutral-800">
          {metricCards.map((card, i) => (
            <div key={i} className="px-5 py-4 border-r border-neutral-200 dark:border-neutral-800 last:border-r-0">
              <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-1.5">
                {card.label}
              </p>
              <p className="text-xl font-medium text-neutral-900 dark:text-white font-mono">
                {card.value}
              </p>
              <p className={`text-[10px] mt-1 ${card.bad ? 'text-red-500' : 'text-green-600'}`}>
                {card.delta}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="grid grid-cols-2 divide-x divide-neutral-200 dark:divide-neutral-800">

        {/* Insights */}
        <div className="px-6 py-5">
          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-4">
            Principais gargalos detectados
          </p>

          {isLoading ? (
            <InsightSkeleton />
          ) : error ? (
            <div className="flex items-start gap-2 py-4">
              {retryIn > 0
                ? <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                : <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              }
              <p className={`text-xs leading-relaxed ${retryIn > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-red-500'}`}>
                {retryIn > 0
                  ? `Limite da API atingido. Retentando automaticamente em ${retryIn}s…`
                  : error
                }
              </p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {result?.insights.map((ins) => (
                <div key={ins.num} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="text-[10px] font-mono font-medium text-neutral-400 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded w-5 h-5 flex items-center justify-center shrink-0 mt-0.5">
                    {ins.num}
                  </span>
                  <p className="text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                    <span className={`inline-block text-[9px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded mr-1.5 ${TAG_STYLES[ins.tag]}`}>
                      {ins.tag}
                    </span>
                    {ins.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Charts */}
        <div className="px-6 py-5">
          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-4">
            Distribuição por turno
          </p>

          {isLoading ? (
            <div className="space-y-3 animate-pulse mb-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i}>
                  <div className="flex justify-between mb-1">
                    <div className="h-2.5 w-20 bg-neutral-200 dark:bg-neutral-700 rounded" />
                    <div className="h-2.5 w-8  bg-neutral-200 dark:bg-neutral-700 rounded" />
                  </div>
                  <div className="h-1 bg-neutral-100 dark:bg-neutral-800 rounded-full" />
                </div>
              ))}
            </div>
          ) : result?.shifts.length ? (
            <div className="space-y-3 mb-6">
              {result.shifts.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between mb-1">
                    <span className="text-xs text-neutral-700 dark:text-neutral-300">{s.label}</span>
                    <span className="text-[11px] font-mono text-neutral-400">{s.pct}%</span>
                  </div>
                  <div className="h-1 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${s.pct}%`, background: s.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-neutral-400 mb-6">Sem dados de turno disponíveis.</p>
          )}

          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-3">
            Tendência semanal por categoria
          </p>

          {isLoading ? (
            <div className="space-y-2 animate-pulse">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center gap-2 py-1.5">
                  <div className="w-3 h-3 rounded bg-neutral-200 dark:bg-neutral-700 shrink-0" />
                  <div className="flex-1 h-2.5 bg-neutral-200 dark:bg-neutral-700 rounded" />
                  <div className="w-8 h-2.5 bg-neutral-200 dark:bg-neutral-700 rounded" />
                </div>
              ))}
            </div>
          ) : result?.trends.length ? (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {result.trends.map((t, i) => (
                <div key={i} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                  {t.delta > 0
                    ? <TrendingUp   className="w-3 h-3 text-red-500   shrink-0" />
                    : <TrendingDown className="w-3 h-3 text-green-600 shrink-0" />
                  }
                  <span className="flex-1 text-xs text-neutral-700 dark:text-neutral-300 truncate">
                    {t.name}
                  </span>
                  <span className={`font-mono text-[11px] font-medium ${t.delta > 0 ? 'text-red-500' : 'text-green-600'}`}>
                    {t.delta > 0 ? '+' : ''}{t.delta}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-neutral-400">Dados insuficientes para tendência.</p>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
        <span className="text-[10px] text-neutral-400">
          Análise gerada por Gemini · últimos 30 dias
        </span>
        <div className="flex gap-2">
          {result?.criticalShift && (
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('bottleneck:filter', { detail: { shift: result.criticalShift } }))}
              className="text-[10px] font-medium text-blue-600 border border-blue-200 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-900 px-3 py-1 rounded-md transition-colors"
            >
              Detalhar {result.criticalShift}
            </button>
          )}
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('bottleneck:filter', { detail: { view: 'overdue' } }))}
            className="text-[10px] font-medium text-blue-600 border border-blue-200 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-900 px-3 py-1 rounded-md transition-colors"
          >
            Ver atrasadas
          </button>
        </div>
      </div>

    </div>
  )
}
