// app/api/auth/forgot-password/route.ts
import { NextResponse } from 'next/server'
import { PrismaClient } from '@prisma/client'
import crypto from 'crypto'
import { Resend } from 'resend'

const prisma = new PrismaClient()
const resend = new Resend(process.env.RESEND_API_KEY) // Configure sua API Key do Resend no .env

export async function POST(req: Request) {
  try {
    const { email } = await req.json()

    if (!email) {
      return NextResponse.json({ error: 'E-mail é obrigatório' }, { status: 400 })
    }

    // 1. Verificar se o usuário existe
    const user = await prisma.user.findFirst({
      where: { email },
    })

    // Por segurança, mesmo se o e-mail não existir, responda "success" para evitar enumeração de contas
    if (!user) {
      return NextResponse.json({ success: true })
    }

    // 2. Gerar um token único e aleatório
    const token = crypto.randomBytes(32).toString('hex')
    
    // Define tempo de expiração do token (Ex: 1 hora a partir de agora)
    const expires = new Date(Date.now() + 3600000)

    // 3. Salvar o token no banco de dados (tabela PasswordResetToken)
    // Deleta tokens antigos daquele e-mail antes para manter o banco limpo
    await prisma.passwordResetToken.deleteMany({
      where: { email }
    })

    await prisma.passwordResetToken.create({
      data: {
        email,
        token,
        expires,
      }
    })

    // 4. Montar o Link de Redefinição
    // No ambiente local será http://localhost:3000, em produção sua URL da Vercel
    const baseUrl = process.env.NEXTAUTH_URL || 'https://bota-o-two.vercel.app'
    const resetLink = `${baseUrl}/redefinir-senha?token=${token}`

    // 5. Enviar o e-mail físico usando o Resend (ou Nodemailer/SMTP)
    await resend.emails.send({
      from: 'Sistema de Votacao <suporte@seu-dominio.com>', // Registre seu domínio no Resend ou use o sandbox deles
      to: email,
      subject: 'Recuperação de Senha',
      html: `
        <div style="font-family: sans-serif; padding: 20px; max-width: 600px;">
          <h2>Você solicitou a alteração de sua senha</h2>
          <p>Clique no link abaixo para cadastrar uma nova senha. Este link expira em 1 hora.</p>
          <a href="${resetLink}" style="background-color: #2563eb; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin-top: 15px;">
            Redefinir Senha
          </a>
          <p style="margin-top: 20px; font-size: 12px; color: #666;">Se você não solicitou isso, pode descartar este e-mail com segurança.</p>
        </div>
      `
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro forgot password:', error)
    return NextResponse.json({ error: 'Erro interno no servidor' }, { status: 500 })
  }
}
