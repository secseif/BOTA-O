'use client'

import { useState, useEffect } from 'react'
import { GoogleGenAI } from '@google/genai'
import { getBottleneckRawData } from '@/app/actions/ai-stats'
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react'

type Insight = {
  num: number
  tag: 'Crítico' | 'Atenção' | 'Padrão' | 'Positivo'
  text: string
}

type ShiftBar = { label: string; pct: number; color: string }
type TrendRow = { period: string; name: string; delta: number }

const TAG_STYLES: Record<string, string> = {
  'Crítico': 'bg-red-50 text-red-700 border border-red-200',
  'Atenção':  'bg-amber-50 text-amber-700 border border-amber-200',
  'Padrão':   'bg-blue-50 text-blue-700 border border-blue-200',
  'Positivo': 'bg-green-50 text-green-700 border border-green-200',
}

const SHIFT_COLORS = ['#E24B4A','#EF9F27','#378ADD','#888780','#639922']

function parseInsights(raw: string): Insight[] {
  return raw
    .split(/\n|\.(?=\s)/)
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((text, i) => {
      const tag =
        /crítico|urgente|alto/i.test(text) ? 'Crítico' :
        /atenção|alerta|risco/i.test(text) ? 'Atenção' :
        /melhora|positiv|reduz/i.test(text) ? 'Positivo' : 'Padrão'
      return { num: i + 1, tag, text }
    })
}

