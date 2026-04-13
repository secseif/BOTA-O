'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { Frequency } from '@prisma/client'

export async function getRoutines() {
  const session = await auth()
  if (!session?.user) return []

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    const routines = await prisma.routine.findMany({
      where: {
        responsible: {
          organizationId: user?.organizationId
        }
      },
      include: {
        responsible: true,
        items: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    return routines
  } catch (error) {
    console.error('Error fetching routines:', error)
    return []
  }
}

export async function upsertRoutine(data: any) {
  console.log('--- INÍCIO UPSERT ROUTINE ---')
  console.log('Data recebida:', JSON.stringify(data))
  
  let session;
  try {
    session = await auth()
    console.log('Sessão recuperada:', session ? 'SIM' : 'NÃO')
  } catch (authError) {
    console.error('Erro ao recuperar sessão:', authError)
    throw new Error('Erro de autenticação. Tente fazer login novamente.')
  }
  
  if (!session?.user) {
    console.error('Erro: Usuário não autenticado na sessão')
    throw new Error('Você precisa estar logado para criar rotinas.')
  }

  try {
    // Busca robusta: tenta por ID, se falhar tenta por Email
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    })

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      })
    }

    console.log('Org ID do usuário:', user?.organizationId)

    // Fallback para a organização principal se não encontrar no usuário
    const organizationId = user?.organizationId || 'cmnenuh3z0000s6at7vf62i7b';

    const itemsData = data.items
      ? data.items
          .filter((i: any) => i.description && i.description.trim() !== '')
          .map((i: any) => ({
            description: i.description
          }))
      : []

    console.log('Itens processados:', itemsData.length)

    const routineData: any = {
      title: data.title,
      description: data.description || null,
      setor: data.setor || null,
      frequency: data.frequency,
      interval: data.frequency === 'HOURLY' ? Number(data.interval || 1) : null,
      responsibleId: data.responsibleId,
      organizationId: organizationId,
    }

    if (data.id) {
      console.log('Atualizando rotina:', data.id)
      const result = await prisma.routine.update({
        where: { id: data.id },
        data: {
          ...routineData,
          items: {
            deleteMany: {},
            create: itemsData
          }
        }
      })
      console.log('Rotina atualizada com sucesso')
      revalidatePath('/rotinas')
      return result
    } else {
      console.log('Criando nova rotina...')
      const result = await prisma.routine.create({
        data: {
          ...routineData,
          items: {
            create: itemsData
          }
        }
      })
      console.log('Rotina criada com sucesso:', result.id)
      revalidatePath('/rotinas')
      return result
    }
  } catch (error: any) {
    console.error('ERRO CRÍTICO NO BANCO:', error)
    
    if (error.code === 'P2003') {
      throw new Error('O responsável selecionado não foi encontrado no sistema.')
    }
    
    if (error.code === 'P2002') {
      throw new Error('Já existe uma rotina com este título.')
    }
    
    throw new Error(`Erro no Banco: ${error.message || 'Erro desconhecido'}`)
  } finally {
    console.log('--- FIM UPSERT ROUTINE ---')
  }
}

export async function deleteRoutine(id: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')

  try {
    await prisma.routine.delete({
      where: { id }
    })
    revalidatePath('/rotinas')
  } catch (error) {
    console.error('Error deleting routine:', error)
    throw error
  }
}
