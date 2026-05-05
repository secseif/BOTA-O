'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { getLoggedBadgeUser } from './auth'
import { triggerPusherUpdate } from '@/lib/pusher-server'
import { supabase } from '@/lib/supabase'
import { getNextActionCode } from '@/lib/action-codes'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}
export async function getActionPlans() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    // Fallback robusto igual ao que você fez no getRoutines
    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b'

    return await prisma.actionPlan.findMany({
  where: {
    organizationId
  },
  orderBy: { createdAt: 'desc' },
  include: {
    who: {
      select: { name: true, image: true }
    },
    team: {
      select: { name: true }
    },
    leader: {
      select: { name: true }
    },
    event: {
      select: { title: true }
    }
  }
})
  } catch (error) {
    console.error('Error fetching plans:', error)
    return []
  }
}

export async function createActionPlan(data: any) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    // ⭐⭐⭐ ALTERADO: Usar a função SQL do Supabase em vez do Prisma local ⭐⭐⭐
    let code = null
    let codeError = null
    
    try {
      // Chamar a função SQL get_next_unique_code
      const { data: nextCode, error: rpcError } = await supabase
        .rpc('get_next_unique_code')
      
      if (rpcError) {
        console.error('❌ Erro ao gerar código único via Supabase:', rpcError)
        codeError = rpcError
      } else {
        code = nextCode
        console.log(`✅ Código único gerado via Supabase: ${code}`)
      }
    } catch (genError) {
      console.error('❌ Exceção ao gerar código:', genError)
      codeError = genError
    }
    
    // Fallback: se falhar a geração do código, criar um código temporário baseado em timestamp
    if (codeError || !code) {
      console.warn('⚠️ Usando código de fallback devido ao erro:', codeError)
      code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
    }

    const plan = await prisma.actionPlan.create({
      data: {
        what: data.what,
        why: data.why,
        where: data.where,
        when: new Date(data.when),
        how: data.how,
        category: data.category || 'Geral',
        status: data.status || 'ABERTA',
        prioritySLA: data.prioritySLA || (data.priority === 'URGENTE' ? 'URGENTE_24H' : 'MEDIO_15D'),
        difficulty: data.difficulty || 'media',
        priority: data.priority || 'media',
        risk: data.risk || 'adequacao',
        whoId: data.whoId || userSession.id!,
        teamId: data.teamId || null,
        eventId: data.eventId || null,
        leaderId: userSession.id!,
        participants: data.participants || [],
        attachments: data.attachments || [],
        organizationId: user?.organizationId,
        completedAt: data.status === 'CONCLUIDA' ? new Date() : null,
        code // ⭐ Usar o código gerado via Supabase
      }
    })
    
    // Opcional: Registrar código usado para auditoria (se a tabela existir)
    try {
      await supabase
        .from('used_codes')
        .insert({
          code: code,
          source: 'WEB',
          action_id: plan.id,
          used_at: new Date().toISOString()
        })
        .catch(e => console.error('Erro ao registrar código usado:', e))
    } catch (auditError) {
      console.error('Erro de auditoria (não crítico):', auditError)
    }
    
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'new-action', { 
      what: plan.what,
      code: code,
      timestamp: new Date().toISOString()
    })
    return { success: true, plan }
  } catch (error) {
    console.error('Error creating plan:', error)
    return { error: 'Falha ao criar plano' }
  }
}

