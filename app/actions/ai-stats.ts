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
      : {};

    const now = new Date()

    // Buscar ações atrasadas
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

    // Agrupar por Turno
    const shiftStats: Record<string, number> = {}
    overdueActions.forEach(a => {
      const shift = a.who?.shift || 'Não Informado'
      shiftStats[shift] = (shiftStats[shift] || 0) + 1
    })

    // Agrupar por Categoria
    const categoryStats: Record<string, number> = {}
    overdueActions.forEach(a => {
      const cat = a.category || 'Geral'
      categoryStats[cat] = (categoryStats[cat] || 0) + 1
    })

    return {
      totalOverdue: overdueActions.length,
      byShift: shiftStats,
      byCategory: categoryStats,
      sampleActions: overdueActions.slice(0, 5).map(a => ({
        what: a.what,
        category: a.category,
        priority: a.priority
      }))
    }
  } catch (error) {
    console.error('Error fetching bottleneck raw data:', error)
    return null
  }
}
