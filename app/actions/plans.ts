'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'

export async function getActionPlans() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    return await prisma.actionPlan.findMany({
      where: {
        organizationId: user?.organizationId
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
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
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
        whoId: data.whoId || session.user.id!,
        teamId: data.teamId || null,
        leaderId: session.user.id!,
        participants: data.participants || [],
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
    if (data.participants !== undefined) updateData.participants = data.participants
    if (data.attachments !== undefined) updateData.attachments = data.attachments

    // Lógica de completedAt e Recompensa (Gamificação)
    if (data.status !== undefined) {
      if (data.status === 'CONCLUIDA' && oldPlan.status !== 'CONCLUIDA') {
        updateData.completedAt = new Date()
        
        // Atribuir pontos ao executor
        const pointsMapping: any = {
          baixa: 10,
          media: 25,
          alta: 50
        }
        const xpMapping: any = {
          baixa: 2,
          media: 5,
          alta: 10
        }

        const pointsToAdd = pointsMapping[oldPlan.difficulty || 'media'] || 25
        const xpToAdd = xpMapping[oldPlan.difficulty || 'media'] || 5

        await prisma.user.update({
          where: { id: oldPlan.whoId },
          data: {
            points: { increment: pointsToAdd },
            xp: { increment: xpToAdd }
          }
        })
        
        // Registrar conquista
        await prisma.achievement.create({
          data: {
            userId: oldPlan.whoId,
            type: 'ACTION_COMPLETED',
            points: pointsToAdd
          }
        })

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
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    return await prisma.actionPlan.findMany({
      where: {
        organizationId: user?.organizationId,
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
