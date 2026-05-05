'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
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
          select: { id: true, status: true }
        },
        participations: {
          include: {
            user: {
              select: { name: true, image: true }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    console.error('Error fetching events:', error)
    return []
  }
}

export async function createEvent(data: any) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const organizationId = user?.organizationId || FALLBACK_ORG

    const event = await prisma.event.create({
      data: {
        title: data.title,
        description: data.description,
        isPublic: data.isPublic || false,
        area: data.area || 'Geral',
        status: 'ACTIVE',
        organizationId,
        creatorId: userSession.id
      }
    })

    revalidatePath('/gamificacao')
    return { success: true, event }
  } catch (error) {
    console.error('Error creating event:', error)
    return { error: 'Falha ao criar evento' }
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

    revalidatePath('/gamificacao')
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
    // Apenas coordenadores ou supervisores (aqui poderíamos checar a role do usuário)
    await prisma.event.update({
      where: { id: eventId },
      data: { status: 'COMPLETED' }
    })

    revalidatePath('/gamificacao')
    return { success: true }
  } catch (error) {
    console.error('Error completing event:', error)
    return { error: 'Falha ao encerrar evento' }
  }
}
