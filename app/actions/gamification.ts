'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { getLoggedBadgeUser } from './auth'
import { supabase } from '@/lib/supabase'
import { triggerPusherUpdate } from '@/lib/pusher-server'
import { revalidatePath } from 'next/cache'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

export async function submitMissionResponses(
  eventId: string, 
  responses: { stepId: string, value: string }[],
  whoId?: string,
  participants?: string[]
) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    // 1. Busca o evento com o template e os steps atuais do banco
    //    (nunca confiar nos IDs vindos do frontend — podem estar desatualizados)
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        template: {
          include: {
            steps: { orderBy: { order: 'asc' } }
          }
        }
      }
    })

    if (!event) throw new Error('Evento não encontrado')
    if (!event.template) throw new Error('Este evento não possui missões')

    // 2. Valida e remapeia os stepIds recebidos para os IDs reais do banco
    //    Estratégia: casa por índice de ordem, pois o frontend pode ter IDs velhos
    const freshSteps = event.template.steps
    const validStepIds = new Set(freshSteps.map(s => s.id))

    // Tenta usar os stepIds diretamente primeiro; se inválidos, remapeia por ordem
    const remappedResponses = responses.map((res, idx) => {
      if (validStepIds.has(res.stepId)) {
        // stepId ainda é válido — usa direto
        return { stepId: res.stepId, value: res.value }
      }
      // stepId inválido (template foi editado) — remapeia pelo índice de ordem
      const fallbackStep = freshSteps[idx]
      if (fallbackStep) {
        console.warn(`[MISSION] stepId ${res.stepId} inválido, remapeando para ${fallbackStep.id} (ordem ${fallbackStep.order})`)
        return { stepId: fallbackStep.id, value: res.value }
      }
      return null
    }).filter(Boolean) as { stepId: string, value: string }[]

    if (remappedResponses.length === 0) {
      return { error: 'Nenhuma resposta válida para salvar.' }
    }

    // 3. Salva as respostas uma a uma (não em Promise.all) para identificar qual falha
    for (const res of remappedResponses) {
      try {
        await prisma.eventResponse.create({
          data: {
            eventId,
            stepId: res.stepId,
            value: res.value,
            userId: userSession.id
          }
        })
      } catch (err) {
        console.error(`[MISSION] Erro ao salvar resposta stepId=${res.stepId}:`, err)
        // Continua salvando as demais mesmo se uma falhar
      }
    }

    // 4. Calcula pontos ganhos nesta submissão (preview para o usuário)
    //    A pontuação real do ranking é calculada em stats.ts quando o plano for concluído
    let totalPoints = 0
    remappedResponses.forEach(userRes => {
      const step = freshSteps.find(s => s.id === userRes.stepId)
      if (step && userRes.value && userRes.value.trim() !== '') {
        if (step.type === 'SELECT' && Array.isArray(step.optionPoints) && step.optionPoints.length > 0) {
          const idx = (step.options as string[]).indexOf(userRes.value)
          if (idx !== -1 && step.optionPoints[idx] !== undefined) {
            totalPoints += Number(step.optionPoints[idx]) || 0
          } else {
            totalPoints += Number(step.points) || 0
          }
        } else {
          totalPoints += Number(step.points) || 0
        }
      }
    })

    // 5. Registra participação
    await prisma.eventParticipation.upsert({
      where: { eventId_userId: { eventId, userId: userSession.id } },
      update: { completedAt: new Date(), status: 'IN_PROGRESS' },
      create: { eventId, userId: userSession.id, completedAt: new Date(), status: 'IN_PROGRESS' }
    })

    // 6. Cria o plano de ação 5W1H automaticamente
    try {
      const user = await prisma.user.findUnique({
        where: { id: userSession.id },
        select: { organizationId: true }
      })

      const organizationId = user?.organizationId || 'cmnenuh3z0000s6at7vf62i7b'

      // Monta o 'what' descritivo com base nas respostas
      const responsesInOrder = freshSteps
        .filter(s => remappedResponses.find(r => r.stepId === s.id))
        .map(s => {
          const userVal = remappedResponses.find(r => r.stepId === s.id)?.value || ''
          return {
            question: (s.question || '').toLowerCase(),
            value: userVal,
            isChoice: s.type === 'SELECT'
          }
        })

      let actionWhat = (responsesInOrder[0]?.value || 'Nova Contribuição').toUpperCase()

      if (responsesInOrder.length > 1) {
        const extraDetails = responsesInOrder.slice(1).map(r => {
          const q = r.question
          const v = r.value
          if (q.includes('desenho')) return `no desenho ${v}`
          if (q.includes('linha')) return `na linha ${v}`
          if (q.includes('setor') || q.includes('onde')) return `em ${v}`
          if (q.includes('máquina') || q.includes('maquina')) return `na máquina ${v}`
          if (q.includes('equipamento')) return `no equipamento ${v}`
          if (q.includes('peça') || q.includes('peca')) return `na peça ${v}`
          if (q.includes('porque') || q.includes('motivo')) return `devido a ${v}`
          if (r.isChoice) return `(${v})`
          return v
        }).join(' ')

        actionWhat = `${actionWhat} ${extraDetails}`.replace(/\s+/g, ' ').trim()
      }

      // Gera código único
      let code: string | null = null
      try {
        const { data: nextCode, error: rpcError } = await supabase.rpc('get_next_unique_code')
        if (!rpcError) code = nextCode
      } catch (e) {
        console.error('Code gen error:', e)
      }
      if (!code) code = `EVT-${Date.now().toString(36).toUpperCase()}`

      // Data limite padrão: 7 dias a partir de hoje
      const defaultWhen = new Date()
      defaultWhen.setDate(defaultWhen.getDate() + 7)

      // Após calcular totalPoints, passa para o create do plano:
const plan = await prisma.actionPlan.create({
  data: {
    what: actionWhat,
    why: `Gerado via Evento Estratégico: ${event.title}`,
    where: event.location || 'Local do Evento',
    when: event.endDate || defaultWhen,
    whoId: whoId || userSession.id,
    how: `Seguir diretrizes do evento de gamificação. ${event.description || ''}`,
    risk: event.title,
    status: 'ABERTA',
    priority: 'media',
    difficulty: 'media',
    organizationId,
    creatorId: userSession.id,
    leaderId: userSession.id,
    participants: participants || [],
    eventId: event.id,
    code,
    // ✅ NOVO: salva pontos da missão no plano
    checklistDetails: {
      missionPoints: totalPoints,
      submittedAt: new Date().toISOString(),
      selectedOption: remappedResponses.find(r => {
        const step = freshSteps.find(s => s.id === r.stepId)
        return step?.type === 'SELECT' && step.order === 0
      })?.value || null
    }
  }
})

      revalidatePath('/planos-5w1h')
      revalidatePath('/dashboard')
      await triggerPusherUpdate('main-updates', 'new-action', {
        what: plan.what,
        code: plan.code,
        timestamp: new Date().toISOString()
      })

    } catch (actionError) {
      // Plano falhou mas respostas já foram salvas — não bloqueia o fluxo
      console.error('[MISSION] Falha ao criar plano de ação:', actionError)
    }

    return { success: true, earnedPoints: totalPoints }
  } catch (error) {
    console.error('Error submitting missions:', error)
    return { error: 'Falha ao enviar missões' }
  }
}
