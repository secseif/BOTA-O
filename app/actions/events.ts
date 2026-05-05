'use server'

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { getServerSession } from "next-auth"
import { authOptions } from "@/app/api/auth/[...nextauth]/route"

export async function createEvent(data: {
  title: string,
  description?: string,
  isPublic: boolean,
  area?: string
}) {
  const session = await getServerSession(authOptions)
  if (!session?.user) throw new Error("Não autorizado")

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })
  
  if (!user) throw new Error("Usuário não encontrado")
export async function createEvent(data: {
  title: string,
  description?: string,
  isPublic: boolean,
  area?: string
}) {
  const session = await getServerSession(authOptions)
  if (!session?.user) throw new Error("Não autorizado")

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })
  if (!user) throw new Error("Usuário não encontrado")

  // ✅ Validação que provavelmente falta
  if (!user.organizationId) {
    throw new Error("Usuário não está vinculado a nenhuma organização")
  }

  const event = await prisma.event.create({
    data: {
      title: data.title,
      description: data.description,
      isPublic: data.isPublic,
      area: data.isPublic ? null : (data.area || user.area),
      organizationId: user.organizationId,
      creatorId: user.id,
      status: 'PENDING'
    }
  })

  revalidatePath('/gamificacao')
  return event
}
  const event = await prisma.event.create({
    data: {
      title: data.title,
      description: data.description,
      isPublic: data.isPublic,
      area: data.isPublic ? null : (data.area || user.area),
      organizationId: user.organizationId!,
      creatorId: user.id,
      status: 'PENDING'
    }
  })

  revalidatePath('/gamificacao')
  return event
}

export async function approveEvent(eventId: string) {
  const session = await getServerSession(authOptions)
  if (!session?.user) throw new Error("Não autorizado")

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })
  
  const allowedRoles = ['SUPERVISOR', 'COORDENADOR', 'COORDENACAO', 'DIRETOR', 'ADMIN']
  if (!user || !allowedRoles.includes(user.role)) {
    throw new Error("Apenas Supervisores ou Coordenadores podem aprovar eventos")
  }

  const event = await prisma.event.update({
    where: { id: eventId },
    data: {
      status: 'ACTIVE',
      approvedById: user.id
    }
  })

  revalidatePath('/gamificacao')
  return event
}

export async function getEvents(filters?: { status?: string }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return []

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })
  if (!user || !user.organizationId) return []

  return prisma.event.findMany({
    where: {
      organizationId: user.organizationId,
      status: filters?.status as any || undefined,
      OR: [
        { isPublic: true },
        { area: user.area }
      ]
    },
    include: {
      creator: { select: { name: true, image: true, area: true } },
      _count: { select: { actionPlans: true } },
      actionPlans: {
        select: {
          status: true
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  })
}

export async function joinEvent(eventId: string) {
  const session = await getServerSession(authOptions)
  if (!session?.user) throw new Error("Não autorizado")

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })
  if (!user) throw new Error("Usuário não encontrado")

  return prisma.eventParticipation.upsert({
    where: {
      eventId_userId: {
        eventId,
        userId: user.id
      }
    },
    create: {
      eventId,
      userId: user.id
    },
    update: {}
  })
}

export async function checkEventLock(eventId: string) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return null

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })
  if (!user) return null

  const participation = await prisma.eventParticipation.findUnique({
    where: {
      eventId_userId: {
        eventId,
        userId: user.id
      }
    }
  })

  return participation?.currentActionId || null
}

export async function endEvent(eventId: string) {
  const session = await getServerSession(authOptions)
  if (!session?.user) throw new Error("Não autorizado")

  const user = await prisma.user.findUnique({
    where: { email: session.user.email! }
  })

  const allowedRoles = ['SUPERVISOR', 'COORDENADOR', 'COORDENACAO', 'DIRETOR', 'ADMIN']
  if (!user || !allowedRoles.includes(user.role)) {
    throw new Error("Apenas gestores seniores podem encerrar eventos manualmente")
  }

  const event = await prisma.event.update({
    where: { id: eventId },
    data: {
      status: 'COMPLETED',
      updatedAt: new Date()
    }
  })

  revalidatePath('/gamificacao')
  return event
}
