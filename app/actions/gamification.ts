'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { getLoggedBadgeUser } from './auth'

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

    // 4. Record the submission/participation completion if not already marked
    // Here we can simply award points to the user's total points (if we had a direct points field)
    // Actually, points are usually calculated from events completed.
    // Let's assume we have a table to track point gains for audit.
    // For now, I will just return the success and total points.
    
    // Check if user is already participating
    await prisma.eventParticipation.upsert({
      where: { eventId_userId: { eventId, userId: userSession.id } },
      update: { completedAt: new Date() },
      create: { eventId, userId: userSession.id, completedAt: new Date() }
    })

    return { success: true, earnedPoints: totalPoints }
  } catch (error) {
    console.error('Error submitting missions:', error)
    return { error: 'Falha ao enviar missões' }
  }
}
