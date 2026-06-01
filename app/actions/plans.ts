'use server';

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { getLoggedBadgeUser } from './auth'
import { triggerPusherUpdate } from '@/lib/pusher-server'
import { supabase } from '@/lib/supabase'
import { sendEmail } from '@/lib/email'


async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

function resolveOrg(orgId?: string | null): string {
  return (orgId && orgId.length > 5) ? orgId : 'cmnenuh3z0000s6at7vf62i7b'
}

export async function getActionPlans() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    const organizationId = resolveOrg(user?.organizationId)

    return await prisma.actionPlan.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        who: { select: { name: true, image: true } },
        team: { select: { name: true } },
        leader: { select: { name: true, image: true } },
        event: { select: { title: true } }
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

    const organizationId = resolveOrg(user?.organizationId)

    let code: string | null = null
    let codeError = null

    try {
      const { data: nextCode, error: rpcError } = await supabase.rpc('get_next_unique_code')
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
        startDate: data.startDate ? new Date(data.startDate) : new Date(),
        whoId: data.whoId || userSession.id!,
        teamId: data.teamId || null,
        leaderId: data.leaderId || userSession.id!,
        participants: data.participants || [],
        attachments: data.attachments || [],
        organizationId,
        completedAt: data.status === 'CONCLUIDA' ? new Date() : null,
        code,
        eventId: data.eventId || null  // ← Mantém o vínculo com evento se existir
      }
    })

    try {
      await supabase
        .from('used_codes')
        .insert({ code, source: 'WEB', action_id: plan.id, used_at: new Date().toISOString() })
    } catch (auditError) {
      console.error('Erro de auditoria (não crítico):', auditError)
    }

    revalidatePath('/planos-5w1h')
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'new-action', {
      what: plan.what,
      code,
      timestamp: new Date().toISOString()
    })

    // Enviar e-mail de notificação para o responsável
    try {
      const executor = await prisma.user.findUnique({
        where: { id: plan.whoId },
        select: { name: true, email: true }
      })

      if (executor?.email) {
        let leaderName = 'Sistema'
        const leader = await prisma.user.findUnique({
          where: { id: plan.leaderId },
          select: { name: true }
        })
        if (leader?.name) {
          leaderName = leader.name
        }

        const formattedDate = plan.when ? new Date(plan.when).toLocaleDateString('pt-BR') : 'Sem prazo'
        console.log(`[EMAIL] Preparando e-mail para ${executor.name} (${executor.email})`)

        await sendEmail({
          to: executor.email,
          subject: `🚨 Novo Plano de Ação Atribuído: ${plan.what}`,
          html: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f1115; color: #f3f4f6; padding: 40px 20px; text-align: left; max-width: 600px; margin: 0 auto; border-radius: 12px; border: 1px solid #1f2937;">
  <div style="border-bottom: 1px solid #1f2937; padding-bottom: 20px; margin-bottom: 30px; text-align: center;">
    <h1 style="color: #6366f1; font-size: 24px; font-weight: 800; letter-spacing: -0.025em; margin: 0;">PLANO DE AÇÃO 5W2H</h1>
    <p style="color: #9ca3af; font-size: 13px; font-family: monospace; margin: 5px 0 0 0;">CÓDIGO: ${plan.code || 'N/A'}</p>
  </div>
  
  <div style="padding: 0 10px;">
    <h2 style="color: #ffffff; font-size: 18px; font-weight: 700; margin-top: 0; margin-bottom: 12px;">Olá, ${executor.name || 'Colaborador'}!</h2>
    <p style="color: #9ca3af; font-size: 14px; line-height: 1.6; margin-bottom: 24px;">
      Um novo plano de ação foi registrado sob sua responsabilidade na nossa plataforma de melhoria contínua.
    </p>

    <div style="background-color: #161a22; border-radius: 8px; padding: 20px; margin-bottom: 24px; border: 1px solid #1e2430;">
      <h3 style="color: #818cf8; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700; margin-top: 0; margin-bottom: 15px;">Detalhes do Plano de Ação</h3>
      
      <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr style="border-bottom: 1px solid #242c3d;">
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600; width: 30%;">O que? (What)</td>
          <td style="padding: 10px 0; color: #ffffff; font-weight: 600;">${plan.what}</td>
        </tr>
        <tr style="border-bottom: 1px solid #242c3d;">
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600;">Por que? (Why)</td>
          <td style="padding: 10px 0; color: #ffffff;">${plan.why || 'Não informado'}</td>
        </tr>
        <tr style="border-bottom: 1px solid #242c3d;">
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600;">Onde? (Where)</td>
          <td style="padding: 10px 0; color: #ffffff;">${plan.where || 'Não especificado'}</td>
        </tr>
        <tr style="border-bottom: 1px solid #242c3d;">
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600;">Quando? (When)</td>
          <td style="padding: 10px 0; color: #ffffff; font-family: monospace; font-weight: bold;">${formattedDate}</td>
        </tr>
        <tr style="border-bottom: 1px solid #242c3d;">
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600;">Como? (How)</td>
          <td style="padding: 10px 0; color: #ffffff;">${plan.how || 'Não informado'}</td>
        </tr>
        <tr style="border-bottom: 1px solid #242c3d;">
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600;">Prioridade</td>
          <td style="padding: 10px 0; color: #ffffff;">
            <span style="background-color: ${plan.priority === 'alta' || plan.priority === 'URGENTE' ? '#451a1a' : plan.priority === 'media' ? '#3b2f15' : '#143121'}; color: ${plan.priority === 'alta' || plan.priority === 'URGENTE' ? '#fca5a5' : plan.priority === 'media' ? '#fde047' : '#86efac'}; padding: 2px 8px; border-radius: 4px; font-weight: bold; text-transform: uppercase; font-size: 11px;">
              ${plan.priority}
            </span>
          </td>
        </tr>
        <tr>
          <td style="padding: 10px 0; color: #9ca3af; font-weight: 600;">Solicitado por</td>
          <td style="padding: 10px 0; color: #ffffff;">${leaderName}</td>
        </tr>
      </table>
    </div>

    <div style="text-align: center; margin-top: 30px; margin-bottom: 30px;">
      <a href="https://ais-dev-q6ijo7t3epzery63fxpo2x-433974695337.us-east1.run.app/planos-5w1h" style="background-color: #6366f1; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 700; font-size: 14px; display: inline-block;">
        Acessar Plano de Ação
      </a>
    </div>

    <div style="border-top: 1px solid #1f2937; padding-top: 20px; font-size: 11px; color: #6b7280; text-align: center; line-height: 1.5;">
      Este é um e-mail automático enviado pela plataforma de Plano de Ação 5W2H.<br />
      Favor não responder a este e-mail.
    </div>
  </div>
</div>
          `
        })
      }
    } catch (emailErr) {
      console.error('❌ Erro não crítico no disparo de e-mail de alerta:', emailErr)
    }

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
    if (data.startDate !== undefined) updateData.startDate = data.startDate ? new Date(data.startDate) : null
    if (data.whoId !== undefined) updateData.whoId = data.whoId
    if (data.leaderId !== undefined) updateData.leaderId = data.leaderId
    if (data.teamId !== undefined) updateData.teamId = data.teamId
    if (data.participants !== undefined) updateData.participants = data.participants
    if (data.attachments !== undefined) updateData.attachments = data.attachments
    if (data.eventId !== undefined) updateData.eventId = data.eventId

    if (data.status !== undefined) {
      if (data.status === 'CONCLUIDA' && oldPlan.status !== 'CONCLUIDA') {
        updateData.completedAt = new Date()
      } else if (data.status !== 'CONCLUIDA') {
        updateData.completedAt = null
      }
    }

    const plan = await prisma.actionPlan.update({ where: { id }, data: updateData })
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

    if (!user || !user.organizationId) return []

    // ✅ CORRIGIDO: Permite ações com teamId nulo, vazio, ou vinculadas a um evento (eventId não nulo)
    // Isso garante que ações criadas via Telegram/bot vinculadas a eventos fiquem disponíveis
    // para atribuição de equipe, mesmo que tenham herdado o teamId do criador originalmente.
    return await prisma.actionPlan.findMany({
      where: {
        organizationId: user.organizationId,
        status: {
          in: ['ABERTA', 'EM_ANDAMENTO']  // Apenas ações ativas
        },
        OR: [
          { teamId: null },
          { teamId: "" },
          { eventId: { not: null } }
        ]
      },
      select: {
        id: true,
        what: true,
        category: true,
        prioritySLA: true,
        status: true,
        code: true,
        eventId: true  // ← Inclui para referência (opcional)
      },
      orderBy: {
        createdAt: 'desc'
      }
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
    revalidatePath('/dashboard')
    await triggerPusherUpdate('main-updates', 'action-assigned', { actionId, teamId })
    return { success: true }
  } catch (error) {
    console.error('Error assigning action to team:', error)
    return { error: 'Falha ao vincular ação' }
  }
}
