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

  if (!organizationId) {
    console.warn('[ROUTINES] No organizationId found for session')
    return []
  }

  try {
    const routines = await prisma.routine.findMany({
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

    console.log(`[ROUTINES] Buscadas ${routines.length} rotinas do banco.`)
    return routines
  } catch (error) {
    console.error('[ROUTINES] Erro ao buscar rotinas:', error)
    return []
  }
}

export async function upsertRoutine(data: any) {
  // Log imediato para saber se a action foi chamada
  console.log('>>> [ROUTINES] ACTION CHAMADA <<<')
  console.log('Dados recebidos:', JSON.stringify(data))
  
  try {
    // Tentar obter sessão, mas não travar se falhar (apenas para teste)
    let session;
    try {
      session = await auth()
      console.log('Sessão:', session?.user?.id || 'Sem usuário')
    } catch (e) {
      console.warn('Erro ao obter sessão:', e)
    }

    // 0. Limpeza de dados
    const title = (data.title || '').trim()
    const responsibleId = data.responsibleId
    const rawItems = Array.isArray(data.items) ? data.items : []
    const items = rawItems
      .map((it: any) => ({ description: (it.description || '').trim() }))
      .filter(it => it.description.length > 0)

    // 1. Validação básica
    if (title.length < 3) return { success: false, error: 'Título muito curto' }
    if (!responsibleId) return { success: false, error: 'Responsável não selecionado' }
    if (items.length === 0) return { success: false, error: 'Checklist vazio' }

    // 2. Organização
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

    console.log('Dados para o Prisma:', JSON.stringify(routineData))

    // 3. Execução direta (sem transaction para suportar Supabase Pooler 6543)
    let result;
    if (data.id && data.id.length > 5) {
      await prisma.checklistItem.deleteMany({ where: { routineId: data.id } })
      result = await prisma.routine.update({
        where: { id: data.id },
        data: {
          title: routineData.title,
          description: routineData.description,
          setor: routineData.setor,
          frequency: routineData.frequency as any,
          interval: routineData.interval,
          responsibleId: routineData.responsibleId,
          organizationId: routineData.organizationId,
          items: {
            create: items
          }
        }
      })
    } else {
      result = await prisma.routine.create({
        data: {
          title: routineData.title,
          description: routineData.description,
          setor: routineData.setor,
          frequency: routineData.frequency as any,
          interval: routineData.interval,
          responsibleId: routineData.responsibleId,
          organizationId: routineData.organizationId,
          items: {
            create: items
          }
        }
      })
    }

    console.log('Sucesso! ID:', result.id)
    
    // Revalidação segura
    try {
      revalidatePath('/rotinas')
    } catch (e) {
      console.warn('Erro ao revalidar path:', e)
    }

    return { success: true, id: result.id }

  } catch (error: any) {
    console.error('ERRO NA ACTION:', error)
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