export async function updateActionPlan(id: string, data: any) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const oldPlan = await prisma.actionPlan.findUnique({ where: { id } })
    if (!oldPlan) throw new Error('Plano não encontrado')

    const updateData: any = {}
    if (data.eventId !== undefined) updateData.eventId = data.eventId
    if (data.what !== undefined) updateData.what = data.what
    if (data.why !== undefined) updateData.why = data.why
    if (data.where !== undefined) updateData.where = data.where
    if (data.when !== undefined) updateData.when = new Date(data.when)
    if (data.how !== undefined) updateData.how = data.how
    if (data.category !== undefined) updateData.category = data.category
    if (data.status !== undefined) updateData.status = data.status
    if (data.prioritySLA !== undefined) updateData.prioritySLA = data.prioritySLA
    if (data.difficulty !== undefined) updateData.difficulty = data.difficulty
    if (data.priority !== undefined) updateData.priority = data.priority
    if (data.risk !== undefined) updateData.risk = data.risk
    if (data.whoId !== undefined) updateData.whoId = data.whoId
    if (data.teamId !== undefined) updateData.teamId = data.teamId
    if (data.participants !== undefined) updateData.participants = data.participants
    if (data.attachments !== undefined) updateData.attachments = data.attachments

    // Lógica de completedAt e Event Lock
    if (data.status !== undefined) {
      const uId = userSession.id

      // 1. Check for Event Lock if starting an action
      if (data.status === 'EM_ANDAMENTO' && oldPlan.status !== 'EM_ANDAMENTO' && oldPlan.eventId) {
        const participation = await prisma.eventParticipation.findUnique({
          where: { eventId_userId: { eventId: oldPlan.eventId, userId: uId } }
        })
        
        if (participation?.currentActionId && participation.currentActionId !== id) {
          throw new Error('Você já possui uma ação em andamento para este evento. Conclua-a primeiro.')
        }

        // Lock the user to this action for this event
        await prisma.eventParticipation.upsert({
          where: { eventId_userId: { eventId: oldPlan.eventId, userId: uId } },
          create: { eventId: oldPlan.eventId, userId: uId, currentActionId: id },
          update: { currentActionId: id }
        })
      }

      // 2. Logic for completedAt and Lock Release
      if (data.status === 'CONCLUIDA' && oldPlan.status !== 'CONCLUIDA') {
        updateData.completedAt = new Date()
        
        // Release the lock if concluded
        if (oldPlan.eventId) {
          await prisma.eventParticipation.updateMany({
            where: { eventId: oldPlan.eventId, userId: uId, currentActionId: id },
            data: { currentActionId: null }
          })
        }
      } else if (data.status !== 'CONCLUIDA') {
        updateData.completedAt = null
      }
    }

    const plan = await prisma.actionPlan.update({
      where: { id },
      data: updateData
    })

    // 3. Check if Event is fully completed
    if (data.status === 'CONCLUIDA' && plan.eventId) {
      const remainingActions = await prisma.actionPlan.count({
        where: { eventId: plan.eventId, status: { not: 'CONCLUIDA' } }
      })
      if (remainingActions === 0) {
        await prisma.event.update({
          where: { id: plan.eventId },
          data: { status: 'COMPLETED' }
        })
      }
    }

    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'action-updated', { id: plan.id, status: plan.status })
    return { success: true, plan }
  } catch (error) {
    console.error('Error updating plan:', error)
    return { error: 'Falha ao atualizar plano' }
  }
}

export async function deleteActionPlan(id: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    await prisma.actionPlan.delete({ where: { id } })
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'action-deleted', { id })
    return { success: true }
  } catch (error) {
    console.error('Error deleting plan:', error)
    return { error: 'Falha ao excluir plano' }
  }
}

export async function getAvailableActions() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    return await prisma.actionPlan.findMany({
      where: {
        organizationId: user?.organizationId,
        OR: [
          { teamId: null },
          { teamId: "" }
        ],
        status: { not: 'CONCLUIDA' }
      },
      select: {
        id: true,
        what: true,
        category: true,
        prioritySLA: true
      },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    console.error('Error fetching available actions:', error)
    return []
  }
}

