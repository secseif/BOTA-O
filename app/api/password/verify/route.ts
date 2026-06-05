import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(req: Request) {
  try {
    const { email, token } = await req.json()

    if (!email || !token) {
      return NextResponse.json({ message: 'Email e Token são obrigatórios.' }, { status: 400 })
    }

    const emailTrimmed = email.trim().toLowerCase()

    const verificationToken = await prisma.verificationToken.findFirst({
      where: { identifier: emailTrimmed, token },
    })

    if (!verificationToken) {
      return NextResponse.json(
        { message: 'O link de recuperação é inválido ou já foi utilizado.' },
        { status: 400 }
      )
    }

    if (new Date(verificationToken.expires) < new Date()) {
      return NextResponse.json(
        { message: 'O link de recuperação expirou. Por favor, solicite a redefinição novamente.' },
        { status: 400 }
      )
    }

    return NextResponse.json({ valid: true })
  } catch (error) {
    console.error('Verify token error:', error)
    return NextResponse.json({ message: 'Erro interno ao verificar o link.' }, { status: 500 })
  }
}
