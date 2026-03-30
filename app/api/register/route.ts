import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json()

    if (!email || !password) {
      return NextResponse.json(
        { message: 'Email e senha são obrigatórios' },
        { status: 400 }
      )
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return NextResponse.json(
        { message: 'Este email já está cadastrado' },
        { status: 400 }
      )
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        role: 'OPERADOR_I', // Default role
      },
    })

    return NextResponse.json({ userId: user.id }, { status: 201 })
  } catch (error: any) {
    console.error('Registration error:', error)
    
    // Check if it's a database connection error
    if (error.message?.includes('PrismaClientInitializationError') || error.message?.includes('Authentication failed')) {
      return NextResponse.json(
        { message: 'Erro de conexão com o banco de dados. Verifique suas credenciais no menu Settings.' },
        { status: 500 }
      )
    }

    // Check for known Prisma request errors (like unique constraint violations)
    if (error.code === 'P2002') {
      return NextResponse.json(
        { message: 'Este email já está em uso.' },
        { status: 400 }
      )
    }

    if (error.code === 'P2021') {
      return NextResponse.json(
        { message: 'Tabelas do banco de dados não encontradas. Por favor, execute as migrações.' },
        { status: 500 }
      )
    }

    return NextResponse.json(
      { message: `Erro no banco de dados: ${error.code || 'Desconhecido'}` },
      { status: 500 }
    )
  }
}
