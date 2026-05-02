'use client'

import { useState, useEffect, useCallback } from 'react'
import { GoogleGenAI }         from '@google/genai'
import { Loader2, AlertCircle, RefreshCw, TrendingUp, TrendingDown } from 'lucide-react'
import { getBottleneckRawData, type BottleneckData } from '@/app/actions/ai-stats'

// ─── Types ────────────────────────────────────────────────────────────────────

type TagType = 'Crítico' | 'Atenção' | 'Padrão' | 'Positivo'

interface Insight {
  num: number
  tag: TagType
  text: string
}

interface ShiftBar {
  label: string
  pct:   number
  color: string
}

interface TrendRow {
  name:  string
  delta: number
}

interface MetricCard {
  label: string
  value: string | number
  delta: string
  bad:   boolean
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TAG_STYLES: Record<TagType, string> = {
  'Crítico':  'bg-red-50   text-red-700   border border-red-200   dark:bg-red-950   dark:text-red-300   dark:border-red-900',
  'Atenção':  'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900',
  'Padrão':   'bg-blue-50  text-blue-700  border border-blue-200  dark:bg-blue-950  dark:text-blue-300  dark:border-blue-900',
  'Positivo': 'bg-green-50 text-green-700 border border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-900',
}

const SHIFT_COLORS = ['#E24B4A', '#EF9F27', '#378ADD', '#888780', '#639922'] as const

const COMPLETION_TARGET = 85 // %

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseInsights(raw: string): Insight[] {
  const tagMap: Record<string, TagType> = {
    crítico:  'Crítico',
    urgente:  'Crítico',
    alto:     'Crítico',
    atenção:  'Atenção',
    alerta:   'Atenção',
    risco:    'Atenção',
    melhora:  'Positivo',
    positiv:  'Positivo',
    reduz:    'Positivo',
  }

  return raw
    .split(/\n/)
    .map(s => s.replace(/^\[.+?\]\s*/, '').trim())   // remove prefixo [Tag]
    .filter(Boolean)
    .slice(0, 4)
    .map((text, i) => {
      const lower  = text.toLowerCase()
      const tagKey = Object.keys(tagMap).find(k => lower.includes(k))
      const tag: TagType = tagKey ? tagMap[tagKey] : 'Padrão'
      return { num: i + 1, tag, text }
    })
}

function buildMetrics(data: BottleneckData): MetricCard[] {
  const gapVsTarget = data.completionRate - COMPLETION_TARGET
  const gapLabel    = gapVsTarget >= 0
    ? `+${gapVsTarget}pp vs. meta`
    : `${gapVsTarget}pp vs. meta`

  return [
    {
      label: 'Ações atrasadas',
      value: data.totalOverdue,
      delta: 'Total não concluídas',
      bad:   data.totalOverdue > 0,
    },
    {
      label: 'Taxa de conclusão',
      value: `${data.completionRate}%`,
      delta: gapLabel,
      bad:   gapVsTarget < 0,
    },
    {
      label: 'Risco (próx. 48h)',
      value: data.atRiskCount,
      delta: data.atRiskCount > 0 ? 'Vencem em breve' : 'Nenhuma crítica',
      bad:   data.atRiskCount > 0,
    },
    {
      label: 'Prazo médio excedido',
      value: `${data.avgDelay}d`,
      delta: `${data.overloadedUsers} usuário(s) sobrecarregado(s)`,
      bad:   parseFloat(data.avgDelay) > 2,
    },
  ]
}

function buildShifts(byShift: Record<string, number>): ShiftBar[] {
  const entries = Object.entries(byShift)
  const total   = entries.reduce((s, [, v]) => s + v, 0)
  if (total === 0) return []

  return entries
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([label, val], i) => ({
      label,
      pct:   Math.round((val / total) * 100),
      color: SHIFT_COLORS[i] ?? '#888780',
    }))
}

function buildTrends(categoryTrend: Record<string, number>): TrendRow[] {
  return Object.entries(categoryTrend)
    .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
    .slice(0, 4)
    .map(([name, delta]) => ({ name, delta }))
}

