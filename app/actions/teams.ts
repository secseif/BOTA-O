'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { getLoggedBadgeUser } from './auth'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

export async function getOrganizationUsers() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true, setor: true }
    })

    if (!currentUser?.organizationId) return []

    return await prisma.user.findMany({
      where: {
        organizationId: currentUser.organizationId,
        // Optional: filter by sector if requested, but usually managers see the whole org or their sector
        // setor: currentUser.setor 
      },
      include: {
        team: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching organization users:', error)
    return []
  }
}

export async function getTeams() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: userSession.id },
      select: { organizationId: true }
    })

    if (!currentUser?.organizationId) return []

    return await prisma.team.findMany({
      where: {
        organizationId: currentUser.organizationId,
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching teams:', error)
    return []
  }
}

export async function createTeam(name: string, shift: string, setor?: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Unauthorized')

  const currentUser = await prisma.user.findUnique({
    where: { id: userSession.id },
    select: { organizationId: true }
  })

  if (!currentUser?.organizationId) throw new Error('User not associated with an organization')

  const team = await prisma.team.create({
    data: {
      name,
      shift,
      setor,
      organizationId: currentUser.organizationId
    }
  })

  revalidatePath('/equipe')
  return team
}

export async function assignUserToTeam(userId: string, teamId: string | null) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Unauthorized')

  await prisma.user.update({
    where: { id: userId },
    data: { teamId }
  })

  revalidatePath('/equipe')
}

export async function getTeamsWithMembers() {
  const userSession = await getCurrentUser()
  if (!userSession) return []

  const currentUser = await prisma.user.findUnique({
    where: { id: userSession.id },
    select: { organizationId: true }
  })

  if (!currentUser?.organizationId) return []

  return await prisma.team.findMany({
    where: { organizationId: currentUser.organizationId },
    include: {
      members: true,
      actionPlans: {
        select: {
          id: true,
          what: true,
          status: true
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  })
}
