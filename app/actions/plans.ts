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

    // Busca planos da organização do usuário OU planos sem organização (legado)
    return await prisma.actionPlan.findMany({
      where: {
        OR: [
          { organizationId: user?.organizationId },
          { organizationId: null }
        ]
      },
      orderBy: { createdAt: 'desc' },
      include: {
        who: {
          select: { name: true, image: true }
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
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true, id: true }
    })

    // Se o usuário não tiver organização, cria uma padrão
    if (!user?.organizationId) {
      const org = await prisma.organization.create({
        data: {
          name: 'Minha Organização',
          slug: `org-${user?.id || 'default'}`
        }
      })
      
      await prisma.user.update({
        where: { id: session.user.id },
        data: { organizationId: org.id }
      })
      
      user = { ...user!, organizationId: org.id }
    }

    const planDate = data.when ? new Date(data.when) : new Date()
    if (isNaN(planDate.getTime())) {
      throw new Error('Data inválida')
    }

    const plan = await prisma.actionPlan.create({
      data: {
        what: data.what,
        why: data.why,
        where: data.where,
        when: planDate,
        how: data.how,
        category: data.category || 'Geral',
        status: data.status || 'ABERTA',
        prioritySLA: data.prioritySLA || 'MEDIO_15D',
        difficulty: data.difficulty || 'media',
        priority: data.priority || 'media',
        risk: data.risk || 'adequacao',
        whoId: session.user.id!,
        leaderId: session.user.id!,
        participants: data.participants || [],
        attachments: data.attachments || [],
        organizationId: user?.organizationId,
        completedAt: data.status === 'CONCLUIDA' ? new Date() : null
      }
    })
    revalidatePath('/planos-5w1h')
    return { success: true, plan }
  } catch (error) {
    console.error('Error creating plan:', error)
    return { error: error instanceof Error ? error.message : 'Falha ao criar plano' }
  }
}

export async function updateActionPlan(id: string, data: any) {
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const oldPlan = await prisma.actionPlan.findUnique({ where: { id } })
    const plan = await prisma.actionPlan.update({
      where: { id },
      data: {
        what: data.what,
        why: data.why,
        where: data.where,
        when: new Date(data.when),
        how: data.how,
        category: data.category,
        status: data.status,
        prioritySLA: data.prioritySLA,
        difficulty: data.difficulty,
        priority: data.priority,
        risk: data.risk,
        participants: data.participants,
        attachments: data.attachments,
        organizationId: oldPlan?.organizationId || user?.organizationId,
        completedAt: data.status === 'CONCLUIDA' && oldPlan?.status !== 'CONCLUIDA' ? new Date() : (data.status !== 'CONCLUIDA' ? null : oldPlan?.completedAt)
      }
    })
    revalidatePath('/planos-5w1h')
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
    return { success: true }
  } catch (error) {
    console.error('Error deleting plan:', error)
    return { error: 'Falha ao excluir plano' }
  }
}
