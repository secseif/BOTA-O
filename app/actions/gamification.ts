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

export async function submitMissionResponses(eventId: string, responses: { stepId: string, value: string }[]) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Não autorizado')

  try {
    // 1. Get the event and the template steps to know the points
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        template: {
          include: {
            steps: true
          }
        }
      }
    })

    if (!event) throw new Error('Evento não encontrado')
    if (!event.template) throw new Error('Este evento não possui missões')

    // 2. Save the responses
    const responsePromises = responses.map(res => 
      prisma.eventResponse.create({
        data: {
          eventId,
          stepId: res.stepId,
          value: res.value,
          userId: userSession.id
        }
      })
    )
    await Promise.all(responsePromises)

    // 3. Calculate total points earned in this submission
    let totalPoints = 0
    responses.forEach(userRes => {
      const step = event.template?.steps.find(s => s.id === userRes.stepId)
      if (step) {
        // If it's a "SELECT" and the user answered, or if it's "TEXT" and not empty
        if (userRes.value && userRes.value.trim() !== '') {
          if (step.type === 'SELECT' && step.optionPoints && (step.optionPoints as number[]).length > 0) {
            const stepOptions = step.options as string[];
            const stepOptionPoints = step.optionPoints as number[];
            const optionIndex = stepOptions.indexOf(userRes.value);
            
            if (optionIndex !== -1 && stepOptionPoints[optionIndex] !== undefined) {
              totalPoints += stepOptionPoints[optionIndex];
            } else {
              totalPoints += (step.points || 0);
            }
          } else {
            totalPoints += (step.points || 0);
          }
        }
      }
    })

    // 4. Record the contribution (Participation stays active until event date ends)
    await prisma.eventParticipation.upsert({
      where: { eventId_userId: { eventId, userId: userSession.id } },
      update: { 
        completedAt: new Date(),
        status: 'IN_PROGRESS' // Keep it in progress so it doesn't look "finished" in the list
      },
      create: { 
        eventId, 
        userId: userSession.id, 
        completedAt: new Date(),
        status: 'IN_PROGRESS'
      }
    })

    // 5. AUTOMATICALLY CREATE AN ACTION PLAN (5W1H)
    try {
      const user = await prisma.user.findUnique({
        where: { id: userSession.id },
        select: { organizationId: true }
      })

      const organizationId = user?.organizationId || 'cmnenuh3z0000s6at7vf62i7b'

      // Construct a highly descriptive 'what' for the action plan based on user choices
      const responsesInOrder = event.template.steps
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .filter(s => responses.find(r => r.stepId === s.id))
        .map(s => {
          const userVal = responses.find(r => r.stepId === s.id)?.value || ''
          return { 
            question: (s.question || '').toLowerCase(), 
            value: userVal,
            isChoice: s.type === 'SELECT'
          }
        })

      // If the first response is a choice, use it as the main verb/action
      let actionWhat = (responsesInOrder[0]?.value || 'Nova Contribuição').toUpperCase()
      
      if (responsesInOrder.length > 1) {
        const extraDetails = responsesInOrder.slice(1).map(r => {
          const q = r.question;
          const v = r.value;
          if (q.includes('desenho')) return `no desenho ${v}`;
          if (q.includes('linha')) return `na linha ${v}`;
          if (q.includes('setor') || q.includes('onde')) return `em ${v}`;
          if (q.includes('máquina') || q.includes('maquina')) return `na máquina ${v}`;
          if (q.includes('equipamento')) return `no equipamento ${v}`;
          if (q.includes('peça') || q.includes('peca')) return `na peça ${v}`;
          if (q.includes('porque') || q.includes('motivo')) return `devido a ${v}`;
          if (r.isChoice) return `(${v})`;
          return v;
        }).join(' ');
        
        actionWhat = `${actionWhat} ${extraDetails}`.replace(/\s+/g, ' ').trim();
      }

      // Generate a unique code
      let code: string | null = null
      try {
        const { data: nextCode, error: rpcError } = await supabase.rpc('get_next_unique_code')
        if (!rpcError) code = nextCode
      } catch (e) {
        console.error('Code gen error:', e)
      }
      if (!code) code = `EVT-${Date.now().toString(36).toUpperCase()}`

      const plan = await prisma.actionPlan.create({
        data: {
          what: actionWhat,
          why: `Gerado via Evento Estratégico: ${event.title}`,
          where: event.location || 'Local do Evento',
          whoId: userSession.id,
          how: `Seguir diretrizes do evento de gamificação. ${event.description || ''}`,
          risk: event.title, // Requested: Event name appears under the action's risk
          status: 'ABERTA',
          priority: 'media',
          difficulty: 'media',
          organizationId,
          creatorId: userSession.id,
          leaderId: userSession.id,
          eventId: event.id,
          code
        }
      })

      // Notify and revalidate
      revalidatePath('/planos-5w1h')
      revalidatePath('/dashboard')
      await triggerPusherUpdate('main-updates', 'new-action', {
        what: plan.what,
        code: plan.code,
        timestamp: new Date().toISOString()
      })

    } catch (actionError) {
      console.error('Failed to auto-create action plan:', actionError)
      // We don't fail the mission submission if action plan creation fails, 
      // but it's recorded in logs.
    }

    return { success: true, earnedPoints: totalPoints }
  } catch (error) {
    console.error('Error submitting missions:', error)
    return { error: 'Falha ao enviar missões' }
  }
}
