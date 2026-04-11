'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'

export async function getRoutines() {
  const session = await auth()
  if (!session?.user) return []
  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })
    return await prisma.routine.findMany({
      where: { responsible: { organizationId: user?.organizationId } },
      include: { responsible: true, items: true },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    return []
  }
}

export async function upsertRoutine(data: any) {
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    const itemsData = data.items.map((i: any) => ({
      description: i.description
    }))

    const routineData = {
      title: data.title,
      frequency: data.frequency,
      interval: data.frequency === 'HOURLY' ? data.interval : null,
      responsibleId: data.responsibleId,
      items: {
        deleteMany: data.id ? {} : undefined,
        create: itemsData
      }
    }

    if (data.id) {
      await prisma.routine.update({ where: { id: data.id }, data: routineData })
    } else {
      await prisma.routine.create({ data: routineData })
    }
    revalidatePath('/rotinas')
  } catch (error: any) {
    console.error('Erro:', error)
    throw new Error(error.message || 'Erro ao salvar rotina')
  }
}

export async function deleteRoutine(id: string) {
  await prisma.routine.delete({ where: { id } })
  revalidatePath('/rotinas')
}
