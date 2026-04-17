'use server'

import { prisma } from '@/lib/prisma'
import { auth as getAuth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { Role } from '@prisma/client'

// Helper to map string roles from UI to Prisma Enum
const mapRole = (roleStr: string): Role => {
  const upper = (roleStr || '').toUpperCase().replace(/\s+/g, '_');
  
  if (upper.includes('DIRETOR')) return Role.DIRETOR;
  if (upper.includes('GERENTE')) return Role.GERENTE;
  if (upper.includes('SUPERVISOR')) return Role.SUPERVISOR;
  if (upper.includes('COORDENADOR')) return Role.COORDENADOR;
  if (upper.includes('ANALISTA')) return Role.ANALISTA;
  if (upper.includes('LIDER') || upper.includes('LÍDER')) return Role.LIDER;
  if (upper.includes('ADMIN')) return Role.ADMIN;
  
  if (upper.includes('OPERADOR_I')) return Role.OPERADOR_I;
  if (upper.includes('OPERADOR_II')) return Role.OPERADOR_II;
  if (upper.includes('OPERADOR_III')) return Role.OPERADOR_III;
  
  if (upper.includes('AUXILIAR') && upper.includes('LAB')) return Role.AUXILIAR_LABORATORIO;
  if (upper.includes('LABORATORISTA_I')) return Role.LABORATORISTA_I;
  if (upper.includes('LABORATORISTA_II')) return Role.LABORATORISTA_II;
  if (upper.includes('LABORATORISTA_III')) return Role.LABORATORISTA_III;
  if (upper.includes('TECNICO_QUIMICO') || upper.includes('TECNICO_QUÍMICO')) return Role.TECNICO_QUIMICO;
  
  if (upper.includes('AUXILIAR')) return Role.AUXILIAR_OPERACAO;

  return Role.OPERADOR_I;
}

export async function getAllTeamMembers() {
  const session = await getAuth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    return await prisma.user.findMany({
      where: { organizationId: user?.organizationId },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching members:', error)
    return []
  }
}

export async function upsertTeamMember(data: any) {
  const session = await getAuth()
  if (!session?.user) throw new Error('Unauthorized')

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const roleEnum = mapRole(data.role || '');

    const memberData: any = {
      badgeNumber: data.badgeNumber || null,
      firstName: data.firstName || '',
      lastName: data.lastName || '',
      name: data.name || (data.firstName && data.lastName ? `${data.firstName} ${data.lastName}` : (data.firstName || data.lastName || '')),
      email: data.email || null,
      whatsapp: data.whatsapp || null,
      role: roleEnum,
      isManagement: data.isManagement || [Role.ADMIN, Role.GERENTE, Role.DIRETOR, Role.SUPERVISOR, Role.COORDENADOR, Role.ANALISTA, Role.LIDER].includes(roleEnum),
      setor: data.setor || 'Operação',
      shift: data.shift || null,
      age: data.age ? parseInt(data.age.toString()) : null,
      birthDate: data.birthday ? new Date(data.birthday) : null,
      admissionDate: data.admissionDate ? new Date(data.admissionDate) : null,
      image: data.image || null,
      organizationId: currentUser?.organizationId
    }

    if (data.id) {
      await prisma.user.update({
        where: { id: data.id },
        data: memberData
      })
    } else {
      await prisma.user.create({
        data: memberData
      })
    }

    revalidatePath('/equipe')
    revalidatePath('/turnos')
    return { success: true }
  } catch (error) {
    console.error('Error saving team member:', error)
    return { error: 'Failed to save member' }
  }
}

export async function deleteTeamMember(id: string) {
  const session = await getAuth()
  if (!session?.user) throw new Error('Unauthorized')

  try {
    await prisma.user.delete({ where: { id } })
    revalidatePath('/equipe')
    revalidatePath('/turnos')
    return { success: true }
  } catch (error) {
    console.error('Error deleting team member:', error)
    return { error: 'Failed to delete member' }
  }
}

export async function getResponsibles() {
  const session = await getAuth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    return await prisma.user.findMany({
      where: { organizationId: user?.organizationId },
      select: { id: true, name: true, image: true, role: true, setor: true },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching responsibles:', error)
    return []
  }
}
