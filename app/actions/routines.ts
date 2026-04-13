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

    const routines = await prisma.routine.findMany({
      where: {
        organizationId: user?.organizationId || 'cmnenuh3z0000s6at7vf62i7b'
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

export async function upsertRoutine(data: any) {
  const session = await auth()
  if (!session?.user) {
    console.error('[ROUTINES] Tentativa de acesso sem sessão')
    throw new Error('Não autorizado. Por favor, faça login novamente.')
  }

  console.log('[ROUTINES] Iniciando processamento para:', session.user.email)

  try {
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

    // 3. Operação de Banco
    const result = await prisma.$transaction(async (tx) => {
      if (validatedData.id && validatedData.id.length > 5) {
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

    revalidatePath('/rotinas')
    return { success: true, data: result }

  } catch (error: any) {
    console.error('[ROUTINES] Erro no upsertRoutine:', error)
    
    if (error instanceof z.ZodError) {
      const firstError = error.errors[0]
      const field = firstError.path.join('.')
      throw new Error(`Erro de validação (${field}): ${firstError.message}`)
    }

    if (error.code === 'P2003') {
      throw new Error('Erro de integridade: O responsável selecionado não existe ou não é válido.')
    }

    throw new Error(error.message || 'Erro interno ao processar rotina')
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
