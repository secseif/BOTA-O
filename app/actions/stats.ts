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

    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b';

    const orgFilter = { OR: [{ organizationId: organizationId }, { organizationId: null }] };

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

    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b';

    const orgFilter = { OR: [{ organizationId: organizationId }, { organizationId: null }] };

    const actions = await prisma.actionPlan.findMany({
      where: {
        ...orgFilter,
        status: { not: 'CONCLUIDA' },
        AND: [{
          OR: [
            { when: { lte: endOfDay(now) } },
            { createdAt: { gte: startOfDay(now), lte: endOfDay(now) } },
            { prioritySLA: 'URGENTE_24H' },
            { priority: 'URGENTE' }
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

    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b';

    const orgFilter = { OR: [{ organizationId: organizationId }, { organizationId: null }] };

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

    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b';

    const orgFilter = { OR: [{ organizationId: organizationId }, { organizationId: null }] };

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

    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b';

    const orgFilter = { OR: [{ organizationId: organizationId }, { organizationId: null }] };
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
      const leaderName = plan.leader?.name || (plan.leader ? `${plan.leader.firstName || ''} ${plan.leader.lastName || ''}`.trim() : 'N/A')
      const shift = plan.who?.shift || 'N/A'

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

export async function getGamificationLeaderboard(area?: string, eventId?: string) {
  const userSession = await getCurrentUser()
  if (!userSession) return null

  try {
    const userData = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const orgId = (userData?.organizationId && userData.organizationId.length > 5)
      ? userData.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b';

    // Flexible area filter - Enums do not support mode: insensitive in Prisma
    const areaFilter = area && area !== 'Todos'
      ? { area: area as any }
      : {}

    let userFilter = {}
    if (eventId && eventId !== 'Todos') {
      const eventObj = await prisma.event.findUnique({
        where: { id: eventId },
        include: {
          participations: {
            select: { userId: true }
          }
        }
      })
      if (eventObj) {
        const participantIds = new Set<string>()
        eventObj.participations.forEach(p => participantIds.add(p.userId))
        if (eventObj.assignedUserIds) {
          eventObj.assignedUserIds.forEach((id: string) => participantIds.add(id))
        }
        if (eventObj.assignedTeamIds && eventObj.assignedTeamIds.length > 0) {
          const teamUsers = await prisma.user.findMany({
            where: { teamId: { in: eventObj.assignedTeamIds } },
            select: { id: true }
          })
          teamUsers.forEach((u: any) => participantIds.add(u.id))
        }
        userFilter = { id: { in: Array.from(participantIds) } }
      } else {
        userFilter = { id: 'non-existent-id' }
      }
    }

    const allAreaUsers = await prisma.user.findMany({
      where: { 
        organizationId: orgId, 
        ...areaFilter,
        ...userFilter
      },
      select: { id: true, name: true, firstName: true, lastName: true, area: true, setor: true, image: true, shift: true }
    })

    console.log(`[LEADERBOARD] area=${area} | encontrados=${allAreaUsers.length}`)

    const formatName = (user: any) => user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim()

    // Initialize data structures
    const userStats: Record<string, any> = {}
    const shiftStats: Record<string, any> = {
      'A':   { name: 'Turno A', opened: 0, closed: 0, points: 0 },
      'B':   { name: 'Turno B', opened: 0, closed: 0, points: 0 },
      'C':   { name: 'Turno C', opened: 0, closed: 0, points: 0 },
      'ADM': { name: 'ADM',     opened: 0, closed: 0, points: 0 },
    }

    allAreaUsers.forEach(user => {
      const uId = user.id
      userStats[uId] = { 
        id: uId, 
        name: formatName(user), 
        image: user.image, 
        opened: 0, 
        closed: 0, 
        points: 0,
        shift: user.shift || 'N/A'
      }
    })

    const startOfCurrentMonth = startOfMonth(new Date())

    const plans = await prisma.actionPlan.findMany({
      where: { 
        organizationId: orgId, 
        createdAt: { gte: startOfCurrentMonth } 
      },
      include: {
        leader: { select: { id: true, area: true, shift: true } },
        who:    { select: { id: true, area: true, shift: true } },
        event:  { select: { id: true } }
      }
    })

    // Coletar todos os eventos únicos com plano de ação concluído no mês atual
    const completedEventPlans = plans.filter(p => p.status === 'CONCLUIDA' && p.completedAt && p.completedAt >= startOfCurrentMonth && p.eventId)
    const completedEventIds = Array.from(new Set(completedEventPlans.map(p => p.eventId as string)))

    // Buscar respostas do questionário para esses eventos concluídos
    const allResponses = completedEventIds.length > 0
      ? await prisma.eventResponse.findMany({
          where: { eventId: { in: completedEventIds } }
        })
      : []

    // Buscar steps de questionário associados a essas respostas
    const responseStepIds = Array.from(new Set(allResponses.map(r => r.stepId)))
    const allSteps = responseStepIds.length > 0
      ? await prisma.eventStep.findMany({
          where: { id: { in: responseStepIds } }
        })
      : []

    const stepsMap = new Map(allSteps.map(s => [s.id, s]))
    const creditedEventUsers = new Set<string>()

   plans.forEach(plan => {
  const eventBonus = plan.eventId ? 10 : 0
  const isSamePerson = plan.leaderId === plan.whoId

  // Ao ABRIR: líder ganha 15
  if (plan.leaderId && userStats[plan.leaderId]) {
    userStats[plan.leaderId].opened++
    userStats[plan.leaderId].points += 15

    const shift = plan.leader?.shift
    if (shift && shiftStats[shift]) {
      shiftStats[shift].opened++
      shiftStats[shift].points += 15
    }
  }

  // Ao FECHAR
  if (plan.status === 'CONCLUIDA' && plan.completedAt && plan.completedAt >= startOfCurrentMonth) {

    if (isSamePerson) {
      // Mesma pessoa: ganha 50 (ignora os 15 do abrir e substitui tudo por 50)
      // Remove os 15 que já foram dados ao abrir e coloca 50 no total
      if (plan.leaderId && userStats[plan.leaderId]) {
        userStats[plan.leaderId].closed++
        userStats[plan.leaderId].points -= 15  // remove o bônus de abrir
        userStats[plan.leaderId].points += (50 + eventBonus)

        const shift = plan.leader?.shift
        if (shift && shiftStats[shift]) {
          shiftStats[shift].closed++
          shiftStats[shift].points -= 15
          shiftStats[shift].points += (50 + eventBonus)
        }
      }

    } else {
      // Pessoas diferentes

      // Líder ganha +5 por fechar
      if (plan.leaderId && userStats[plan.leaderId]) {
        userStats[plan.leaderId].closed++
        userStats[plan.leaderId].points += (5 + eventBonus)

        const shift = plan.leader?.shift
        if (shift && shiftStats[shift]) {
          shiftStats[shift].closed++
          shiftStats[shift].points += (5 + eventBonus)
        }
      }

      // Responsável ganha 30 por executar
      if (plan.whoId && userStats[plan.whoId]) {
        userStats[plan.whoId].points += (30 + eventBonus)

        const shift = plan.who?.shift
        if (shift && shiftStats[shift]) {
          shiftStats[shift].points += (30 + eventBonus)
        }
      }
    }

    // Participantes ganham 20 cada
    plan.participants.forEach(pId => {
      if (userStats[pId]) {
        userStats[pId].points += (20 + eventBonus)

        const pShift = userStats[pId].shift
        if (pShift && shiftStats[pShift]) {
          shiftStats[pShift].points += (20 + eventBonus)
        }
      }
    })

    // Atribuir os pontos das respostas do questionário se o Plano de Ação deste evento foi concluído
    if (plan.eventId) {
      const matchesFilter = !eventId || eventId === 'Todos' || plan.eventId === eventId
      if (matchesFilter) {
        const eventResponses = allResponses.filter(r => r.eventId === plan.eventId)
        eventResponses.forEach(r => {
          const creditKey = `${plan.eventId}_${r.userId}_${r.stepId}`
          if (!creditedEventUsers.has(creditKey)) {
            const step = stepsMap.get(r.stepId)
            if (step) {
              let pts = 0
              if (step.type === 'SELECT' && Array.isArray(step.options) && Array.isArray(step.optionPoints)) {
                const idx = step.options.findIndex(opt => opt === r.value)
                if (idx !== -1 && idx < step.optionPoints.length) {
                  pts = step.optionPoints[idx]
                } else {
                  pts = step.points || 0
                }
              } else {
                pts = step.points || 0
              }

              // Atribuir bônus ao usuário que respondeu ao questionário
              if (userStats[r.userId]) {
                userStats[r.userId].points += pts
                const uShift = userStats[r.userId].shift
                if (uShift && shiftStats[uShift]) {
                  shiftStats[uShift].points += pts
                }
              }
            }
            creditedEventUsers.add(creditKey)
          }
        })
      }
    }
  }
})
    // Individual Sorting
    const individualRanking = Object.values(userStats)
      .sort((a: any, b: any) => b.points - a.points || b.closed - a.closed || a.name.localeCompare(b.name))
      .map((item: any, index: number) => ({ ...item, rank: index + 1 }))

    // Shift Sorting
    const shiftRanking = Object.values(shiftStats)
      .sort((a: any, b: any) => b.points - a.points || b.closed - a.closed)
      .map((item: any, index: number) => ({ ...item, rank: index + 1 }))

    const globalPoints = individualRanking.reduce((acc: number, curr: any) => acc + curr.points, 0)

    return {
      individualRanking,
      shiftRanking,
      top3: individualRanking.slice(0, 3),
      winnerShift: shiftRanking[0],
      globalPoints
    }
  } catch (error) {
    console.error('Error fetching gamification leaderboard:', error)
    return null
  }
}
