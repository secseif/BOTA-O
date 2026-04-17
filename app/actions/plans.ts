'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'

export async function getActionPlans() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const plans = await prisma.actionPlan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        who: { 
          select: { 
            id: true,
            name: true, 
            image: true,
            telegram_id: true
          } 
        },
        team: { select: { id: true, name: true } },
        leader: { select: { id: true, name: true } }
      }
    })
    console.log(`Successfully fetched ${plans.length} plans`)
    return plans
  } catch (error: any) {
    console.error('SERVER ACTION ERROR (Safe Mode Triggered):', error.message || error)
    
    // MODO DE SEGURANÇA: Se houver erro nas relações (NULLs ou IDs órfãos),
    // tentamos carregar apenas os dados brutos da tabela ActionPlan
    try {
      const fallbackPlans = await prisma.actionPlan.findMany({
        orderBy: { createdAt: 'desc' }
      })
      console.log(`Fallback mode: fetched ${fallbackPlans.length} raw plans`)
      return fallbackPlans
    } catch (secondError: any) {
      console.error('FATAL DATABASE ERROR:', secondError.message)
      return []
    }
  }
}

export async function createActionPlan(data: any) {
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    // Mapear prioridade corretamente para o enum PrioritySLA
    let prioritySLA: any = 'MEDIO_15D'
    if (data.priority === 'URGENTE') {
      prioritySLA = 'URGENTE_24H'
    } else if (data.priority === 'alta') {
      prioritySLA = 'IMPORTANTE_7D'
    } else if (data.priority === 'media') {
      prioritySLA = 'MEDIO_15D'
    } else if (data.priority === 'baixa') {
      prioritySLA = 'BAIXO_30D'
    }

    const plan = await prisma.actionPlan.create({
      data: {
        what: data.what,
        why: data.why,
        where: data.where,
        when: new Date(data.when),
        how: data.how,
        category: data.category || 'Geral',
        status: data.status || 'EM_ANDAMENTO',
        prioritySLA: prioritySLA,
        difficulty: data.difficulty || 'media',
        priority: data.priority || 'media',
        risk: data.risk || 'adequacao',
        whoId: data.whoId || session.user.id,
        teamId: data.teamId || null,
        leaderId: session.user.id,
        collaborators: data.collaborators || [],
        budget: data.budget || null,
        reminder: data.reminder || 'NENHUM',
        attachments: data.attachments || [],
        organizationId: user?.organizationId,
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
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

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
    if (data.collaborators !== undefined) updateData.collaborators = data.collaborators
    if (data.budget !== undefined) updateData.budget = data.budget
    if (data.reminder !== undefined) updateData.reminder = data.reminder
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
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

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
  const session = await auth()
  if (!session?.user) return []

  try {
    return await prisma.actionPlan.findMany({
      where: {
        OR: [
          { teamId: null },
          { teamId: "" }
        ],
        status: { not: 'CONCLUIDA' }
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
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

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
