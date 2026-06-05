import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(req: Request) {
  try {
    const { email, token } = await req.json()

    if (!email || !token) {
      return NextResponse.json(
        { message: 'Email e Token são obrigatórios.' },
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
        { message: 'O link de recuperação é inválido ou já foi utilizado.' },
        { status: 400 }
      )
    }

    // Check if expired
    const hasExpired = new Date(verificationToken.expires) < new Date()
    if (hasExpired) {
      return NextResponse.json(
        { message: 'O link de recuperação expirou. Por favor, solicite a redefinição novamente.' },
        { status: 400 }
      )
    }

    return NextResponse.json({ valid: true }, { status: 200 })
  } catch (error) {
    console.error('Verify token error:', error)
    return NextResponse.json(
      { message: 'Ocorreu um erro interno ao processar a verificação de segurança.' },
      { status: 500 }
    )
  }
}
