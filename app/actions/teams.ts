'use server'

import { prisma } from '@/lib/prisma'
import { getSessionUser } from '@/lib/session'
import { revalidatePath } from 'next/cache'

export async function getActionPlans() {
  const sessionUser = await getSessionUser()
  if (!sessionUser) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {};

    return await prisma.actionPlan.findMany({
      where: {
        ...orgFilter
      },
      orderBy: { createdAt: 'desc' },
      include: {
        who: {
          select: { name: true, image: true }
        },
        team: {
          select: { name: true }
        },
        leader: {
          select: { name: true }
        }
      }
    })
  } catch (error) {
    console.error('Error fetching plans:', error)
    return []
  }
}

export async function createActionPlan(data: any) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { organizationId: true }
    })

    const plan = await prisma.actionPlan.create({
      data: {
        what: data.what,
        why: data.why,
        where: data.where,
        when: new Date(data.when),
        how: data.how,
        category: data.category || 'Geral',
        status: data.status || 'EM_ANDAMENTO',
        prioritySLA: data.prioritySLA || (data.priority === 'URGENTE' ? 'URGENTE_24H' : 'MEDIO_15D'),
        difficulty: data.difficulty || 'media',
        priority: data.priority || 'media',
        risk: data.risk || 'adequacao',
        whoId: data.whoId || sessionUser.id!,
        teamId: data.teamId || null,
        leaderId: sessionUser.id!,
        participants: data.participants || [],
        attachments: data.attachments || [],
        organizationId: user?.organizationId || null,
        completedAt: data.status === 'CONCLUIDA' ? new Date() : null
      }
    })
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    return { success: true, plan }
  } catch (error) {
    console.error('Error creating plan:', error)
    return { error: 'Falha ao criar plano' }
  }
}

export async function updateActionPlan(id: string, data: any) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Não autorizado')

  try {
    const oldPlan = await prisma.actionPlan.findUnique({ where: { id } })
    if (!oldPlan) throw new Error('Plano não encontrado')

    const updateData: any = {}
    if (data.what !== undefined) updateData.what = data.what
    if (data.why !== undefined) updateData.why = data.why
    if (data.where !== undefined) updateData.where = data.where
    if (data.when !== undefined) updateData.when = new Date(data.when)
    if (data.how !== undefined) updateData.how = data.how
    if (data.category !== undefined) updateData.category = data.category
    if (data.status !== undefined) updateData.status = data.status
    if (data.prioritySLA !== undefined) updateData.prioritySLA = data.prioritySLA
    if (data.difficulty !== undefined) updateData.difficulty = data.difficulty
    if (data.priority !== undefined) updateData.priority = data.priority
    if (data.risk !== undefined) updateData.risk = data.risk
    if (data.whoId !== undefined) updateData.whoId = data.whoId
    if (data.teamId !== undefined) updateData.teamId = data.teamId
    if (data.participants !== undefined) updateData.participants = data.participants
    if (data.attachments !== undefined) updateData.attachments = data.attachments

    // Lógica de completedAt
    if (data.status !== undefined) {
      if (data.status === 'CONCLUIDA' && oldPlan.status !== 'CONCLUIDA') {
        updateData.completedAt = new Date()
      } else if (data.status !== 'CONCLUIDA') {
        updateData.completedAt = null
      }
    }

    const plan = await prisma.actionPlan.update({
      where: { id },
      data: updateData
    })
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    return { success: true, plan }
  } catch (error) {
    console.error('Error updating plan:', error)
    return { error: 'Falha ao atualizar plano' }
  }
}

export async function deleteActionPlan(id: string) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Não autorizado')

  try {
    await prisma.actionPlan.delete({ where: { id } })
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    return { success: true }
  } catch (error) {
    console.error('Error deleting plan:', error)
    return { error: 'Falha ao excluir plano' }
  }
}

export async function getAvailableActions() {
  const sessionUser = await getSessionUser()
  if (!sessionUser) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { organizationId: true }
    })

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : {};

    return await prisma.actionPlan.findMany({
      where: {
        AND: [
          orgFilter,
          {
            OR: [
              { teamId: null },
              { teamId: "" }
            ]
          },
          { status: { not: 'CONCLUIDA' } }
        ]
      },
      select: {
        id: true,
        what: true,
        category: true,
        prioritySLA: true
      },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    console.error('Error fetching available actions:', error)
    return []
  }
}

export async function assignActionToTeam(actionId: string, teamId: string | null) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Não autorizado')

  try {
    await prisma.actionPlan.update({
      where: { id: actionId },
      data: { teamId }
    })
    revalidatePath('/equipe')
    revalidatePath('/planos-5w1h')
    return { success: true }
  } catch (error) {
    console.error('Error assigning action to team:', error)
    return { error: 'Falha ao vincular ação' }
  }
}

export async function bulkImportActionPlans(plans: any[]) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { organizationId: true }
    })

    const allUsers = await prisma.user.findMany({
      where: {
        OR: [
          { organizationId: user?.organizationId },
          { organizationId: null }
        ]
      },
      select: { id: true, name: true }
    })

    const createdPlans = []
    for (const planData of plans) {
      // Tentar encontrar o responsável pelo nome
      let whoId = sessionUser.id!
      if (planData.whoName) {
        const foundUser = allUsers.find(u => 
          u.name?.toLowerCase().includes(planData.whoName.toLowerCase())
        )
        if (foundUser) whoId = foundUser.id
      }

      // Mapeamento de Status
      let status: any = 'EM_ANDAMENTO'
      const prog = planData.status?.toLowerCase() || ''
      if (prog.includes('concluíd') || prog.includes('complet')) status = 'CONCLUIDA'
      else if (prog.includes('atrasad')) status = 'ATRASADA'
      else if (prog.includes('cancelad')) status = 'CANCELADA'

      // Mapeamento de Prioridade
      let priority = 'media'
      let prioritySLA: any = 'MEDIO_15D'
      const prio = planData.priority?.toLowerCase() || ''
      if (prio.includes('urgent') || prio.includes('important')) {
        priority = 'URGENTE'
        prioritySLA = 'URGENTE_24H'
      } else if (prio.includes('alt')) {
        priority = 'alta'
        prioritySLA = 'IMPORTANTE_7D'
      }

      const plan = await prisma.actionPlan.create({
        data: {
          what: planData.what || 'Sem descrição',
          why: planData.why || 'Importado via Planilha',
          where: planData.where || 'Geral',
          when: planData.when ? new Date(planData.when) : new Date(),
          how: planData.how || 'Executar conforme planejado',
          category: planData.category || 'Geral',
          status: status,
          prioritySLA: prioritySLA,
          difficulty: 'media',
          priority: priority,
          risk: 'adequacao',
          whoId: whoId,
          leaderId: sessionUser.id!,
          organizationId: user?.organizationId || null,
          completedAt: status === 'CONCLUIDA' ? new Date() : null
        }
      })
      createdPlans.push(plan)
    }

    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    return { success: true, count: createdPlans.length }
  } catch (error) {
    console.error('Error bulk importing plans:', error)
    return { error: 'Falha ao importar planos' }
  }
}
