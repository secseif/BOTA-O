'use server'

import { prisma } from '@/lib/prisma'
import { getSessionUser } from '@/lib/session'

const RESPONSIBLE_ROLES = [
  'GERENTE',
  'SUPERVISOR',
  'COORDENADOR',
  'COORDENACAO',
  'LIDER',
  'ANALISTA',
  'DIRETOR',
  'OPERADOR_I',
  'OPERADOR_II',
  'OPERADOR_III',
  'AUXILIAR_OPERACAO',
  'AUXILIAR_LABORATORIO',
  'LABORATORISTA_I',
  'LABORATORISTA_II',
  'LABORATORISTA_III',
  'TECNICO_QUIMICO',
  'ADMIN'
]

export async function getResponsibles() {
  const currentUser = await getSessionUser()
  if (!currentUser) return []

  try {
    let user = await prisma.user.findUnique({
      where: { id: currentUser.id },
      select: { organizationId: true }
    })

    if (!user && currentUser.email) {
      user = await prisma.user.findUnique({
        where: { email: currentUser.email },
        select: { organizationId: true }
      })
    }

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : { organizationId: 'cmnenuh3z0000s6at7vf62i7b' }; // Fallback BJJA

    return await prisma.user.findMany({
      where: {
        ...orgFilter,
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
        team: true,
        badgeNumber: true,
        isManagement: true,
        admissionDate: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching responsibles:', error)
    return []
  }
}

export async function upsertTeamMember(data: any) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Unauthorized')

  const currentUser = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: { organizationId: true }
  })

  if (!currentUser?.organizationId) throw new Error('User not associated with an organization')

  const { id, ...rest } = data
  
  // Map frontend roles to Prisma Enum values
  const roleMapping: Record<string, any> = {
    'Gerente': 'GERENTE',
    'Supervisor': 'SUPERVISOR',
    'Coordenador': 'COORDENADOR',
    'Coordenação': 'COORDENACAO',
    'Líder': 'LIDER',
    'Analista': 'ANALISTA',
    'Diretor': 'DIRETOR',
    'Operador I': 'OPERADOR_I',
    'Operador II': 'OPERADOR_II',
    'Operador III': 'OPERADOR_III',
    'Auxiliar de Operação': 'AUXILIAR_OPERACAO',
    'Auxiliar Operação': 'AUXILIAR_OPERACAO',
    'Auxiliar de Laboratório': 'AUXILIAR_LABORATORIO',
    'Auxiliar Laboratório': 'AUXILIAR_LABORATORIO',
    'Laboratorista I': 'LABORATORISTA_I',
    'Laboratorista II': 'LABORATORISTA_II',
    'Laboratorista III': 'LABORATORISTA_III',
    'Técnico Químico': 'TECNICO_QUIMICO',
    'Admin': 'ADMIN'
  }

  // Robust mapping: check if the string contains keywords
  let mappedRole = 'OPERADOR_I'
  const roleUpper = rest.role?.toUpperCase() || ''

  if (roleMapping[rest.role]) {
    mappedRole = roleMapping[rest.role]
  } else if (roleUpper.includes('GERENTE')) {
    mappedRole = 'GERENTE'
  } else if (roleUpper.includes('SUPERVISOR')) {
    mappedRole = 'SUPERVISOR'
  } else if (roleUpper.includes('COORDENADOR') || roleUpper.includes('COORDENACAO')) {
    mappedRole = 'COORDENADOR'
  } else if (roleUpper.includes('LIDER') || roleUpper.includes('LÍDER')) {
    mappedRole = 'LIDER'
  } else if (roleUpper.includes('ANALISTA')) {
    mappedRole = 'ANALISTA'
  } else if (roleUpper.includes('DIRETOR')) {
    mappedRole = 'DIRETOR'
  } else if (roleUpper.includes('ADMIN')) {
    mappedRole = 'ADMIN'
  } else if (roleUpper.includes('LABORATORISTA III')) {
    mappedRole = 'LABORATORISTA_III'
  } else if (roleUpper.includes('LABORATORISTA II')) {
    mappedRole = 'LABORATORISTA_II'
  } else if (roleUpper.includes('LABORATORISTA I')) {
    mappedRole = 'LABORATORISTA_I'
  } else if (roleUpper.includes('QUIMICO') || roleUpper.includes('QUÍMICO')) {
    mappedRole = 'TECNICO_QUIMICO'
  } else if (roleUpper.includes('OPERADOR III')) {
    mappedRole = 'OPERADOR_III'
  } else if (roleUpper.includes('OPERADOR II')) {
    mappedRole = 'OPERADOR_II'
  } else if (roleUpper.includes('OPERADOR I')) {
    mappedRole = 'OPERADOR_I'
  } else if (roleUpper.includes('AUXILIAR') && roleUpper.includes('LAB')) {
    mappedRole = 'AUXILIAR_LABORATORIO'
  } else if (roleUpper.includes('AUXILIAR')) {
    mappedRole = 'AUXILIAR_OPERACAO'
  } else if (roleUpper.includes('OPERADOR')) {
    mappedRole = 'OPERADOR_I'
  }

  // Map frontend fields to Prisma model fields
  const userData: any = {
    name: (rest.name || `${rest.firstName || ''} ${rest.lastName || ''}`).trim(),
    firstName: rest.firstName || null,
    lastName: rest.lastName || null,
    email: rest.email || null,
    image: rest.image || null,
    role: mappedRole,
    setor: rest.setor || 'Operação',
    shift: rest.shift || 'A',
    whatsapp: rest.whatsapp || null,
    badgeNumber: rest.badgeNumber || null,
    isManagement: rest.isManagement === true || rest.isManagement === 'true',
  }

  // Use relation connectors for organization
  if (currentUser.organizationId) {
    userData.organization = {
      connect: { id: currentUser.organizationId }
    }
  }

  // Use relation connectors for team (only if teamId is a valid string)
  if (rest.teamId && typeof rest.teamId === 'string' && rest.teamId.length > 5) {
    userData.team = {
      connect: { id: rest.teamId }
    }
  }

  // Handle age (must be Int or null)
  if (rest.age !== undefined && rest.age !== null && rest.age !== '') {
    const parsedAge = parseInt(rest.age.toString())
    if (!isNaN(parsedAge)) {
      userData.age = parsedAge
    }
  }

  // Handle dates with better year detection
  const parseDate = (dateStr: any) => {
    if (!dateStr) return null
    const date = new Date(dateStr)
    if (isNaN(date.getTime())) return null
    
    // Fix 2-digit years or very low years (e.g., 86 -> 1986)
    let year = date.getFullYear()
    if (year < 1000) {
      const currentYear = new Date().getFullYear()
      const shortYear = year % 100
      year = shortYear + (shortYear > (currentYear % 100) + 10 ? 1900 : 2000)
      date.setFullYear(year)
    }
    return date
  }

  const bDate = parseDate(rest.birthday || rest.birthDate)
  if (bDate) userData.birthDate = bDate

  const aDate = parseDate(rest.admissionDate)
  if (aDate) userData.admissionDate = aDate

  try {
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
  } catch (error: any) {
    console.error('CRITICAL ERROR saving member:', error)
    // Log the data that caused the error (safely)
    console.log('Attempted data:', JSON.stringify({ ...userData, organization: 'HIDDEN', team: userData.team ? 'PRESENT' : 'ABSENT' }))
    throw error
  }
}

