import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'

export async function POST(req: Request) {
  try {
    const { email, token, password } = await req.json()

    if (!email || !token || !password) {
      return NextResponse.json(
        { message: 'Todos os campos são obrigatórios para a redefinição.' },
        { status: 400 }
      )
    }

    if (password.length < 6) {
      return NextResponse.json(
        { message: 'A senha deve conter pelo menos 6 caracteres.' },
        { status: 400 }
      )
    }

    const emailTrimmed = email.trim().toLowerCase()

    // Find the verification token in DB
    const verificationToken = await prisma.verificationToken.findFirst({
      where: {
        identifier: emailTrimmed,
        token: token,
      },
    })

    if (!verificationToken) {
      return NextResponse.json(
        { message: 'Código ou token de verificação inválido.' },
        { status: 400 }
      )
    }

    // Check expiration
    const hasExpired = new Date(verificationToken.expires) < new Date()
    if (hasExpired) {
      return NextResponse.json(
        { message: 'O link de recuperação expirou. Por favor, solicite a redefinição novamente.' },
        { status: 400 }
      )
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10)

    // Run in transaction to update user password and purge used tokens
    await prisma.$transaction([
      prisma.user.update({
        where: { email: emailTrimmed },
        data: { password: hashedPassword },
      }),
      prisma.verificationToken.deleteMany({
        where: { identifier: emailTrimmed },
      }),
    ])

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Reset password submit error:', error)
    return NextResponse.json(
      { message: 'Ocorreu um erro interno ao processar a alteração da sua senha.' },
      { status: 500 }
    )
  }
}
