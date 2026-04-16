'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'

export async function getOrganizationUsers() {
  const session = await auth()
  if (!session?.user) return []

  try {
    let currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true, setor: true }
    })

    if (!currentUser && session.user.email) {
      currentUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true, setor: true }
      })
    }

    const orgFilter = currentUser?.organizationId 
      ? { OR: [{ organizationId: currentUser.organizationId }, { organizationId: null }] }
      : {};

    return await prisma.user.findMany({
      where: {
        ...orgFilter,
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
  const session = await auth()
  if (!session?.user) return []

  try {
    let currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    if (!currentUser && session.user.email) {
      currentUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      })
    }

    const orgFilter = currentUser?.organizationId 
      ? { OR: [{ organizationId: currentUser.organizationId }, { organizationId: null }] }
      : {};

    return await prisma.team.findMany({
      where: {
        ...orgFilter,
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching teams:', error)
    return []
  }
}

export async function createTeam(name: string, shift: string, setor?: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')

  const currentUser = await prisma.user.findUnique({
    where: { id: session.user.id },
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
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')

  await prisma.user.update({
    where: { id: userId },
    data: { teamId }
  })

  revalidatePath('/equipe')
}

export async function getTeamsWithMembers() {
  const session = await auth()
  if (!session?.user) return []

  let currentUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { organizationId: true }
  })

  if (!currentUser && session.user.email) {
    currentUser = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { organizationId: true }
    })
  }

  const orgFilter = currentUser?.organizationId 
    ? { OR: [{ organizationId: currentUser.organizationId }, { organizationId: null }] }
    : {};

  return await prisma.team.findMany({
    where: { ...orgFilter },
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
