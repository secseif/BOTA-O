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

export async function upsertRoutine(rawPath: any) {
  console.log('--- [STAFF] INÍCIO UPSERT ROUTINE ---')
  console.log('Dados brutos recebidos:', JSON.stringify(rawPath))
  
  // 1. Autenticação
  const session = await auth()
  if (!session?.user) {
    console.error('Erro: Sessão não encontrada')
    throw new Error('Não autorizado. Por favor, faça login novamente.')
  }

  try {
    // 2. Validação de Dados com Zod
    const validatedData = RoutineSchema.parse(rawPath)
    console.log('Dados validados com sucesso:', JSON.stringify(validatedData))

    // 3. Recuperação do Contexto do Usuário (Organização)
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    // Fallback por e-mail se o ID da sessão não bater com o banco
    if (!user && session.user.email) {
      console.log('Usuário não encontrado por ID, tentando por e-mail:', session.user.email)
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      })
    }

    const organizationId = user?.organizationId || 'cmnenuh3z0000s6at7vf62i7b'

    const routineData = {
      title: validatedData.title,
      description: validatedData.description || null,
      setor: validatedData.setor || null,
      frequency: validatedData.frequency,
      interval: validatedData.frequency === 'HOURLY' ? validatedData.interval : null,
      responsibleId: validatedData.responsibleId,
      organizationId: organizationId,
    }

    const result = await prisma.$transaction(async (tx) => {
      if (validatedData.id) {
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
    console.error('Erro ao salvar rotina:', error)
    
    if (error instanceof z.ZodError) {
      throw new Error(`Validação: ${error.errors[0].message}`)
    }

    if (error.code === 'P2003') {
      throw new Error('Erro de integridade: O responsável ou organização não existem no banco.')
    }

    throw new Error(error.message || 'Erro interno ao salvar rotina')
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