export async function assignActionToTeam(actionId: string, teamId: string | null) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    await prisma.actionPlan.update({
      where: { id: actionId },
      data: { teamId }
    })
    revalidatePath('/equipe')
    revalidatePath('/planos-5w1h')
    return { success: true }
  } catch (error) {
    console.error('Error assigning action to team:', error)
    return { error: 'Falha ao vincular ação' }
  }
}
'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { getLoggedBadgeUser } from './auth'
import { triggerPusherUpdate } from '@/lib/pusher-server'
import { supabase } from '@/lib/supabase'
import { getNextActionCode } from '@/lib/action-codes'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}
export async function getActionPlans() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    // Fallback robusto igual ao que você fez no getRoutines
    const organizationId = (user?.organizationId && user.organizationId.length > 5)
      ? user.organizationId
      : 'cmnenuh3z0000s6at7vf62i7b'

    return await prisma.actionPlan.findMany({
  where: {
    organizationId
  },
  orderBy: { createdAt: 'desc' },
  include: {
    who: {
      select: { name: true, image: true }
    },
    team: {
      select: { name: true }
    },
    leader: {
      select: { name: true }
    },
    event: {
      select: { title: true }
    }
  }
})
  } catch (error) {
    console.error('Error fetching plans:', error)
    return []
  }
}

export async function createActionPlan(data: any) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    // ⭐⭐⭐ ALTERADO: Usar a função SQL do Supabase em vez do Prisma local ⭐⭐⭐
    let code = null
    let codeError = null
    
    try {
      // Chamar a função SQL get_next_unique_code
      const { data: nextCode, error: rpcError } = await supabase
        .rpc('get_next_unique_code')
      
      if (rpcError) {
        console.error('❌ Erro ao gerar código único via Supabase:', rpcError)
        codeError = rpcError
      } else {
        code = nextCode
        console.log(`✅ Código único gerado via Supabase: ${code}`)
      }
    } catch (genError) {
      console.error('❌ Exceção ao gerar código:', genError)
      codeError = genError
    }
    
    // Fallback: se falhar a geração do código, criar um código temporário baseado em timestamp
    if (codeError || !code) {
      console.warn('⚠️ Usando código de fallback devido ao erro:', codeError)
      code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
    }

    const plan = await prisma.actionPlan.create({
      data: {
        what: data.what,
        why: data.why,
        where: data.where,
        when: new Date(data.when),
        how: data.how,
        category: data.category || 'Geral',
        status: data.status || 'ABERTA',
        prioritySLA: data.prioritySLA || (data.priority === 'URGENTE' ? 'URGENTE_24H' : 'MEDIO_15D'),
        difficulty: data.difficulty || 'media',
        priority: data.priority || 'media',
        risk: data.risk || 'adequacao',
        whoId: data.whoId || userSession.id!,
        teamId: data.teamId || null,
        eventId: data.eventId || null,
        leaderId: userSession.id!,
        participants: data.participants || [],
        attachments: data.attachments || [],
        organizationId: user?.organizationId,
        completedAt: data.status === 'CONCLUIDA' ? new Date() : null,
        code // ⭐ Usar o código gerado via Supabase
      }
    })
    
    // Opcional: Registrar código usado para auditoria (se a tabela existir)
    try {
      await supabase
        .from('used_codes')
        .insert({
          code: code,
          source: 'WEB',
          action_id: plan.id,
          used_at: new Date().toISOString()
        })
        .catch(e => console.error('Erro ao registrar código usado:', e))
    } catch (auditError) {
      console.error('Erro de auditoria (não crítico):', auditError)
    }
    
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'new-action', { 
      what: plan.what,
      code: code,
      timestamp: new Date().toISOString()
    })
    return { success: true, plan }
  } catch (error) {
    console.error('Error creating plan:', error)
    return { error: 'Falha ao criar plano' }
  }
}

