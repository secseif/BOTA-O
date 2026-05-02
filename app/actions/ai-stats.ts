'use server'

import { prisma } from '@/lib/prisma'
import { auth }   from '@/lib/auth'
import { getLoggedBadgeUser } from './auth'

// ─── Types ────────────────────────────────────────────────────────────────────

interface OrgFilter {
  OR?: { organizationId: string | null }[]
}

interface SampleAction {
  what:        string | null
  category:    string | null
  priority:    string | null
  responsible: string | null
  daysLate:    number | null
}

interface AtRiskSample {
  what:     string | null
  category: string | null
}

export interface BottleneckData {
  // Métricas principais
  totalOverdue:    number
  completionRate:  number
  criticalShift:   string | null
  avgDelay:        string
  atRiskCount:     number
  overloadedUsers: number

  // Agrupamentos
  byShift:       Record<string, number>
  byCategory:    Record<string, number>
  categoryTrend: Record<string, number>

  // Amostras para a IA
  sampleActions:  SampleAction[]
  atRiskSamples:  AtRiskSample[]
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) {
    return { id: session.user.id, organizationId: session.user.organizationId }
  }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) {
    return { id: badgeUser.id, organizationId: badgeUser.organizationId }
  }

  return null
}

function buildOrgFilter(organizationId: string | null | undefined): OrgFilter {
  if (!organizationId) return {}
  return { OR: [{ organizationId }, { organizationId: null }] }
}

function calcAvgDelay(actions: { when: Date | null }[], now: Date): string {
  const delays = actions
    .filter(a => a.when !== null)
    .map(a => (now.getTime() - a.when!.getTime()) / (1000 * 60 * 60 * 24))

  if (delays.length === 0) return '0.0'
  return (delays.reduce((sum, d) => sum + d, 0) / delays.length).toFixed(1)
}

function calcCategoryTrend(
  overdueActions: { when: Date | null; category: string | null }[],
  now: Date
): Record<string, number> {
  const oneWeekAgo  = new Date(now.getTime() - 7  * 24 * 60 * 60 * 1000)
  const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)

  const thisWeek: Record<string, number> = {}
  const lastWeek: Record<string, number> = {}

  for (const action of overdueActions) {
    if (!action.when) continue
    const cat  = action.category ?? 'Geral'
    const date = new Date(action.when)

    if (date >= oneWeekAgo) {
      thisWeek[cat] = (thisWeek[cat] ?? 0) + 1
    } else if (date >= twoWeeksAgo) {
      lastWeek[cat] = (lastWeek[cat] ?? 0) + 1
    }
  }

  const categories = new Set([...Object.keys(thisWeek), ...Object.keys(lastWeek)])
  const trend: Record<string, number> = {}

  for (const cat of categories) {
    const curr = thisWeek[cat] ?? 0
    const prev = lastWeek[cat] ?? 0
    trend[cat] = prev === 0
      ? (curr > 0 ? 100 : 0)
      : Math.round(((curr - prev) / prev) * 100)
  }

  return trend
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function getBottleneckRawData(): Promise<BottleneckData | null> {
  const userSession = await getCurrentUser()
  if (!userSession) return null

  try {
    const user = await prisma.user.findUnique({
      where:  { id: userSession.id },
      select: { organizationId: true },
    })

    const orgFilter = buildOrgFilter(user?.organizationId)

    const now            = new Date()
    const in48h          = new Date(now.getTime() + 48 * 60 * 60 * 1000)
    const oneMonthAgo    = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

    // ── Queries paralelas ───────────────────────────────────────────────────
    const [allActions, overdueActions, atRiskActions] = await Promise.all([

      prisma.actionPlan.findMany({
        where:  { ...orgFilter },
        select: { status: true, whoId: true },
      }),

      prisma.actionPlan.findMany({
        where: {
          ...orgFilter,
          status: { not: 'CONCLUIDA' },
          when:   { lt: now },
        },
        select: {
          what:     true,
          category: true,
          priority: true,
          when:     true,
          who: { select: { name: true, shift: true } },
        },
      }),

      prisma.actionPlan.findMany({
        where: {
          ...orgFilter,
          status: { not: 'CONCLUIDA' },
          when:   { gte: now, lte: in48h },
        },
        select: { what: true, category: true },
      }),

    ])

    // ── Taxa de conclusão ───────────────────────────────────────────────────
    const total          = allActions.length
    const concluded      = allActions.filter(a => a.status === 'CONCLUIDA').length
    const completionRate = total > 0 ? Math.round((concluded / total) * 100) : 0

    // ── Workload por usuário ────────────────────────────────────────────────
    const userWorkload: Record<string, number> = {}
    for (const action of allActions) {
      if (action.status !== 'CONCLUIDA' && action.whoId) {
        userWorkload[action.whoId] = (userWorkload[action.whoId] ?? 0) + 1
      }
    }
    const overloadedUsers = Object.keys(userWorkload).length

    // ── Atrasos por turno ───────────────────────────────────────────────────
    const byShift: Record<string, number> = {}
    for (const action of overdueActions) {
      const shift = action.who?.shift ?? 'Não Informado'
      byShift[shift] = (byShift[shift] ?? 0) + 1
    }

    const criticalShift =
      Object.entries(byShift).sort(([, a], [, b]) => b - a)[0]?.[0] ?? null

    // ── Atrasos por categoria ───────────────────────────────────────────────
    const byCategory: Record<string, number> = {}
    for (const action of overdueActions) {
      const cat = action.category ?? 'Geral'
      byCategory[cat] = (byCategory[cat] ?? 0) + 1
    }

    // ── Métricas derivadas ──────────────────────────────────────────────────
    const avgDelay      = calcAvgDelay(overdueActions, now)
    const categoryTrend = calcCategoryTrend(overdueActions, now)

    // ── Amostras para o prompt da IA ───────────────────────────────────────
    const sampleActions: SampleAction[] = overdueActions.slice(0, 5).map(a => ({
      what:        a.what,
      category:    a.category,
      priority:    a.priority,
      responsible: a.who?.name ?? null,
      daysLate:    a.when
        ? Math.round((now.getTime() - new Date(a.when).getTime()) / (1000 * 60 * 60 * 24))
        : null,
    }))

    const atRiskSamples: AtRiskSample[] = atRiskActions.slice(0, 3).map(a => ({
      what:     a.what,
      category: a.category,
    }))

    return {
      totalOverdue:    overdueActions.length,
      completionRate,
      criticalShift,
      avgDelay,
      atRiskCount:     atRiskActions.length,
      overloadedUsers,

      byShift,
      byCategory,
      categoryTrend,

      sampleActions,
      atRiskSamples,
    }

  } catch (error) {
    console.error('[getBottleneckRawData] Error:', error)
    return null
  }
}
