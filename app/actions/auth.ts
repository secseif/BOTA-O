'use server'

import { prisma } from '@/lib/prisma'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { signIn, signOut } from '@/lib/auth'
import { AuthError } from 'next-auth'

export async function validateBadge(badgeNumber: string) {
  if (!badgeNumber) return { error: 'Número do crachá é obrigatório' }

  console.log(`Attempting badge login for: ${badgeNumber}`);

  try {
    const user = await prisma.user.findUnique({
      where: { badgeNumber },
      select: {
        id: true,
        name: true,
        role: true,
        shift: true,
        isManagement: true,
        organizationId: true
      }
    })

    if (!user) {
      console.log(`Badge not found: ${badgeNumber}`);
      return { error: 'Crachá não encontrado. Verifique com seu supervisor.' }
    }

    console.log(`User found: ${user.name}, isManagement: ${user.isManagement}`);

    if (!user.isManagement) {
      return { error: 'Este crachá não possui permissões de gestão.' }
    }

    // Em um sistema real, aqui criaríamos uma sessão.
    // Para este MVP, vamos salvar o ID do usuário em um cookie seguro
    // para que o sistema o reconheça nas próximas páginas.
    const cookieStore = await cookies()
    cookieStore.set('user_badge_id', user.id, { 
      httpOnly: true, 
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 12 // 12 horas de sessão
    })

    return { success: true, user }
  } catch (error) {
    console.error('Error validating badge:', error)
    return { error: 'Erro interno ao validar crachá.' }
  }
}

// Funções de Login Tradicional (Restauradas)
export async function login(formData: FormData) {
  try {
    await signIn('credentials', {
      email: formData.get('email'),
      password: formData.get('password'),
      redirectTo: '/dashboard',
    })
    return { success: true }
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case 'CredentialsSignin':
          return { error: 'Credenciais inválidas.' }
        default:
          return { error: 'Algo deu errado.' }
      }
    }
    throw error
  }
}

export async function logout() {
  const cookieStore = await cookies()
  const hasBadge = cookieStore.get('user_badge_id')
  
  cookieStore.delete('user_badge_id')
  
  // If it was a badge session, go to badge login
  if (hasBadge) {
    redirect('/login-cracha')
  }
  
  // Otherwise, it's a standard session logout
  await signOut({ redirectTo: '/login' })
}

export async function getLoggedBadgeUser() {
  const cookieStore = await cookies()
  const userId = cookieStore.get('user_badge_id')?.value

  if (!userId) return null

  try {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        role: true,
        shift: true,
        isManagement: true,
        organizationId: true
      }
    })
  } catch (error) {
    return null
  }
}

export async function logoutBadge() {
  const cookieStore = await cookies()
  cookieStore.delete('user_badge_id')
}
