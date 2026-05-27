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

// ─── Utilitário: calcula pontos de uma resposta de forma tipada e segura ────────
// Suporta duas camadas:
//   1. points      → ponto fixo por responder (qualquer tipo de pergunta)
//   2. optionPoints → ponto extra pela opção escolhida (somente SELECT)
// O resultado é sempre um número (Number.isFinite), nunca string.
function calcularPontos(
  step: {
    type: string
    points?: unknown
    options?: unknown
    optionPoints?: unknown
  },
  responseValue: unknown
): number {
  const pontoBase = Number(step.points) || 0

  if (
    step.type === 'SELECT' &&
    Array.isArray(step.options) &&
    Array.isArray(step.optionPoints)
  ) {
    const idx = step.options.findIndex((opt) => opt === responseValue)
    const pontoOpcao =
      idx !== -1 && idx < step.optionPoints.length
        ? Number(step.optionPoints[idx]) || 0
        : 0

    return pontoBase + pontoOpcao // soma: base fixa + bônus da opção escolhida
  }

  return pontoBase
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

    const isSpecificEvent = eventId && eventId !== 'Todos'

    // ─── Estruturas de pontuação ────────────────────────────────────────────────
    // userStats  → pontuação do dia a dia operacional (nunca inclui pontos de missão)
    // eventStats → pontuação exclusiva de missões/questionários de um evento específico
    const userStats: Record<string, any> = {}
    const eventStats: Record<string, any> = {}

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
      eventStats[uId] = {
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

    const completedEventPlans = plans.filter(p => p.status === 'CONCLUIDA' && p.completedAt && p.completedAt >= startOfCurrentMonth && p.eventId)
    const completedEventIds = Array.from(new Set(completedEventPlans.map(p => p.eventId as string)))

    const allResponses = completedEventIds.length > 0
      ? await prisma.eventResponse.findMany({
          where: { eventId: { in: completedEventIds } }
        })
      : []

    const responseStepIds = Array.from(new Set(allResponses.map(r => r.stepId)))
    const allSteps = responseStepIds.length > 0
      ? await prisma.eventStep.findMany({
          where: { id: { in: responseStepIds } }
        })
      : []

    const stepsMap = new Map(allSteps.map(s => [s.id, s]))
    const creditedEventUsers = new Set<string>()

    plans.forEach(plan => {
      // ─── Pontuação operacional (dia a dia) — sem nenhum bônus de evento ────────
      const isSamePerson = plan.leaderId === plan.whoId
      const isPlanFromEvent = !!plan.eventId
      const matchesEventFilter = !isSpecificEvent || plan.eventId === eventId

      // Ao ABRIR: líder ganha 15 (operacional) + conta abertos no eventStats
      if (plan.leaderId && userStats[plan.leaderId]) {
        userStats[plan.leaderId].opened++
        userStats[plan.leaderId].points += 15

        const shift = plan.leader?.shift
        if (shift && shiftStats[shift]) {
          shiftStats[shift].opened++
          shiftStats[shift].points += 15
        }
      }

      // Conta abertos no eventStats (sem pontos operacionais — só contador visual)
      if (isPlanFromEvent && matchesEventFilter && plan.leaderId && eventStats[plan.leaderId]) {
        eventStats[plan.leaderId].opened++
      }

      // Ao FECHAR
      if (plan.status === 'CONCLUIDA' && plan.completedAt && plan.completedAt >= startOfCurrentMonth) {

        if (isSamePerson) {
          // Mesma pessoa: substitui os 15 de abertura por 50
          if (plan.leaderId && userStats[plan.leaderId]) {
            userStats[plan.leaderId].closed++
            userStats[plan.leaderId].points -= 15
            userStats[plan.leaderId].points += 50

            const shift = plan.leader?.shift
            if (shift && shiftStats[shift]) {
              shiftStats[shift].closed++
              shiftStats[shift].points -= 15
              shiftStats[shift].points += 50
            }
          }

        } else {
          // Pessoas diferentes

          // Líder ganha +5 por fechar
          if (plan.leaderId && userStats[plan.leaderId]) {
            userStats[plan.leaderId].closed++
            userStats[plan.leaderId].points += 5

            const shift = plan.leader?.shift
            if (shift && shiftStats[shift]) {
              shiftStats[shift].closed++
              shiftStats[shift].points += 5
            }
          }

          // Responsável ganha 30 por executar
          if (plan.whoId && userStats[plan.whoId]) {
            userStats[plan.whoId].points += 30

            const shift = plan.who?.shift
            if (shift && shiftStats[shift]) {
              shiftStats[shift].points += 30
            }
          }
        }

        // Conta fechados no eventStats (sem pontos operacionais — só contador visual)
        if (isPlanFromEvent && matchesEventFilter) {
          if (isSamePerson) {
            if (plan.leaderId && eventStats[plan.leaderId]) {
              eventStats[plan.leaderId].closed++
            }
          } else {
            if (plan.leaderId && eventStats[plan.leaderId]) {
              eventStats[plan.leaderId].closed++
            }
            if (plan.whoId && plan.whoId !== plan.leaderId && eventStats[plan.whoId]) {
              eventStats[plan.whoId].closed++
            }
          }
        }

        // Participantes ganham 20 cada
        plan.participants.forEach(pId => {
          if (userStats[pId]) {
            userStats[pId].points += 20

            const pShift = userStats[pId].shift
            if (pShift && shiftStats[pShift]) {
              shiftStats[pShift].points += 20
            }
          }
        })

        // ─── Pontuação de missões/questionários do evento ────────────────────────
        // Regra: os pontos de cada resposta só são creditados quando o plano de ação
        // gerado pelo evento for CONCLUÍDO. Além disso, só credita para o usuário
        // que é dono do plano (leaderId ou whoId), evitando que respostas de outras
        // pessoas sejam creditadas indevidamente.
        if (plan.eventId) {
          const matchesFilter = !isSpecificEvent || plan.eventId === eventId
          if (matchesFilter) {
            // Identifica quem é o dono deste plano
            const planOwnerIds = new Set<string>([
              plan.leaderId,
              plan.whoId,
            ].filter(Boolean) as string[])

            // Filtra somente as respostas do evento cujo autor é dono deste plano
            const eventResponses = allResponses.filter(r =>
              r.eventId === plan.eventId && planOwnerIds.has(r.userId)
            )

            eventResponses.forEach(r => {
              // creditKey garante que cada resposta seja creditada uma única vez,
              // mesmo que o usuário tenha múltiplos planos no mesmo evento
              const creditKey = `${plan.eventId}_${r.userId}_${r.stepId}`
              if (!creditedEventUsers.has(creditKey)) {
                const step = stepsMap.get(r.stepId)
                if (step) {
                  // ✅ calcularPontos: converte strings → número e soma as 2 camadas
                  //    SELECT  → pontoBase + optionPoints[idx]
                  //    outros  → pontoBase apenas
                  const pts = calcularPontos(step, r.value)

                  // Acumula SOMENTE em eventStats, nunca em userStats
                  if (eventStats[r.userId]) {
                    eventStats[r.userId].points += pts
                    const uShift = eventStats[r.userId].shift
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

    // ─── Escolhe qual ranking usar conforme o filtro ──────────────────────────
    // Evento específico → ranking puramente de missões (eventStats)
    // "Todos"           → ranking do dia a dia operacional (userStats)
    const activeStats = isSpecificEvent ? eventStats : userStats

    // Individual Sorting
    const individualRanking = Object.values(activeStats)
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
