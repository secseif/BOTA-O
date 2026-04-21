
'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'

export async function getPerformanceReport(month?: number, year?: number) {
  const session = await auth()
  const organizationId = session?.user?.organizationId
  if (!organizationId) throw new Error('Unauthorized')

  const now = new Date()
  const targetMonth = month ?? (now.getMonth() + 1)
  const targetYear = year ?? now.getFullYear()

  const startDate = new Date(targetYear, targetMonth - 1, 1)
  const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59)

  try {
    // 1. Dados dos Colaboradores (Rank de Gamificação)
    const collaborators = await prisma.user.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        role: true,
        setor: true,
        points: true,
        xp: true,
        _count: {
          select: {
            actionPlans: {
              where: {
                status: 'CONCLUIDA',
                completedAt: { gte: startDate, lte: endDate }
              }
            }
          }
        }
      },
      orderBy: { points: 'desc' }
    })

    // 2. Estatísticas de Ações (5W1H)
    const actions = await prisma.actionPlan.findMany({
      where: {
        organizationId,
        createdAt: { gte: startDate, lte: endDate }
      },
      include: {
        who: { select: { name: true } }
      }
    })

    const totalActions = actions.length
    const completedActions = actions.filter(a => a.status === 'CONCLUIDA').length
    const overdueActions = actions.filter(a => a.status === 'ATRASADA').length
    const inProgressActions = actions.filter(a => a.status === 'EM_ANDAMENTO').length

    // 3. Eficiência por Setor
    const sectors = [...new Set(collaborators.map(c => c.setor).filter(Boolean))] as string[]
    const sectorStats = sectors.map(sector => {
      const sectorUsers = collaborators.filter(c => c.setor === sector)
      const sectorPoints = sectorUsers.reduce((acc, curr) => acc + (curr.points || 0), 0)
      const sectorCompleted = sectorUsers.reduce((acc, curr) => acc + curr._count.actionPlans, 0)
      
      return {
        sector,
        points: sectorPoints,
        completedCount: sectorCompleted,
        userCount: sectorUsers.length
      }
    })

    return {
      month: targetMonth,
      year: targetYear,
      collaborators: collaborators.map(c => ({
        ...c,
        completedThisMonth: c._count.actionPlans
      })),
      stats: {
        totalActions,
        completedActions,
        overdueActions,
        inProgressActions,
        completionRate: totalActions > 0 ? (completedActions / totalActions) * 100 : 0
      },
      sectorStats: sectorStats.sort((a, b) => b.points - a.points)
    }
  } catch (error) {
    console.error('Error generating report data:', error)
    throw error
  }
}
