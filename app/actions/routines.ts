'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { Frequency } from '@prisma/client'
import { z } from 'zod'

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
  const session = await auth()
  if (!session?.user) return []

  try {
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      })
    }

    // Fallback robusto para organização
    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b'

    const routines = await prisma.routine.findMany({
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

export async function upsertRoutine(data: any) {
  try {
    const session = await auth()
    if (!session?.user) {
      return { success: false, error: 'Não autorizado. Por favor, faça login novamente.' }
    }

    // 1. Validação de Dados
    const validatedData = RoutineSchema.parse(data)

    // 2. Contexto de Organização
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      })
    }

    // Fallback robusto para organização
    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b'

    const routineData = {
      title: validatedData.title,
      description: validatedData.description || null,
      setor: validatedData.setor || null,
      frequency: validatedData.frequency,
      interval: validatedData.frequency === 'HOURLY' ? validatedData.interval : null,
      responsibleId: validatedData.responsibleId,
      organizationId: organizationId,
    }

    console.log('[ROUTINES] Tentando salvar dados:', JSON.stringify(routineData))

    // 3. Operação de Banco
    const result = await prisma.$transaction(async (tx) => {
      if (validatedData.id && validatedData.id.length > 5) {
        console.log('[ROUTINES] Modo: UPDATE, ID:', validatedData.id)
        // Update
        await tx.checklistItem.deleteMany({
          where: { routineId: validatedData.id }
        })

        return await tx.routine.update({
          where: { id: validatedData.id },
          data: {
            ...routineData,
            items: {
              create: validatedData.items
            }
          }
        })
      } else {
        console.log('[ROUTINES] Modo: CREATE')
        // Create
        return await tx.routine.create({
          data: {
            ...routineData,
            items: {
              create: validatedData.items
            }
          }
        })
      }
    })

    console.log('[ROUTINES] Sucesso! ID gerado:', result.id)
    revalidatePath('/rotinas')
    return { success: true, id: result.id }

  } catch (error: any) {
    console.error('[ROUTINES] Erro crítico no upsertRoutine:', error)
    
    if (error instanceof z.ZodError) {
      return { success: false, error: `Erro de validação: ${error.errors[0].message}` }
    }

    if (error.code === 'P2003') {
      return { success: false, error: 'Erro de integridade: O responsável selecionado não existe.' }
    }

    return { success: false, error: error.message || 'Erro interno no servidor' }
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
