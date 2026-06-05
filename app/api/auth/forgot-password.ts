import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendEmail } from '@/lib/email'
import crypto from 'crypto'

export async function POST(req: Request) {
  try {
    const { email } = await req.json()

    if (!email) {
      return NextResponse.json(
        { message: 'O e-mail é obrigatório.' },
        { status: 400 }
      )
    }
    const emailTrimmed = email.trim().toLowerCase()

    // Find user
    const user = await prisma.user.findUnique({
      where: { email: emailTrimmed },
    })

    // Secure behavior: Do not compromise if user doesn't exist, just say OK to prevent user enumeration
    if (!user) {
      return NextResponse.json({ success: true })
    }

    // Generate secure token
    const token = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000) // 1 hora de expiração

    // Delete existing tokens for this email to prevent reuse and clutter
    await prisma.verificationToken.deleteMany({
      where: { identifier: emailTrimmed },
    })

    // Save token to DB
    await prisma.verificationToken.create({
      data: {
        identifier: emailTrimmed,
        token,
        expires: expiresAt,
      },
    })

    // Construct Reset Link dynamically using requesting origin
    const origin = req.headers.get('origin') || new URL(req.url).origin
    const resetLink = `${origin}/redefinir-senha?token=${token}&email=${encodeURIComponent(emailTrimmed)}`

    // Send styled recovery email
    const emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; color: #1c1917; background-color: #f5f5f4;">
        <div style="background-color: #ffffff; padding: 40px; border-radius: 24px; border: 1px solid #e7e5e4; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          <!-- Logo Header -->
          <div style="text-align: center; margin-bottom: 32px;">
            <span style="font-size: 24px; font-weight: 800; letter-spacing: -0.025em; color: #1c1917;">
              PLANO DE AÇÃO 5W2H
            </span>
          </div>
          
          <h2 style="font-size: 22px; font-weight: 700; margin-top: 0; margin-bottom: 16px; color: #1c1917; text-align: center;">
            Recuperação de Senha
          </h2>
          
          <p style="font-size: 16px; line-height: 24px; margin-top: 0; margin-bottom: 24px; color: #57534e; text-align: center;">
            Olá, ${user.name || 'colaborador'}. Recebemos uma solicitação para redefinir a senha da sua conta de acesso ao Plano de Ação 5W2H.
          </p>
          
          <!-- CTA Button -->
          <div style="text-align: center; margin-bottom: 32px; margin-top: 32px;">
            <a href="${resetLink}" style="background-color: #1c1917; color: #ffffff; text-decoration: none; padding: 14px 32px; font-size: 16px; font-weight: 600; border-radius: 12px; display: inline-block; transition: background-color 0.2s ease;">
              Redefinir Minha Senha
            </a>
          </div>
          
          <p style="font-size: 14px; line-height: 20px; color: #78716c; text-align: center; margin-bottom: 24px;">
            Este link de redefinição de segurança é válido por <strong>1 hora</strong>. Se você não solicitou essa alteração, ignore este e-mail com segurança.
          </p>
          
          <div style="border-t: 1px solid #e7e5e4; padding-top: 24px; margin-top: 32px;">
            <p style="font-size: 12px; line-height: 18px; color: #a8a29e; text-align: center; margin: 0;">
              Se o botão acima não funcionar, copie e cole o link abaixo no seu navegador:
            </p>
            <p style="font-size: 11px; line-height: 16px; color: #a8a29e; text-align: center; word-break: break-all; margin-top: 8px;">
              <a href="${resetLink}" style="color: #44403c; text-decoration: underline;">${resetLink}</a>
            </p>
          </div>
        </div>
        
        <!-- Footer -->
        <p style="font-size: 12px; text-align: center; color: #a8a29e; margin-top: 24px;">
          Plano de Ação 5W2H &copy; ${new Date().getFullYear()} &bull; BJJA Organização
        </p>
      </div>
    `

    await sendEmail({
      to: emailTrimmed,
      subject: 'Redefinição de Senha - Plano de Ação 5W2H',
      html: emailHtml,
    })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Password reset request error:', error)
    return NextResponse.json(
      { message: 'Ocorreu um erro interno ao processar a redefinição de senha.' },
      { status: 500 }
    )
  }
}
