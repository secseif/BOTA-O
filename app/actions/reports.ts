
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
    // Usando any temporariamente para evitar erros de tipo do Prisma se o schema estiver em transição
    const collaboratorsRaw = await (prisma.user.findMany({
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
    }) as any);

    // 2. Estatísticas de Ações (5W1H)
    const actions = await prisma.actionPlan.findMany({
      where: {
        organizationId,
        createdAt: { gte: startDate, lte: endDate }
      },
      include: {
        who: { select: { name: true } }
      }
    });

    const totalActions = actions.length
    const completedActions = actions.filter(a => a.status === 'CONCLUIDA').length
    const overdueActions = actions.filter(a => a.status === 'ATRASADA').length
    const inProgressActions = actions.filter(a => a.status === 'EM_ANDAMENTO').length

    // 3. Eficiência por Setor
    const sectors = [...new Set(collaboratorsRaw.map((c: any) => c.setor).filter(Boolean))] as string[]
    const sectorStats = sectors.map(sector => {
      const sectorUsers = collaboratorsRaw.filter((c: any) => c.setor === sector)
      const sectorPoints = sectorUsers.reduce((acc: number, curr: any) => acc + (curr.points || 0), 0)
      const sectorCompleted = sectorUsers.reduce((acc: number, curr: any) => acc + (curr._count?.actionPlans || 0), 0)
      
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
      collaborators: collaboratorsRaw.map((c: any) => ({
        id: c.id,
        name: c.name,
        role: c.role,
        setor: c.setor,
        points: c.points,
        xp: c.xp,
        completedThisMonth: c._count?.actionPlans || 0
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
