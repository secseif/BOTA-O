'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, subMonths } from 'date-fns'

export async function getDashboardStats() {
  const session = await auth()
  if (!session?.user) return null

  try {
    const now = new Date()
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const baseWhere = {
      OR: [
        { organizationId: user?.organizationId },
        { organizationId: null }
      ],
      status: 'CONCLUIDA' as const,
    }

    const [today, week, month, year] = await Promise.all([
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
            gte: startOfYear(now),
            lte: endOfYear(now)
          }
        }
      })
    ])

    return { today, week, month, year }
  } catch (error) {
    console.error('Error fetching dashboard stats:', error)
    return { today: 0, week: 0, month: 0, year: 0 }
  }
}

export async function getTeamStats() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const now = new Date()
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const baseWhere = {
      OR: [
        { organizationId: user?.organizationId },
        { organizationId: null }
      ],
      status: 'CONCLUIDA' as const,
    }

    const roles = ['GERENTE', 'SUPERVISOR', 'COORDENACAO', 'LIDER', 'OPERADOR_I', 'AUXILIAR_OPERACAO']
    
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
