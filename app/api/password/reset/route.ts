import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'

export async function POST(req: Request) {
  try {
    const { email, token, password } = await req.json()

    if (!email || !token || !password) {
      return NextResponse.json({ message: 'Todos os campos são obrigatórios.' }, { status: 400 })
    }

    if (password.length < 6) {
      return NextResponse.json({ message: 'A senha deve conter pelo menos 6 caracteres.' }, { status: 400 })
    }

    const emailTrimmed = email.trim().toLowerCase()

    const verificationToken = await prisma.verificationToken.findFirst({
      where: { identifier: emailTrimmed, token },
    })

    if (!verificationToken) {
      return NextResponse.json({ message: 'Token inválido ou já utilizado.' }, { status: 400 })
    }

    if (new Date(verificationToken.expires) < new Date()) {
      return NextResponse.json(
        { message: 'O link expirou. Por favor, solicite a redefinição novamente.' },
        { status: 400 }
      )
    }

    const hashedPassword = await bcrypt.hash(password, 10)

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
    console.error('Reset password error:', error)
    return NextResponse.json({ message: 'Erro interno ao redefinir a senha.' }, { status: 500 })
  }
}