export async function updateActionPlan(id: string, data: any) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    const oldPlan = await prisma.actionPlan.findUnique({ where: { id } })
    if (!oldPlan) throw new Error('Plano não encontrado')

    const updateData: any = {}
    if (data.eventId !== undefined) updateData.eventId = data.eventId
    if (data.what !== undefined) updateData.what = data.what
    if (data.why !== undefined) updateData.why = data.why
    if (data.where !== undefined) updateData.where = data.where
    if (data.when !== undefined) updateData.when = new Date(data.when)
    if (data.how !== undefined) updateData.how = data.how
    if (data.category !== undefined) updateData.category = data.category
    if (data.status !== undefined) updateData.status = data.status
    if (data.prioritySLA !== undefined) updateData.prioritySLA = data.prioritySLA
    if (data.difficulty !== undefined) updateData.difficulty = data.difficulty
    if (data.priority !== undefined) updateData.priority = data.priority
    if (data.risk !== undefined) updateData.risk = data.risk
    if (data.whoId !== undefined) updateData.whoId = data.whoId
    if (data.teamId !== undefined) updateData.teamId = data.teamId
    if (data.participants !== undefined) updateData.participants = data.participants
    if (data.attachments !== undefined) updateData.attachments = data.attachments

    // Lógica de completedAt e Event Lock
    if (data.status !== undefined) {
      const uId = userSession.id

      // 1. Check for Event Lock if starting an action
      if (data.status === 'EM_ANDAMENTO' && oldPlan.status !== 'EM_ANDAMENTO' && oldPlan.eventId) {
        const participation = await prisma.eventParticipation.findUnique({
          where: { eventId_userId: { eventId: oldPlan.eventId, userId: uId } }
        })
        
        if (participation?.currentActionId && participation.currentActionId !== id) {
          throw new Error('Você já possui uma ação em andamento para este evento. Conclua-a primeiro.')
        }

        // Lock the user to this action for this event
        await prisma.eventParticipation.upsert({
          where: { eventId_userId: { eventId: oldPlan.eventId, userId: uId } },
          create: { eventId: oldPlan.eventId, userId: uId, currentActionId: id },
          update: { currentActionId: id }
        })
      }

      // 2. Logic for completedAt and Lock Release
      if (data.status === 'CONCLUIDA' && oldPlan.status !== 'CONCLUIDA') {
        updateData.completedAt = new Date()
        
        // Release the lock if concluded
        if (oldPlan.eventId) {
          await prisma.eventParticipation.updateMany({
            where: { eventId: oldPlan.eventId, userId: uId, currentActionId: id },
            data: { currentActionId: null }
          })
        }
      } else if (data.status !== 'CONCLUIDA') {
        updateData.completedAt = null
      }
    }

    const plan = await prisma.actionPlan.update({
      where: { id },
      data: updateData
    })

    // 3. Check if Event is fully completed
    if (data.status === 'CONCLUIDA' && plan.eventId) {
      const remainingActions = await prisma.actionPlan.count({
        where: { eventId: plan.eventId, status: { not: 'CONCLUIDA' } }
      })
      if (remainingActions === 0) {
        await prisma.event.update({
          where: { id: plan.eventId },
          data: { status: 'COMPLETED' }
        })
      }
    }

    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'action-updated', { id: plan.id, status: plan.status })
    return { success: true, plan }
  } catch (error) {
    console.error('Error updating plan:', error)
    return { error: 'Falha ao atualizar plano' }
  }
}

export async function deleteActionPlan(id: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    await prisma.actionPlan.delete({ where: { id } })
    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'action-deleted', { id })
    return { success: true }
  } catch (error) {
    console.error('Error deleting plan:', error)
    return { error: 'Falha ao excluir plano' }
  }
}

export async function getAvailableActions() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    return await prisma.actionPlan.findMany({
      where: {
        organizationId: user?.organizationId,
        OR: [
          { teamId: null },
          { teamId: "" }
        ],
        status: { not: 'CONCLUIDA' }
      },
      select: {
        id: true,
        what: true,
        category: true,
        prioritySLA: true
      },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    console.error('Error fetching available actions:', error)
    return []
  }
}

export async function assignActionToTeam(actionId: string, teamId: string | null) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    await prisma.actionPlan.update({
      where: { id: actionId },
      data: { teamId }
    })
    revalidatePath('/equipe')
    revalidatePath('/planos-5w1h')
    return { success: true }
  } catch (error) {
    console.error('Error assigning action to team:', error)
    return { error: 'Falha ao vincular ação' }
  }
}
