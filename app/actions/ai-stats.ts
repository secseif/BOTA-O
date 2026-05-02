'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { getLoggedBadgeUser } from './auth'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

export async function getBottleneckRawData() {
  const userSession = await getCurrentUser()
  if (!userSession) return null

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {}

    const now = new Date()

    // Todas as ações da organização (para taxa de conclusão)
    const allActions = await prisma.actionPlan.findMany({
      where: { ...orgFilter },
      select: { status: true }
    })

    // Ações atrasadas com dados do responsável
    const overdueActions = await prisma.actionPlan.findMany({
      where: {
        ...orgFilter,
        status: { not: 'CONCLUIDA' },
        when: { lt: now }
      },
      include: {
        who: {
          select: { shift: true }
        }
      }
    })

    // Ações concluídas no último mês (para tendência de categoria)
    const oneMonthAgo = new Date()
    oneMonthAgo.setDate(oneMonthAgo.getDate() - 30)

    const recentConcluded = await prisma.actionPlan.findMany({
      where: {
        ...orgFilter,
        status: 'CONCLUIDA',
        updatedAt: { gte: oneMonthAgo }
      },
      select: { category: true, updatedAt: true }
    })

    // ── Taxa de conclusão global ──────────────────────────────────────────────
    const total = allActions.length
    const concluded = allActions.filter(a => a.status === 'CONCLUIDA').length
    const completionRate = total > 0 ? Math.round((concluded / total) * 100) : 0

    // ── Agrupar atrasadas por Turno ───────────────────────────────────────────
    const shiftStats: Record<string, number> = {}
    overdueActions.forEach(a => {
      const shift = a.who?.shift || 'Não Informado'
      shiftStats[shift] = (shiftStats[shift] || 0) + 1
    })

    // Turno com mais atrasos
    const criticalShift = Object.entries(shiftStats).sort(([, a], [, b]) => b - a)[0]?.[0] ?? null

    // ── Agrupar atrasadas por Categoria ───────────────────────────────────────
    const categoryStats: Record<string, number> = {}
    overdueActions.forEach(a => {
      const cat = a.category || 'Geral'
      categoryStats[cat] = (categoryStats[cat] || 0) + 1
    })

    // ── Prazo médio excedido (em dias) ───────────────────────────────────────
    const delaysInDays = overdueActions
      .filter(a => a.when)
      .map(a => (now.getTime() - new Date(a.when!).getTime()) / (1000 * 60 * 60 * 24))

    const avgDelay = delaysInDays.length > 0
      ? (delaysInDays.reduce((s, d) => s + d, 0) / delaysInDays.length).toFixed(1)
      : '0.0'

    // ── Tendência semanal por categoria (delta % vs semana anterior) ──────────
    const oneWeekAgo   = new Date(now.getTime() - 7  * 24 * 60 * 60 * 1000)
    const twoWeeksAgo  = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)

    const thisWeekByCategory: Record<string, number> = {}
    const lastWeekByCategory: Record<string, number> = {}

    overdueActions.forEach(a => {
      if (!a.when) return
      const whenDate = new Date(a.when)
      const cat = a.category || 'Geral'

      if (whenDate >= oneWeekAgo) {
        thisWeekByCategory[cat] = (thisWeekByCategory[cat] || 0) + 1
      } else if (whenDate >= twoWeeksAgo) {
        lastWeekByCategory[cat] = (lastWeekByCategory[cat] || 0) + 1
      }
    })

    // Delta percentual por categoria
    const allCategories = new Set([
      ...Object.keys(thisWeekByCategory),
      ...Object.keys(lastWeekByCategory)
    ])

    const categoryTrend: Record<string, number> = {}
    allCategories.forEach(cat => {
      const curr = thisWeekByCategory[cat] || 0
      const prev = lastWeekByCategory[cat] || 0
      if (prev === 0) {
        categoryTrend[cat] = curr > 0 ? 100 : 0
      } else {
        categoryTrend[cat] = Math.round(((curr - prev) / prev) * 100)
      }
    })

    return {
      // ── Métricas principais ─────────────────────────────────────────────────
      totalOverdue:   overdueActions.length,
      completionRate,
      criticalShift,
      avgDelay,

      // ── Agrupamentos ────────────────────────────────────────────────────────
      byShift:        shiftStats,
      byCategory:     categoryStats,
      categoryTrend,  // usado nas barras de tendência semanal

      // ── Exemplos para o prompt da IA ────────────────────────────────────────
      sampleActions: overdueActions.slice(0, 5).map(a => ({
        what:     a.what,
        category: a.category,
        priority: a.priority,
        daysLate: a.when
          ? Math.round((now.getTime() - new Date(a.when).getTime()) / (1000 * 60 * 60 * 24))
          : null
      }))
    }
  } catch (error) {
    console.error('Error fetching bottleneck raw data:', error)
    return null
  }
}
