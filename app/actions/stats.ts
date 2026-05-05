'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { Area } from '@prisma/client'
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
      : {}

    const baseWhere = {
      ...orgFilter,
      status: 'CONCLUIDA' as const,
    }

    const [today, week, month, lastMonth, year, statusCounts] = await Promise.all([
      prisma.actionPlan.count({
        where: { ...baseWhere, completedAt: { gte: startOfDay(now), lte: endOfDay(now) } }
      }),
      prisma.actionPlan.count({
        where: { ...baseWhere, completedAt: { gte: startOfWeek(now), lte: endOfWeek(now) } }
      }),
      prisma.actionPlan.count({
        where: { ...baseWhere, completedAt: { gte: startOfMonth(now), lte: endOfMonth(now) } }
      }),
      prisma.actionPlan.count({
        where: { ...baseWhere, completedAt: { gte: startOfMonth(subMonths(now, 1)), lte: endOfMonth(subMonths(now, 1)) } }
      }),
      prisma.actionPlan.count({
        where: { ...baseWhere, completedAt: { gte: startOfYear(now), lte: endOfYear(now) } }
      }),
      prisma.actionPlan.groupBy({
        by: ['status'],
        where: orgFilter,
        _count: { _all: true }
      })
    ])

    const counts = { EM_ANDAMENTO: 0, CONCLUIDA: 0, ATRASADA: 0, CANCELADA: 0 }
    statusCounts.forEach(s => {
      if (s.status in counts) (counts as any)[s.status] = s._count._all || 0
    })

    const overdueCount = await prisma.actionPlan.count({
      where: { ...orgFilter, status: { not: 'CONCLUIDA' }, when: { lt: now } }
    })

    return { 
      today, week, month, lastMonth, year,
      counts: { ...counts, ATRASADA: counts.ATRASADA + overdueCount }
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
      : {}

    const actions = await prisma.actionPlan.findMany({
      where: {
        ...orgFilter,
        status: { not: 'CONCLUIDA' },
        AND: [{
          OR: [
            { when: { lte: endOfDay(now) } },
            { createdAt: { gte: startOfDay(now), lte: endOfDay(now) } },
            { prioritySLA: 'URGENTE_24H' },
            { priority: { equals: 'URGENTE', mode: 'insensitive' } }
          ]
        }]
      },
      include: { who: true },
      orderBy: [{ prioritySLA: 'asc' }, { when: 'asc' }]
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
      : {}

    const baseWhere = { ...orgFilter, status: 'CONCLUIDA' as const }
    const roles = ['GERENTE', 'SUPERVISOR', 'COORDENADOR', 'LIDER', 'OPERADOR_I', 'AUXILIAR_OPERACAO']

    const stats = await Promise.all(roles.map(async (role) => {
      const roleWhere = { ...baseWhere, who: { role: role as any } }
      const [today, week, month, threeMonths, year] = await Promise.all([
        prisma.actionPlan.count({ where: { ...roleWhere, completedAt: { gte: startOfDay(now), lte: endOfDay(now) } } }),
        prisma.actionPlan.count({ where: { ...roleWhere, completedAt: { gte: startOfWeek(now), lte: endOfWeek(now) } } }),
        prisma.actionPlan.count({ where: { ...roleWhere, completedAt: { gte: startOfMonth(now), lte: endOfMonth(now) } } }),
        prisma.actionPlan.count({ where: { ...roleWhere, completedAt: { gte: subMonths(now, 3) } } }),
        prisma.actionPlan.count({ where: { ...roleWhere, completedAt: { gte: startOfYear(now), lte: endOfYear(now) } } })
      ])
      return { role, today, week, month, threeMonths, year }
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
      : {}

    const stats = await Promise.all(['A', 'B', 'C', 'ADM'].map(async (shift) => {
      const count = await prisma.actionPlan.count({
        where: { ...orgFilter, status: 'CONCLUIDA', who: { shift } }
      })
      return { name: `Turno ${shift}`, value: count }
    }))

    return stats
  } catch (error) {
    console.error('Error fetching shift stats:', error)
    return []
  }
}

export async function getOperationalReporting() {
  const userSession = await getCurrentUser()
  if (!userSession) return null

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId ? { organizationId: user.organizationId } : {}
    const sixMonthsAgo = subMonths(startOfMonth(new Date()), 5)

    const plans = await prisma.actionPlan.findMany({
      where: {
        ...orgFilter,
        OR: [{ createdAt: { gte: sixMonthsAgo } }, { completedAt: { gte: sixMonthsAgo } }]
      },
      include: {
        leader: { select: { name: true, firstName: true, lastName: true } },
        who: { select: { id: true, name: true, firstName: true, lastName: true, shift: true } },
      }
    })

    const formatMonth = (date: Date) => {
      try { return date.toLocaleString('pt-BR', { month: 'short' }).toUpperCase() }
      catch { return '---' }
    }

    const leaderReport: Record<string, any> = {}
    const shiftReport:  Record<string, any> = {}
    const memberReport: Record<string, any> = {}

    plans.forEach(plan => {
      const leaderName = plan.leader.name || `${plan.leader.firstName} ${plan.leader.lastName}`
      const shift = plan.who.shift || 'N/A'

      if (plan.createdAt >= sixMonthsAgo) {
        const month = formatMonth(plan.createdAt)
        const lKey = `${leaderName}-${month}`
        if (!leaderReport[lKey]) leaderReport[lKey] = { name: leaderName, month, opened: 0, closed: 0 }
        leaderReport[lKey].opened++
        const sKey = `${shift}-${month}`
        if (!shiftReport[sKey]) shiftReport[sKey] = { shift, month, opened: 0, closed: 0 }
        shiftReport[sKey].opened++
      }

      if (plan.status === 'CONCLUIDA' && plan.completedAt && plan.completedAt >= sixMonthsAgo) {
        const month = formatMonth(plan.completedAt)
        const lKey = `${leaderName}-${month}`
        if (!leaderReport[lKey]) leaderReport[lKey] = { name: leaderName, month, opened: 0, closed: 0 }
        leaderReport[lKey].closed++
        const sKey = `${shift}-${month}`
        if (!shiftReport[sKey]) shiftReport[sKey] = { shift, month, opened: 0, closed: 0 }
        shiftReport[sKey].closed++
      }
    })

    const allUserIds = new Set<string>()
    plans.forEach(p => { allUserIds.add(p.whoId); p.participants.forEach(id => allUserIds.add(id)) })

    const users = await prisma.user.findMany({
      where: { id: { in: Array.from(allUserIds) } },
      select: { id: true, name: true, firstName: true, lastName: true }
    })
    const userMap = new Map(users.map(u => [u.id, u.name || `${u.firstName} ${u.lastName}`]))

    plans.forEach(plan => {
      const month = formatMonth(plan.createdAt)
      Array.from(new Set([plan.whoId, ...plan.participants])).forEach(pId => {
        const name = userMap.get(pId) || 'Desconhecido'
        const key = `${name}-${month}`
        if (!memberReport[key]) memberReport[key] = { name, month, count: 0 }
        memberReport[key].count++
      })
    })

    return {
      leaders: Object.values(leaderReport),
      shifts:  Object.values(shiftReport),
      members: Object.values(memberReport)
    }
  } catch (error) {
    console.error('Error fetching operational reporting:', error)
    return null
  }
}

export async function getGamificationLeaderboard(area?: string) {
  const userSession = await getCurrentUser()
  if (!userSession) return null

  try {
    const userData = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgId = userData?.organizationId
    if (!orgId) return null

    const areaFilter = area && area !== 'Todos'
      ? { area: area as Area }
      : {}

    const allAreaUsers = await prisma.user.findMany({
      where: { organizationId: orgId, ...areaFilter },
      select: { id: true, name: true, firstName: true, lastName: true, area: true, setor: true, image: true, shift: true }
    })

    const formatName = (user: any) => user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim()

    const individualMap: Record<string, any> = {}

    allAreaUsers.forEach(user => {
      individualMap[user.id] = {
        id: user.id,
        name: formatName(user),
        image: user.image,
        shift: user.shift || 'N/A',
        opened: 0,
        closed: 0,
        points: 0
      }
    })

    const startOfCurrentMonth = startOfMonth(new Date())

    const plans = await prisma.actionPlan.findMany({
      where: { organizationId: orgId, createdAt: { gte: startOfCurrentMonth } },
      include: {
        leader: { select: { id: true } },
        who:    { select: { id: true } },
      }
    })

    plans.forEach(plan => {
      // Abertos pelo líder
      if (individualMap[plan.leaderId]) {
        individualMap[plan.leaderId].opened++
        individualMap[plan.leaderId].points += 50
      }

      // Fechados
      if (plan.status === 'CONCLUIDA' && plan.completedAt && plan.completedAt >= startOfCurrentMonth) {
        if (individualMap[plan.leaderId]) {
          individualMap[plan.leaderId].closed++
          individualMap[plan.leaderId].points += 100
        }
        if (individualMap[plan.whoId]) {
          individualMap[plan.whoId].points += 100
        }
        plan.participants.forEach(pId => {
          if (individualMap[pId]) individualMap[pId].points += 25
        })
      }
    })

    // Ranking individual ordenado
    const individualRanking = Object.values(individualMap)
      .sort((a: any, b: any) => b.points - a.points || a.name.localeCompare(b.name))
      .map((item: any, index: number) => ({ ...item, rank: index + 1 }))

    // Top 3 para o pódio
    const top3 = individualRanking.slice(0, 3)

    // Ranking por turno
    const shiftMap: Record<string, any> = {}
    Object.values(individualMap).forEach((user: any) => {
      const shiftName = `Turno ${user.shift || 'N/A'}`
      if (!shiftMap[shiftName]) shiftMap[shiftName] = { name: shiftName, points: 0, opened: 0, closed: 0 }
      shiftMap[shiftName].points += user.points
      shiftMap[shiftName].opened += user.opened
      shiftMap[shiftName].closed += user.closed
    })

    const shiftRanking = Object.values(shiftMap)
      .sort((a: any, b: any) => b.points - a.points)

    const winnerShift = shiftRanking[0] || null

    const globalPoints = individualRanking.reduce((acc: number, curr: any) => acc + curr.points, 0)

    return {
      individualRanking,
      top3,
      shiftRanking,
      winnerShift,
      globalPoints
    }
  } catch (error) {
    console.error('Error fetching gamification leaderboard:', error)
    return null
  }
}
