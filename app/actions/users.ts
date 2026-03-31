'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'

const RESPONSIBLE_ROLES = ['LIDER', 'COORDENADOR', 'SUPERVISOR', 'GERENTE', 'DIRETOR', 'ANALISTA']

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
        role: { in: RESPONSIBLE_ROLES as any }
      },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        role: true,
        setor: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching responsibles:', error)
    return []
  }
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
        setor: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching team members:', error)
    return []
  }
}
