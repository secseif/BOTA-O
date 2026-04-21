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
    // 1. Buscar colaboradores com fallback para pontos/xp
    const collaboratorsRaw = await prisma.user.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        role: true,
        setor: true,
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
      }
    })

    // Buscar pontos e XP separadamente (com fallback)
    let pointsMap = new Map()
    try {
      // @ts-ignore - Tentar buscar campos que podem não existir ainda
      const usersWithPoints = await prisma.user.findMany({
        where: { organizationId },
        select: { id: true, points: true, xp: true }
      })
      usersWithPoints.forEach((u: any) => {
        pointsMap.set(u.id, { points: u.points || 0, xp: u.xp || 0 })
      })
    } catch (error) {
      console.log('Campos points/xp não encontrados, usando valores padrão (0)')
      // Se os campos não existem, todos os usuários terão 0 pontos
      collaboratorsRaw.forEach(c => {
        pointsMap.set(c.id, { points: 0, xp: 0 })
      })
    }

    // Mapear colaboradores com valores seguros
    const collaborators = collaboratorsRaw.map(c => ({
      id: c.id,
      name: c.name,
      role: c.role,
      setor: c.setor,
      points: pointsMap.get(c.id)?.points ?? 0,
      xp: pointsMap.get(c.id)?.xp ?? 0,
      completedThisMonth: c._count?.actionPlans || 0
    }))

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
      const sectorCompleted = sectorUsers.reduce((acc, curr) => acc + (curr.completedThisMonth || 0), 0)
      
      return {
        sector: sector || 'Sem Setor',
        points: sectorPoints,
        completedCount: sectorCompleted,
        userCount: sectorUsers.length,
        avgPointsPerUser: sectorUsers.length > 0 ? Math.round(sectorPoints / sectorUsers.length) : 0
      }
    })

    return {
      month: targetMonth,
      year: targetYear,
      collaborators: collaborators.sort((a, b) => (b.points || 0) - (a.points || 0)),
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
    // Retornar estrutura vazia para não quebrar a UI
    return {
      month: targetMonth,
      year: targetYear,
      collaborators: [],
      stats: {
        totalActions: 0,
        completedActions: 0,
        overdueActions: 0,
        inProgressActions: 0,
        completionRate: 0
      },
      sectorStats: []
    }
  }
}
