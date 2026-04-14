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
  console.log('[ROUTINES] Action iniciada - Dados brutos:', JSON.stringify(data))
  
  try {
    const session = await auth()
    console.log('[ROUTINES] Sessão detectada:', session?.user ? `ID: ${session.user.id}, Email: ${session.user.email}` : 'NENHUMA SESSÃO')
    
    if (!session?.user) {
      return { success: false, error: 'Não autorizado. Por favor, faça login novamente.' }
    }

    // 0. Pré-processamento: Filtrar itens vazios antes da validação para evitar erro do Zod
    const rawItems = Array.isArray(data.items) ? data.items : []
    const filteredItems = rawItems
      .map((item: any) => ({ description: (item.description || '').trim() }))
      .filter(item => item.description.length > 0)

    // Se não houver itens válidos, deixamos o original para o Zod mostrar o erro amigável
    const dataToValidate = {
      ...data,
      items: filteredItems.length > 0 ? filteredItems : data.items
    }

    // 1. Validação de Dados
    let validatedData;
    try {
      validatedData = RoutineSchema.parse(dataToValidate)
    } catch (e: any) {
      console.error('[ROUTINES] Falha na validação Zod:', e.errors)
      return { success: false, error: `Erro de validação: ${e.errors[0].message}` }
    }

    // 2. Contexto de Organização (Simplificado para depuração)
    let organizationId = 'cmnenuh3z0000s6at7vf62i7b' // Default BJJA
    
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

      if (user?.organizationId && user.organizationId.length > 5) {
        organizationId = user.organizationId
      }
    } catch (e) {
      console.warn('[ROUTINES] Erro ao buscar organização do usuário, usando fallback:', e)
    }

    console.log('[ROUTINES] Usando OrganizationID:', organizationId)

    const routineData = {
      title: validatedData.title,
      description: validatedData.description || null,
      setor: validatedData.setor || null,
      frequency: validatedData.frequency,
      interval: validatedData.frequency === 'HOURLY' ? (validatedData.interval || 1) : null,
      responsibleId: validatedData.responsibleId,
      organizationId: organizationId,
    }

    console.log('[ROUTINES] Dados preparados para o Prisma:', JSON.stringify(routineData))

    // 3. Operação de Banco
    const result = await prisma.$transaction(async (tx) => {
      if (validatedData.id && validatedData.id.length > 5) {
        console.log('[ROUTINES] Executando UPDATE para ID:', validatedData.id)
        await tx.checklistItem.deleteMany({
          where: { routineId: validatedData.id }
        })

        return await tx.routine.update({
          where: { id: validatedData.id },
          data: {
            ...routineData,
            items: {
              create: validatedData.items // Já estão validados e limpos
            }
          }
        })
      } else {
        console.log('[ROUTINES] Executando CREATE')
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

    console.log('[ROUTINES] Operação concluída com sucesso. ID:', result.id)
    // revalidatePath('/rotinas')
    return { success: true, id: result.id }

  } catch (error: any) {
    console.error('[ROUTINES] ERRO CRÍTICO NO SERVIDOR:', error)
    
    let msg = error.message || 'Erro interno no servidor'
    if (error.code === 'P2003') {
      msg = 'Erro de integridade: O responsável selecionado não existe ou há um problema com a organização no banco de dados.'
    } else if (error.code) {
      msg = `Erro de Banco (${error.code}): ${error.message}`
    }

    return { success: false, error: msg }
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
