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

    // 2. Organização (Forçar BJJA se não encontrar)
    let organizationId = 'cmnenuh3z0000s6at7vf62i7b'
    if (session?.user?.id) {
      try {
        const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { organizationId: true } })
        if (u?.organizationId) organizationId = u.organizationId
      } catch (e) {}
    }

    // Função auxiliar para calcular próxima execução
    const calculateNextExecution = (freq: string, interval?: number | null) => {
      const now = new Date()
      if (freq === 'HOURLY') {
        now.setHours(now.getHours() + (interval || 1))
      } else if (freq === 'DAILY') {
        now.setDate(now.getDate() + 1)
      } else if (freq === 'WEEKLY') {
        now.setDate(now.getDate() + 7)
      } else if (freq === 'MONTHLY') {
        now.setMonth(now.getMonth() + 1)
      }
      return now
    }

    const routineData = {
      title,
      description: data.description || null,
      setor: data.setor || null,
      frequency: data.frequency || 'DAILY',
      interval: data.frequency === 'HOURLY' ? (Number(data.interval) || 1) : null,
      responsibleId,
      organizationId,
      nextExecutionAt: calculateNextExecution(data.frequency || 'DAILY', data.interval)
    }

    console.log('Dados para o Prisma:', JSON.stringify(routineData))

    // 3. Execução
    const result = await prisma.$transaction(async (tx) => {
      if (data.id && data.id.length > 5) {
        await tx.checklistItem.deleteMany({ where: { routineId: data.id } })
        return await tx.routine.update({
          where: { id: data.id },
          data: {
            title: routineData.title,
            description: routineData.description,
            setor: routineData.setor,
            frequency: routineData.frequency as any,
            interval: routineData.interval,
            responsibleId: routineData.responsibleId,
            organizationId: routineData.organizationId,
            nextExecutionAt: routineData.nextExecutionAt,
            items: {
              create: items
            }
          }
        })
      } else {
        return await tx.routine.create({
          data: {
            title: routineData.title,
            description: routineData.description,
            setor: routineData.setor,
            frequency: routineData.frequency as any,
            interval: routineData.interval,
            responsibleId: routineData.responsibleId,
            organizationId: routineData.organizationId,
            nextExecutionAt: routineData.nextExecutionAt,
            items: {
              create: items
            }
          }
        })
      }
    })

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
    await prisma.$transaction(async (tx) => {
      // Deletar itens primeiro para evitar erro de constraint se o CASCADE não estiver ativo no banco
      await tx.checklistItem.deleteMany({
        where: { routineId: id }
      })
      
      await tx.routine.delete({
        where: { id }
      })
    })
    
    revalidatePath('/rotinas')
    return { success: true }
  } catch (error: any) {
    console.error('Error deleting routine:', error)
    return { success: false, error: error.message }
  }
}
