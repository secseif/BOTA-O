'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'

export async function getTeamMembers() {
  const session = await auth()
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
    console.error('Error fetching team:', error)
    return []
  }
}

export async function upsertTeamMember(data: any) {
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const memberData = {
      firstName: data.firstName,
      lastName: data.lastName,
      name: `${data.firstName} ${data.lastName}`,
      email: data.email || null,
      whatsapp: data.whatsapp || null,
      role: data.role || 'OPERADOR_I',
      position: data.position,
      age: data.age ? parseInt(data.age) : null,
      birthDate: data.birthday ? new Date(data.birthday) : null,
      admissionDate: data.admissionDate ? new Date(data.admissionDate) : null,
      organizationId: user?.organizationId
    }

    if (data.id && !data.id.includes('.')) { // Simple check for cuid vs random string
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
    return { success: true }
  } catch (error) {
    console.error('Error saving team member:', error)
    return { error: 'Falha ao salvar membro' }
  }
}

export async function deleteTeamMember(id: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Não autorizado')

  try {
    await prisma.user.delete({ where: { id } })
    revalidatePath('/equipe')
    return { success: true }
  } catch (error) {
    console.error('Error deleting team member:', error)
    return { error: 'Falha ao excluir membro' }
  }
}