export async function deleteTeamMember(id: string) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) throw new Error('Unauthorized')

  return await prisma.user.delete({
    where: { id }
  })
}

export async function getAllTeamMembers() {
  const currentUserFromSession = await getSessionUser()
  if (!currentUserFromSession) return []

  try {
    let user = await prisma.user.findUnique({
      where: { id: currentUserFromSession.id },
      select: { organizationId: true }
    })

    if (!user && currentUserFromSession.email) {
      user = await prisma.user.findUnique({
        where: { email: currentUserFromSession.email },
        select: { organizationId: true }
      })
    }

    const orgFilter = user?.organizationId 
      ? { OR: [{ organizationId: user.organizationId }, { organizationId: null }] }
      : { organizationId: 'cmnenuh3z0000s6at7vf62i7b' }; // Fallback BJJA

    return await prisma.user.findMany({
      where: {
        ...orgFilter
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
        team: true,
        badgeNumber: true,
        isManagement: true,
        admissionDate: true
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching team members:', error)
    return []
  }
}

export async function updateUserImage(imageUrl: string) {
  const sessionUser = await getSessionUser()
  if (!sessionUser?.id) throw new Error('Unauthorized')

  return await prisma.user.update({
    where: { id: sessionUser.id },
    data: { image: imageUrl }
  })
}