function buildPrompt(data: BottleneckData): string {
  return `Como analista industrial sênior, faça uma análise PREDITIVA e PRESCRITIVA com base nos dados reais abaixo.
Identifique exatamente 4 gargalos/riscos, com no máximo 18 palavras cada.
Inclua uma AÇÃO CORRETIVA objetiva em cada ponto.
Use os prefixos [Crítico], [Atenção], [Padrão] ou [Positivo] no início de cada linha.

DADOS DA OPERAÇÃO:
- Ações atrasadas: ${data.totalOverdue}
- Em risco (48h): ${data.atRiskCount}
- Taxa de conclusão: ${data.completionRate}% (meta: ${COMPLETION_TARGET}%)
- Prazo médio de atraso: ${data.avgDelay} dias
- Turno crítico: ${data.criticalShift ?? 'Não identificado'}
- Usuários sobrecarregados: ${data.overloadedUsers}
- Atrasos por turno: ${JSON.stringify(data.byShift)}
- Tendência por categoria: ${JSON.stringify(data.categoryTrend)}
- Exemplos de atrasos: ${JSON.stringify(data.sampleActions)}
- Prestes a atrasar: ${JSON.stringify(data.atRiskSamples)}`
}

// ─── Component ────────────────────────────────────────────────────────────────

export function AIBottleneckInsights() {
  const [insights,     setInsights]     = useState<Insight[]>([])
  const [metricCards,  setMetricCards]  = useState<MetricCard[]>([])
  const [shifts,       setShifts]       = useState<ShiftBar[]>([])
  const [trends,       setTrends]       = useState<TrendRow[]>([])
  const [criticalShift, setCriticalShift] = useState<string | null>(null)
  const [isLoading,    setIsLoading]    = useState(false)
  const [error,        setError]        = useState<string | null>(null)
  const [lastUpdated,  setLastUpdated]  = useState<string>('')

  const analyze = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      const data = await getBottleneckRawData()

      if (!data) {
        setError('Não foi possível carregar os dados operacionais.')
        return
      }

      if (data.totalOverdue === 0) {
        setInsights([{ num: 1, tag: 'Positivo', text: 'Nenhuma ação atrasada detectada. Operação em dia!' }])
        setMetricCards(buildMetrics(data))
        setIsLoading(false)
        return
      }

      // Derived state — all computed from real data
      setMetricCards(buildMetrics(data))
      setShifts(buildShifts(data.byShift))
      setTrends(buildTrends(data.categoryTrend))
      setCriticalShift(data.criticalShift)

      // AI analysis
      const ai = new GoogleGenAI({ apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? '' })

      const response = await ai.models.generateContent({
        model:    'gemini-2.0-flash',
        contents: buildPrompt(data),
      })

      if (response.text) {
        setInsights(parseInsights(response.text))
      }

      setLastUpdated(
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      )
    } catch (err) {
      console.error('[AIBottleneckInsights]', err)
      setError('Não foi possível gerar a análise. Tente novamente.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => { analyze() }, [analyze])

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">

      {/* ── Header ── */}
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
            disabled={isLoading}
            aria-label="Atualizar análise"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors disabled:opacity-30"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── Metric cards ── */}
      <div className="grid grid-cols-4 border-b border-neutral-200 dark:border-neutral-800">
        {metricCards.map((m, i) => (
          <div
            key={i}
            className="px-5 py-4 border-r border-neutral-200 dark:border-neutral-800 last:border-r-0"
          >
            <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-1.5">
              {m.label}
            </p>
            <p className="text-xl font-medium text-neutral-900 dark:text-white font-mono">
              {isLoading ? <span className="opacity-30">—</span> : m.value}
            </p>
            <p className={`text-[10px] mt-1 ${m.bad ? 'text-red-500' : 'text-green-600'}`}>
              {m.delta}
            </p>
          </div>
        ))}
      </div>

      {/* ── Body ── */}
      <div className="grid grid-cols-2 divide-x divide-neutral-200 dark:divide-neutral-800">

        {/* Insights */}
        <div className="px-6 py-5">
          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-4">
            Principais gargalos detectados
          </p>

          {isLoading ? (
            <div className="flex items-center gap-2 text-neutral-400 text-sm py-6">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              Processando dados operacionais…
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-red-500 text-xs py-4">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {insights.map((ins) => (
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

          {shifts.length === 0 && !isLoading ? (
            <p className="text-xs text-neutral-400 py-2">Sem dados de turno disponíveis.</p>
          ) : (
            <div className="space-y-3 mb-6">
              {shifts.map((s) => (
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
          )}

          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-3">
            Tendência semanal por categoria
          </p>

          {trends.length === 0 && !isLoading ? (
            <p className="text-xs text-neutral-400 py-2">Dados insuficientes para calcular tendência.</p>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {trends.map((t, i) => (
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
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="flex items-center justify-between px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
        <span className="text-[10px] text-neutral-400">
          Análise gerada por Gemini · últimos 30 dias
        </span>
        <div className="flex gap-2">
          {criticalShift && (
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('bottleneck:filter', { detail: { shift: criticalShift } }))}
              className="text-[10px] font-medium text-blue-600 border border-blue-200 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-900 px-3 py-1 rounded-md transition-colors"
            >
              Detalhar {criticalShift}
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
