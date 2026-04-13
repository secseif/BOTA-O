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
  interval: z.number().min(1).max(24).optional().nullable(),
  responsibleId: z.string().min(1, "O responsável é obrigatório"),
  items: z.array(z.object({
    description: z.string().min(1, "A descrição do item é obrigatória")
  })).min(1, "A rotina deve ter pelo menos um item")
})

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
        organizationId: user?.organizationId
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

export async function upsertRoutine(rawPath: any) {
  console.log('--- [STAFF] INÍCIO UPSERT ROUTINE ---')
  
  // 1. Autenticação
  const session = await auth()
  if (!session?.user) {
    throw new Error('Não autorizado. Por favor, faça login novamente.')
  }

  try {
    // 2. Validação de Dados com Zod
    const validatedData = RoutineSchema.parse(rawPath)
    console.log('Dados validados com sucesso')

    // 3. Recuperação do Contexto do Usuário (Organização)
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    // Fallback por e-mail se o ID da sessão não bater com o banco
    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      })
    }

    const organizationId = user?.organizationId || 'cmnenuh3z0000s6at7vf62i7b' // BJJA como fallback final
    console.log('Contexto de Organização:', organizationId)

    // 4. Preparação dos Dados para o Prisma
    const routineData = {
      title: validatedData.title,
      description: validatedData.description,
      setor: validatedData.setor,
      frequency: validatedData.frequency,
      interval: validatedData.frequency === 'HOURLY' ? validatedData.interval : null,
      responsibleId: validatedData.responsibleId,
      organizationId: organizationId,
    }

    // 5. Operação de Banco de Dados (Transação para garantir atomicidade)
    const result = await prisma.$transaction(async (tx) => {
      if (validatedData.id) {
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

    console.log('Operação concluída com sucesso:', result.id)
    revalidatePath('/rotinas')
    return { success: true, data: result }

  } catch (error: any) {
    console.error('--- [STAFF] ERRO NA OPERAÇÃO ---')
    
    if (error instanceof z.ZodError) {
      const firstError = error.errors[0].message
      throw new Error(`Validação: ${firstError}`)
    }

    // Erros específicos do Prisma
    if (error.code === 'P2003') {
      throw new Error('Erro de integridade: O responsável ou organização não existem no banco.')
    }

    console.error('Detalhes do erro:', error)
    throw new Error(`Falha no servidor: ${error.message || 'Erro interno'}`)
  } finally {
    console.log('--- [STAFF] FIM UPSERT ROUTINE ---')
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
