'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, subMonths } from 'date-fns'
import { getLoggedBadgeUser } from './auth'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

export async function getDashboardStats() {
  const userSession = await getCurrentUser()
  if (!userSession) return null

  try {
    const now = new Date()
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {};

    const baseWhere = {
      ...orgFilter,
      status: 'CONCLUIDA' as const,
    }

    const [today, week, month, lastMonth, year, statusCounts] = await Promise.all([
      prisma.actionPlan.count({
        where: {
          ...baseWhere,
          completedAt: {
            gte: startOfDay(now),
            lte: endOfDay(now)
          }
        }
      }),
      prisma.actionPlan.count({
        where: {
          ...baseWhere,
          completedAt: {
            gte: startOfWeek(now),
            lte: endOfWeek(now)
          }
        }
      }),
      prisma.actionPlan.count({
        where: {
          ...baseWhere,
          completedAt: {
            gte: startOfMonth(now),
            lte: endOfMonth(now)
          }
        }
      }),
      prisma.actionPlan.count({
        where: {
          ...baseWhere,
          completedAt: {
            gte: startOfMonth(subMonths(now, 1)),
            lte: endOfMonth(subMonths(now, 1))
          }
        }
      }),
      prisma.actionPlan.count({
        where: {
          ...baseWhere,
          completedAt: {
            gte: startOfYear(now),
            lte: endOfYear(now)
          }
        }
      }),
      prisma.actionPlan.groupBy({
        by: ['status'],
        where: orgFilter,
        _count: {
          _all: true
        }
      })
    ])

    const counts = {
      EM_ANDAMENTO: 0,
      CONCLUIDA: 0,
      ATRASADA: 0,
      CANCELADA: 0,
    }

    statusCounts.forEach(s => {
      if (s.status in counts) {
        (counts as any)[s.status] = s._count._all || 0
      }
    })

    // Also calculate "Atrasada" based on date if status is not CONCLUIDA
    const overdueCount = await prisma.actionPlan.count({
      where: {
        ...orgFilter,
        status: { not: 'CONCLUIDA' },
        when: { lt: now }
      }
    })

    return { 
      today, 
      week, 
      month, 
      lastMonth,
      year,
      counts: {
        ...counts,
        ATRASADA: counts.ATRASADA + overdueCount
      }
    }
  } catch (error) {
    console.error('Error fetching dashboard stats:', error)
    return { today: 0, week: 0, month: 0, year: 0, counts: {} }
  }
}

export async function getDashboardActions() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const now = new Date()
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {};

    const actions = await prisma.actionPlan.findMany({
      where: {
        ...orgFilter,
        status: { not: 'CONCLUIDA' },
        AND: [
          {
            OR: [
              { when: { lte: endOfDay(now) } }, // Vencidas ou para hoje
              { createdAt: { gte: startOfDay(now), lte: endOfDay(now) } }, // Criadas hoje
              { prioritySLA: 'URGENTE_24H' },
              { priority: { equals: 'URGENTE', mode: 'insensitive' } }
            ]
          }
        ]
      },
      include: {
        who: true
      },
      orderBy: [
        { prioritySLA: 'asc' },
        { when: 'asc' }
      ]
    })

    return actions
  } catch (error) {
    console.error('Error fetching dashboard actions:', error)
    return []
  }
}

export async function getTeamStats() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const now = new Date()
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {};

    const baseWhere = {
      ...orgFilter,
      status: 'CONCLUIDA' as const,
    }

    const roles = ['GERENTE', 'SUPERVISOR', 'COORDENADOR', 'LIDER', 'OPERADOR_I', 'AUXILIAR_OPERACAO']
    
    // We'll fetch all completed plans for the year and group them in memory for efficiency
    // or fetch per role. Per role is easier to read.
    
    const stats = await Promise.all(roles.map(async (role) => {
      const roleWhere = {
        ...baseWhere,
        who: { role: role as any }
      }

      const [today, week, month, threeMonths, year] = await Promise.all([
        prisma.actionPlan.count({
          where: { ...roleWhere, completedAt: { gte: startOfDay(now), lte: endOfDay(now) } }
        }),
        prisma.actionPlan.count({
          where: { ...roleWhere, completedAt: { gte: startOfWeek(now), lte: endOfWeek(now) } }
        }),
        prisma.actionPlan.count({
          where: { ...roleWhere, completedAt: { gte: startOfMonth(now), lte: endOfMonth(now) } }
        }),
        prisma.actionPlan.count({
          where: { ...roleWhere, completedAt: { gte: subMonths(now, 3) } }
        }),
        prisma.actionPlan.count({
          where: { ...roleWhere, completedAt: { gte: startOfYear(now), lte: endOfYear(now) } }
        })
      ])

      return {
        role,
        today,
        week,
        month,
        threeMonths,
        year
      }
    }))

    return stats
  } catch (error) {
    console.error('Error fetching team stats:', error)
    return []
  }
}

export async function getShiftStats() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {};

    const shifts = ['A', 'B', 'C', 'ADM']
    
    const stats = await Promise.all(shifts.map(async (shift) => {
      const count = await prisma.actionPlan.count({
        where: {
          ...orgFilter,
          status: 'CONCLUIDA',
          who: { shift }
        }
      })
      return { name: `Turno ${shift}`, value: count }
    }))

    return stats
  } catch (error) {
    console.error('Error fetching shift stats:', error)
    return []
  }
}
