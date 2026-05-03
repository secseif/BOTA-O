// app/actions/ai-insights.ts
'use server'

import { GoogleGenAI } from '@google/genai'
import { getBottleneckRawData, type BottleneckData } from '@/app/actions/ai-stats'

const COMPLETION_TARGET = 85

function buildPrompt(data: BottleneckData): string {
  return `Como analista industrial sênior, faça uma análise PREDITIVA e PRESCRITIVA com base nos dados reais abaixo.
Identifique exatamente 4 gargalos/riscos, com no máximo 18 palavras cada.
Inclua uma AÇÃO CORRETIVA objetiva em cada ponto.
Use os prefixos [Crítico], [Atenção], [Padrão] ou [Positivo] no início de cada linha.
Responda APENAS com as 4 linhas, sem introdução ou conclusão.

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

export interface InsightResult {
  num:  number
  tag:  'Crítico' | 'Atenção' | 'Padrão' | 'Positivo'
  text: string
}

export interface AnalysisResult {
  insights:     InsightResult[]
  criticalShift: string | null
  metrics: {
    totalOverdue:    number
    completionRate:  number
    atRiskCount:     number
    avgDelay:        string
    overloadedUsers: number
    gapVsTarget:     number
  }
  shifts: Array<{ label: string; pct: number; color: string }>
  trends: Array<{ name: string; delta: number }>
}

type TagType = InsightResult['tag']

const SHIFT_COLORS = ['#E24B4A', '#EF9F27', '#378ADD', '#888780', '#639922'] as const

const TAG_KEYWORDS: Record<string, TagType> = {
  crítico: 'Crítico', urgente: 'Crítico', alto: 'Crítico',
  atenção: 'Atenção', alerta:  'Atenção', risco: 'Atenção',
  melhora: 'Positivo', positiv: 'Positivo', reduz: 'Positivo',
}

function parseInsights(raw: string): InsightResult[] {
  // Extrai tag do prefixo [Tag] se presente, senão infere pelo texto
  return raw
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((line, i) => {
      const prefixMatch = line.match(/^\[(.+?)\]/)
      const text        = line.replace(/^\[.+?\]\s*[-–]?\s*/, '').trim()

      let tag: TagType = 'Padrão'

      if (prefixMatch) {
        const prefix = prefixMatch[1].toLowerCase()
        if (prefix.includes('crít') || prefix.includes('crit')) tag = 'Crítico'
        else if (prefix.includes('aten'))                        tag = 'Atenção'
        else if (prefix.includes('posit'))                       tag = 'Positivo'
      } else {
        const lower  = text.toLowerCase()
        const found  = Object.keys(TAG_KEYWORDS).find(k => lower.includes(k))
        if (found) tag = TAG_KEYWORDS[found]
      }

      return { num: i + 1, tag, text }
    })
}

export async function getAIAnalysis(): Promise<AnalysisResult | null> {
  try {
    const data = await getBottleneckRawData()
    if (!data) return null

    // Shifts
    const shiftEntries = Object.entries(data.byShift)
    const shiftTotal   = shiftEntries.reduce((s, [, v]) => s + v, 0)
    const shifts = shiftEntries
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([label, val], i) => ({
        label,
        pct:   shiftTotal > 0 ? Math.round((val / shiftTotal) * 100) : 0,
        color: SHIFT_COLORS[i] ?? '#888780',
      }))

    // Trends
    const trends = Object.entries(data.categoryTrend)
      .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
      .slice(0, 4)
      .map(([name, delta]) => ({ name, delta }))

    // Metrics
    const metrics = {
      totalOverdue:    data.totalOverdue,
      completionRate:  data.completionRate,
      atRiskCount:     data.atRiskCount,
      avgDelay:        data.avgDelay,
      overloadedUsers: data.overloadedUsers,
      gapVsTarget:     data.completionRate - COMPLETION_TARGET,
    }

    // Se não há atrasos, retornar sem chamar a IA
    if (data.totalOverdue === 0) {
      return {
        insights: [{ num: 1, tag: 'Positivo', text: 'Nenhuma ação atrasada detectada. Operação em dia!' }],
        criticalShift: null,
        metrics,
        shifts,
        trends,
      }
    }

    // Chamar Gemini no servidor — chave nunca exposta ao client
    const apiKey = process.env.GEMINI_API_KEY  // sem NEXT_PUBLIC_
    if (!apiKey) {
      console.error('[getAIAnalysis] GEMINI_API_KEY não configurada')
      return { insights: [], criticalShift: data.criticalShift, metrics, shifts, trends }
    }

    const ai       = new GoogleGenAI({ apiKey })
    const response = await ai.models.generateContent({
      model:    'gemini-2.0-flash',
      contents: buildPrompt(data),
    })

    const insights = response.text ? parseInsights(response.text) : []

    return {
      insights,
      criticalShift: data.criticalShift,
      metrics,
      shifts,
      trends,
    }

  } catch (err: unknown) {
    // Tratar 429 com retry-after extraído do erro
    if (err instanceof Error && err.message.includes('429')) {
      const retryMatch = err.message.match(/retry.*?(\d+)s/i)
      const retryIn    = retryMatch ? parseInt(retryMatch[1]) : 60
      console.warn(`[getAIAnalysis] Rate limit atingido. Retry em ${retryIn}s`)
      throw new Error(`RATE_LIMITED:${retryIn}`)
    }
    console.error('[getAIAnalysis]', err)
    throw err
  }
}
