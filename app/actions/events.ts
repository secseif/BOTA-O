'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { getLoggedBadgeUser } from './auth'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

const FALLBACK_ORG = 'cmnenuh3z0000s6at7vf62i7b'

export async function getEvents() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const organizationId = user?.organizationId || FALLBACK_ORG

    return await prisma.event.findMany({
      where: {
        organizationId,
        status: 'ACTIVE'
      },
      include: {
        creator: {
          select: { name: true, image: true }
        },
        actionPlans: {
          select: { id: true, status: true, code: true, what: true }
        },
        participations: {
          include: {
            user: {
              select: { name: true, image: true }
            }
          }
        },
        template: {
          include: { steps: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    console.error('Error fetching events:', error)
    return []
  }
}

export async function createEvent(data: {
  title: string;
  description?: string;
  isPublic?: boolean;
  area?: string | null;
  templateId?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  assignedTeamIds?: string[];
  assignedUserIds?: string[];
  actionPlanIds?: string[];
}) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const organizationId = user?.organizationId || FALLBACK_ORG

    if (!data.title || data.title.trim() === '') {
      return { error: 'Título é obrigatório' }
    }

    const event = await prisma.event.create({
      data: {
        title: data.title,
        description: data.description || null,
        isPublic: data.isPublic ?? true,
        area: data.area as any || null,  
        status: 'ACTIVE',  
        organizationId,
        creatorId: userSession.id,
        templateId: data.templateId || null,
        startDate: data.startDate ? new Date(data.startDate) : null,
        endDate: data.endDate ? new Date(data.endDate) : null,
        location: data.location || null,
        assignedTeamIds: data.assignedTeamIds || [],
        assignedUserIds: data.assignedUserIds || []
      }
    })

    // Link Action Plans if provided
    if (data.actionPlanIds && data.actionPlanIds.length > 0) {
      await prisma.actionPlan.updateMany({
        where: { id: { in: data.actionPlanIds } },
        data: { eventId: event.id }
      })
    }

    return { success: true, event }
  } catch (error) {
    console.error('Error creating event:', error)
    return { error: error instanceof Error ? error.message : 'Falha ao criar evento' }
  }
}

export async function joinEvent(eventId: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const existing = await prisma.eventParticipation.findUnique({
      where: { eventId_userId: { eventId, userId: userSession.id } }
    })

    if (existing) return { success: true }

    await prisma.eventParticipation.create({
      data: {
        eventId,
        userId: userSession.id
      }
    })

    return { success: true }
  } catch (error) {
    console.error('Error joining event:', error)
    return { error: 'Falha ao entrar no evento' }
  }
}

export async function completeEvent(eventId: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    await prisma.event.update({
      where: { id: eventId },
      data: { status: 'COMPLETED' }
    })

    return { success: true }
  } catch (error) {
    console.error('Error completing event:', error)
    return { error: 'Falha ao encerrar evento' }
  }
}

export async function getEventTemplates() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })
    const orgId = user?.organizationId || FALLBACK_ORG

    return await prisma.eventTemplate.findMany({
      where: { organizationId: orgId },
      include: { steps: true },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    console.error('Error fetching templates:', error)
    return []
  }
}

export async function createTemplate(data: { name: string, description?: string, steps: any[] }) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })
    const orgId = user?.organizationId || FALLBACK_ORG

    const template = await prisma.eventTemplate.create({
      data: {
        name: data.name,
        description: data.description,
        organizationId: orgId,
        steps: {
          create: data.steps.map((step, index) => ({
            question: step.question,
            type: step.type || 'TEXT',
            options: step.options || [],
            optionPoints: step.optionPoints || [],
            order: index,
            required: step.required ?? true,
            points: Number(step.points) || 0,
            category: step.category || 'INDIVIDUAL',
            triggerValue: step.triggerValue || null
          }))
        }
      },
      include: { steps: { orderBy: { order: 'asc' } } }
    })

    // Resolve parentStepIds if indices were provided
    const stepsToUpdate = data.steps
      .map((s, i) => ({ ...s, index: i }))
      .filter(s => s.parentStepIndex !== undefined && s.parentStepIndex !== null)

    if (stepsToUpdate.length > 0) {
      for (const s of stepsToUpdate) {
        const parentStep = template.steps[s.parentStepIndex!]
        const currentStep = template.steps[s.index]
        if (parentStep && currentStep) {
          await prisma.eventStep.update({
            where: { id: currentStep.id },
            data: { parentStepId: parentStep.id }
          })
        }
      }
    }

    return { success: true, template }
  } catch (error) {
    console.error('Error creating template:', error)
    return { error: 'Falha ao criar template' }
  }
}

export async function deleteTemplate(id: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    await prisma.eventStep.deleteMany({ where: { templateId: id } })
    await prisma.eventTemplate.delete({ where: { id } })
    return { success: true }
  } catch (error) {
    console.error('Error deleting template:', error)
    return { error: 'Falha ao deletar template' }
  }
}

export async function getAssignmentOptions() {
  const userSession = await getCurrentUser()
  if (!userSession) return { teams: [], users: [], actionPlans: [] }

  const user = await prisma.user.findUnique({
    where: { id: userSession.id },
    select: { organizationId: true }
  })
  const orgId = user?.organizationId || FALLBACK_ORG

  const [teams, users, actionPlans] = await Promise.all([
    prisma.team.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true }
    }),
    prisma.user.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true, image: true, area: true }
    }),
    prisma.actionPlan.findMany({
      where: { 
        organizationId: orgId,
        status: { not: 'CONCLUIDA' }
      },
      select: { id: true, what: true, code: true }
    })
  ])

  return { teams, users, actionPlans }
}
