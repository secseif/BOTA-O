'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { Frequency } from '@prisma/client'
import { z } from 'zod'
import { getCurrentOrgId } from '@/lib/utils-server'

// Schema de validação Zod para maior segurança e integridade
const RoutineSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(3, "O título deve ter pelo menos 3 caracteres"),
  description: z.string().optional().nullable(),
  setor: z.string().optional().nullable(),
  frequency: z.nativeEnum(Frequency),
  interval: z.coerce.number().min(1).max(24).optional().nullable(),
  responsibleId: z.string().min(1, "O responsável é obrigatório"),
  items: z.array(z.object({
    description: z.string().min(1, "A descrição do item é obrigatória")
  })).min(1, "A rotina deve ter pelo menos um item")
})

export async function getRoutines() {
  const organizationId = await getCurrentOrgId()

  if (!organizationId) return []

  try {
    return await prisma.routine.findMany({
      where: {
        organizationId: organizationId
      },
      include: {
        responsible: true,
        items: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
  } catch (error) {
    console.error('Error fetching routines:', error)
    return []
  }
}

export async function upsertRoutine(data: any) {
  try {
    // 1. Validation
    const title = (data.title || '').trim()
    const responsibleId = data.responsibleId
    const rawItems = Array.isArray(data.items) ? data.items : []
    const items = rawItems
      .map((it: any) => ({ description: (it.description || '').trim() }))
      .filter(it => it.description.length > 0)

    if (title.length < 3) return { success: false, error: 'Título muito curto' }
    if (!responsibleId) return { success: false, error: 'Responsável não selecionado' }
    if (items.length === 0) return { success: false, error: 'Checklist vazio' }

    // 2. Organization
    const organizationId = await getCurrentOrgId()
    if (!organizationId) return { success: false, error: 'Organização não identificada' }

    const routineData = {
      title,
      description: data.description || null,
      setor: data.setor || null,
      frequency: data.frequency || 'DAILY',
      interval: data.frequency === 'HOURLY' ? (Number(data.interval) || 1) : null,
      responsibleId,
      organizationId,
    }

    // 3. Execution
    const result = await prisma.$transaction(async (tx) => {
      if (data.id && data.id.length > 5) {
        await tx.checklistItem.deleteMany({ where: { routineId: data.id } })
        return await tx.routine.update({
          where: { id: data.id },
          data: {
            ...routineData,
            frequency: routineData.frequency as any,
            items: { create: items }
          }
        })
      } else {
        return await tx.routine.create({
          data: {
            ...routineData,
            frequency: routineData.frequency as any,
            items: { create: items }
          }
        })
      }
    })

    revalidatePath('/rotinas')
    return { success: true, id: result.id }
  } catch (error: any) {
    console.error('Error in upsertRoutine action:', error)
    return { 
      success: false, 
      error: `Erro no servidor: ${error.message || 'Erro desconhecido'}` 
    }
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