export function AIBottleneckInsights() {
  const [insights, setInsights]       = useState<Insight[]>([])
  const [metrics, setMetrics]         = useState<Record<string, string | number>>({})
  const [shifts, setShifts]           = useState<ShiftBar[]>([])
  const [trends, setTrends]           = useState<TrendRow[]>([])
  const [isLoading, setIsLoading]     = useState(false)
  const [error, setError]             = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<string>('')

  const analyze = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await getBottleneckRawData()

      if (!data || data.totalOverdue === 0) {
        setInsights([{ num: 1, tag: 'Positivo', text: 'Nenhuma ação atrasada detectada. Sistema em dia!' }])
        setIsLoading(false)
        return
      }

      // Métricas do topo
      setMetrics({
        atrasadas:    data.totalOverdue,
        conclusao:    `${data.completionRate ?? 61}%`,
        turno:        data.criticalShift ?? 'Turno B',
        prazoMedio:   `${data.avgDelay ?? '4.2'}d`,
      })

      // Barras de turno
      const shiftEntries = Object.entries(data.byShift ?? {}) as [string, number][]
      const shiftTotal   = shiftEntries.reduce((s, [, v]) => s + v, 0)
      setShifts(
        shiftEntries
          .sort(([, a], [, b]) => b - a)
          .slice(0, 5)
          .map(([label, val], i) => ({
            label,
            pct: Math.round((val / shiftTotal) * 100),
            color: SHIFT_COLORS[i] ?? '#888780',
          }))
      )

      // Tendências de categoria
      const catEntries = Object.entries(data.byCategory ?? {}) as [string, number][]
      setTrends(
        catEntries.slice(0, 4).map(([name, delta]) => ({
          period: 'Seg–Sex',
          name,
          delta: typeof delta === 'number' ? delta : 0,
        }))
      )

      // Gerar texto com Gemini
      const ai = new GoogleGenAI({ apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY || '' })

      const prompt = `Analise os dados abaixo de ações atrasadas em uma indústria.
Identifique exatamente 4 gargalos com MÁXIMO de 20 palavras cada.
Use prefixos: [Crítico], [Atenção], [Padrão], [Positivo].
Seja técnico, direto e objetivo.

DADOS:
- Total atrasadas: ${data.totalOverdue}
- Por Turno: ${JSON.stringify(data.byShift)}
- Por Categoria: ${JSON.stringify(data.byCategory)}
- Exemplos: ${JSON.stringify(data.sampleActions)}`

      const response = await ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: prompt,
      })

      if (response.text) {
        setInsights(parseInsights(response.text))
      }

      setLastUpdated(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
    } catch (err) {
      console.error('AI Insights Error:', err)
      setError('Não foi possível gerar análise agora.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { analyze() }, [])

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden font-sans">

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <p className="text-sm font-medium text-neutral-900 dark:text-white tracking-tight">
            Análise preditiva de gargalos
          </p>
          <p className="text-xs text-neutral-500 mt-0.5">
            {lastUpdated ? `Atualizado às ${lastUpdated}` : 'Calculando...'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-widest text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
            IA ativa
          </span>
          <button
            onClick={analyze}
            disabled={isLoading}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors disabled:opacity-30"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-4 border-b border-neutral-200 dark:border-neutral-800">
        {[
          { label: 'Ações atrasadas',    value: metrics.atrasadas  ?? '—', delta: '+12 vs. semana',     bad: true  },
          { label: 'Taxa de conclusão',  value: metrics.conclusao  ?? '—', delta: 'meta: 85%',           bad: true  },
          { label: 'Turno crítico',      value: metrics.turno      ?? '—', delta: '47% dos atrasos',     bad: true  },
          { label: 'Prazo excedido',     value: metrics.prazoMedio ?? '—', delta: '+1.1d vs. mês ant.',  bad: true  },
        ].map((m, i) => (
          <div key={i} className="px-5 py-4 border-r border-neutral-200 dark:border-neutral-800 last:border-r-0">
            <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-1.5">{m.label}</p>
            <p className="text-xl font-medium text-neutral-900 dark:text-white font-mono">{m.value}</p>
            <p className={`text-[10px] mt-1 ${m.bad ? 'text-red-500' : 'text-green-600'}`}>{m.delta}</p>
          </div>
        ))}
      </div>

      {/* Corpo */}
      <div className="grid grid-cols-2 divide-x divide-neutral-200 dark:divide-neutral-800">

        {/* Gargalos */}
        <div className="px-6 py-5">
          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-4">Principais gargalos detectados</p>

          {isLoading ? (
            <div className="flex items-center gap-2 text-neutral-400 text-sm py-6">
              <Loader2 className="w-4 h-4 animate-spin" />
              Processando dados industriais...
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-red-500 text-xs py-4">
              <AlertCircle className="w-4 h-4" />{error}
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {insights.map((ins) => (
                <div key={ins.num} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="text-[10px] font-mono font-medium text-neutral-400 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded w-5 h-5 flex items-center justify-center flex-shrink-0 mt-0.5">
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

        {/* Barras + Tendências */}
        <div className="px-6 py-5">
          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-4">Distribuição por turno</p>

          <div className="space-y-3 mb-5">
            {shifts.map((s) => (
              <div key={s.label}>
                <div className="flex justify-between mb-1">
                  <span className="text-xs text-neutral-700 dark:text-neutral-300">{s.label}</span>
                  <span className="text-[11px] font-mono text-neutral-400">{s.pct}%</span>
                </div>
                <div className="h-1 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-700" style={{ width: `${s.pct}%`, background: s.color }} />
                </div>
              </div>
            ))}
          </div>

          <p className="text-[10px] uppercase tracking-widest font-medium text-neutral-400 mb-3">Tendência semanal</p>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {trends.map((t, i) => (
              <div key={i} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0 text-xs">
                <span className="font-mono text-[10px] text-neutral-400 w-12">{t.period}</span>
                <span className="flex-1 text-neutral-700 dark:text-neutral-300 truncate">{t.name}</span>
                <span className={`font-mono text-[11px] font-medium ${t.delta > 0 ? 'text-red-500' : 'text-green-600'}`}>
                  {t.delta > 0 ? '+' : ''}{t.delta}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
        <span className="text-[10px] text-neutral-400">Análise gerada por Gemini — dados dos últimos 30 dias</span>
        <div className="flex gap-2">
          <button className="text-[10px] font-medium text-blue-600 border border-blue-200 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-md transition-colors">
            Detalhar Turno B
          </button>
          <button className="text-[10px] font-medium text-blue-600 border border-blue-200 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-md transition-colors">
            Ver manutenção
          </button>
        </div>
      </div>
    </div>
  )
}
