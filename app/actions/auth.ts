'use server'

import { signIn, signOut } from "@/lib/auth"
import { AuthError } from "next-auth"
import { isRedirectError } from "next/dist/client/components/redirect-error"

export async function logout() {
  await signOut({ redirectTo: "/login" })
}

export async function login(formData: FormData) {
  const email = formData.get('email') as string
  const password = formData.get('password') as string

  // Validação básica
  if (!email || !password) {
    return { error: 'Email e senha são obrigatórios' }
  }

  try {
    await signIn('credentials', {
      email,
      password,
      redirectTo: '/',
    })
  } catch (error: any) {
    // Redirecionamentos são tratados separadamente
    if (isRedirectError(error)) {
      throw error
    }
    
    // Log do erro para debug
    console.error('Login error:', {
      message: error?.message,
      type: error?.type,
      stack: error?.stack
    })
    
    // Tratamento específico para erros de autenticação do NextAuth
    if (error instanceof AuthError) {
      switch (error.type) {
        case 'CredentialsSignin':
          return { error: 'Email ou senha inválidos' }
        case 'AccessDenied':
          return { error: 'Acesso negado. Você não tem permissão para acessar.' }
        case 'OAuthAccountNotLinked':
          return { error: 'Conta já existe com outro provedor de login.' }
        case 'CallbackRouteError':
          // Verificar se é erro de banco de dados
          const cause = error.cause as any;
          if (cause?.err?.message?.includes('DATABASE_CONNECTION_ERROR') || 
              cause?.message?.includes('DATABASE_CONNECTION_ERROR')) {
            return { error: 'Erro de conexão com o banco de dados. Use as credenciais de fallback: teste@botacao.com / 123456' }
          }
          if (cause?.err?.message?.includes('banco de dados') || 
              cause?.message?.includes('banco de dados')) {
            return { error: cause.err?.message || cause?.message || 'Erro de conexão com o banco de dados' }
          }
          return { error: 'Erro ao processar a autenticação. Tente novamente.' }
        default:
          return { error: `Erro de autenticação: ${error.type}` }
      }
    }
    
    // Verificar erros de conexão com o banco de dados
    const errorMessage = error?.message || error?.toString() || ''
    
    if (errorMessage.includes('PrismaClientInitializationError') ||
        errorMessage.includes('Authentication failed') ||
        errorMessage.includes('Can\'t reach database server') ||
        errorMessage.includes('Connection refused') ||
        errorMessage.includes('getaddrinfo ENOTFOUND') ||
        errorMessage.includes('P1001') || // Prisma: Can't reach database server
        errorMessage.includes('P1002') || // Prisma: Connection timed out
        errorMessage.includes('DATABASE_CONNECTION_ERROR')) {
      return { 
        error: 'Erro de conexão com o banco de dados. Use as credenciais de fallback: teste@botacao.com / 123456' 
      }
    }
    
    // Verificar erros de timeout
    if (errorMessage.includes('timeout') || errorMessage.includes('timed out')) {
      return { error: 'Tempo de conexão esgotado. Verifique sua conexão com a internet.' }
    }
    
    // Verificar erros de rede
    if (errorMessage.includes('network') || errorMessage.includes('ECONNREFUSED')) {
      return { error: 'Erro de rede. Verifique sua conexão com a internet.' }
    }
    
    // Erro genérico
    return { error: 'Ocorreu um erro inesperado. Tente novamente.' }
  }
}