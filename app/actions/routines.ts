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

    console.log(`[ROUTINES] Buscadas ${routines.length} rotinas do banco.`)
    return routines
  } catch (error) {
    console.error('[ROUTINES] Erro ao buscar rotinas:', error)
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

    // 0. Pré-processamento: Filtrar itens vazios
    const rawItems = Array.isArray(data.items) ? data.items : []
    const filteredItems = rawItems
      .map((item: any) => ({ description: (item.description || '').trim() }))
      .filter(item => item.description.length > 0)

    // 1. Validação Manual (Mais tolerante que o Zod para depuração)
    if (!data.title || data.title.length < 3) {
      return { success: false, error: 'O título deve ter pelo menos 3 caracteres.' }
    }
    if (!data.responsibleId) {
      return { success: false, error: 'O responsável é obrigatório.' }
    }
    if (filteredItems.length === 0) {
      return { success: false, error: 'A rotina deve ter pelo menos um item no checklist.' }
    }

    // 2. Contexto de Organização
    let organizationId = 'cmnenuh3z0000s6at7vf62i7b' // Default BJJA
    try {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { organizationId: true }
      })
      if (user?.organizationId) organizationId = user.organizationId
    } catch (e) {
      console.warn('[ROUTINES] Erro ao buscar org, usando default')
    }

    const routineData = {
      title: data.title,
      description: data.description || null,
      setor: data.setor || null,
      frequency: data.frequency || 'DAILY',
      interval: data.frequency === 'HOURLY' ? (parseInt(data.interval) || 1) : null,
      responsibleId: data.responsibleId,
      organizationId: organizationId,
    }

    console.log('[ROUTINES] Tentando salvar no Prisma:', JSON.stringify(routineData))

    // 3. Operação de Banco
    const result = await prisma.$transaction(async (tx) => {
      if (data.id && data.id.length > 5) {
        console.log('[ROUTINES] UPDATE ID:', data.id)
        await tx.checklistItem.deleteMany({ where: { routineId: data.id } })
        return await tx.routine.update({
          where: { id: data.id },
          data: {
            ...routineData,
            items: { create: filteredItems }
          }
        })
      } else {
        console.log('[ROUTINES] CREATE')
        return await tx.routine.create({
          data: {
            ...routineData,
            items: { create: filteredItems }
          }
        })
      }
    }, {
      timeout: 10000 // 10 segundos de timeout
    })

    console.log('[ROUTINES] Sucesso! Novo ID:', result.id)
    revalidatePath('/rotinas')
    return { success: true, id: result.id }

  } catch (error: any) {
    console.error('[ROUTINES] ERRO NO SERVIDOR:', error)
    return { success: false, error: `Erro no servidor: ${error.message || 'Erro desconhecido'}` }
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
