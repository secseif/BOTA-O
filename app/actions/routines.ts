'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { Frequency } from '@prisma/client'

export async function getRoutines() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const routines = await prisma.routine.findMany({
      where: {
        responsible: {
          organizationId: user?.organizationId
        }
      },
      include: {
        responsible: true,
        items: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    return routines
  } catch (error) {
    console.error('Error fetching routines:', error)
    return []
  }
}

export async function upsertRoutine(data: {
  id?: string
  title: string
  frequency: Frequency
  interval?: number
  responsibleId: string
  items: { description: string }[]
}) {
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    const routineData = {
      title: data.title,
      frequency: data.frequency,
      interval: data.frequency === 'HOURLY' ? data.interval : null,
      responsibleId: data.responsibleId,
      items: {
        deleteMany: data.id ? {} : undefined,
        create: data.items.map(i => ({ description: i.description }))
      }
    }

    if (data.id) {
      const routine = await prisma.routine.update({
        where: { id: data.id },
        data: routineData
      })
      revalidatePath('/rotinas')
      return routine
    } else {
      const routine = await prisma.routine.create({
        data: routineData
      })
      revalidatePath('/rotinas')
      return routine
    }
  } catch (error: any) {
    console.error('Detailed error in upsertRoutine:', error)
    throw new Error(error.message || 'Erro ao salvar rotina no banco de dados')
  }
}

export async function deleteRoutine(id: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')

  try {
    await prisma.routine.delete({
      where: { id }
    })
    revalidatePath('/rotinas')
  } catch (error) {
    console.error('Error deleting routine:', error)
    throw error
  }
}
