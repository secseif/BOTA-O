// app/api/auth/forgot-password/route.ts
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import crypto from 'crypto'
import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function POST(req: Request) {
  try {
    const body = await req.json()
    console.log('=== BODY RECEBIDO ===', body) // <-- adicione isso
    const { email } = body
    console.log('=== EMAIL ===', email) // <-- e isso
    const body = await req.json()

    if (!email) {
      return NextResponse.json({ message: 'E-mail é obrigatório' }, { status: 400 })
    }

    const emailTrimmed = email.trim().toLowerCase()

    // 1. Verificar se o usuário existe
    const user = await prisma.user.findFirst({
      where: { email: emailTrimmed },
    })

    // Por segurança, retorna sucesso mesmo se o e-mail não existir
    if (!user) {
      return NextResponse.json({ success: true })
    }

    // 2. Gerar token único
    const token = crypto.randomBytes(32).toString('hex')
    const expires = new Date(Date.now() + 3600000) // 1 hora

    // 3. Apagar tokens antigos e criar novo
    await prisma.verificationToken.deleteMany({
      where: { identifier: emailTrimmed },
    })

    await prisma.verificationToken.create({
      data: {
        identifier: emailTrimmed,
        token,
        expires,
      },
    })

    // 4. Montar o link de redefinição (com email + token)
    const baseUrl = process.env.NEXTAUTH_URL || 'https://bota-o-two.vercel.app'
    const resetLink = `${baseUrl}/redefinir-senha?email=${encodeURIComponent(emailTrimmed)}&token=${token}`

    // 5. Enviar e-mail
    await resend.emails.send({
      from: 'onboarding@resend.dev',
      to: emailTrimmed,
      subject: 'Recuperação de Senha',
      html: `
        <div style="font-family: sans-serif; padding: 20px; max-width: 600px;">
          <h2>Você solicitou a alteração de sua senha</h2>
          <p>Clique no link abaixo para cadastrar uma nova senha. Este link expira em 1 hora.</p>
          <a href="${resetLink}" style="background-color: #1c1917; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin-top: 15px;">
            Redefinir Senha
          </a>
          <p style="margin-top: 20px; font-size: 12px; color: #666;">Se você não solicitou isso, pode descartar este e-mail com segurança.</p>
        </div>
      `,
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro forgot password:', error)
    return NextResponse.json({ message: 'Erro interno no servidor' }, { status: 500 })
  }
}
