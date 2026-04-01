'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'

const RESPONSIBLE_ROLES = [
  'GERENTE',
  'SUPERVISOR',
  'COORDENADOR',
  'COORDENACAO',
  'LIDER',
  'ANALISTA',
  'DIRETOR'
]

export async function getResponsibles() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    if (!user?.organizationId) return []

    return await prisma.user.findMany({
      where: {
        organizationId: user.organizationId,
        role: { in: RESPONSIBLE_ROLES }
      },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        role: true,
        setor: true,
        shift: true,
        team: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching responsibles:', error)
    return []
  }
}

export async function upsertTeamMember(data: any) {
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')

  const currentUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { organizationId: true }
  })

  if (!currentUser?.organizationId) throw new Error('User not associated with an organization')

  const { id, ...rest } = data
  const userData: any = {
    ...rest,
    organizationId: currentUser.organizationId,
  }

  if (rest.firstName || rest.lastName) {
    userData.name = `${rest.firstName || ''} ${rest.lastName || ''}`.trim()
  }

  if (id) {
    return await prisma.user.update({
      where: { id },
      data: userData
    })
  } else {
    return await prisma.user.create({
      data: userData
    })
  }
}

export async function deleteTeamMember(id: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')

  return await prisma.user.delete({
    where: { id }
  })
}

export async function getAllTeamMembers() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    if (!user?.organizationId) return []

    return await prisma.user.findMany({
      where: {
        organizationId: user.organizationId
      },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        role: true,
        setor: true,
        shift: true,
        team: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching team members:', error)
    return []
  }
}

export async function updateUserImage(imageUrl: string) {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Unauthorized')

  return await prisma.user.update({
    where: { id: session.user.id },
    data: { image: imageUrl }
  })
}
