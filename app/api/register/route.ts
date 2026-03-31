import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { auth } from '@/lib/auth'

const ADMIN_ROLES = ['LIDER', 'SUPERVISOR', 'ANALISTA', 'COORDENADOR', 'GERENTE', 'DIRETOR']

export async function POST(req: Request) {
  try {
    const session = await auth()
    
    // Check if user is logged in and is an admin
    if (!session?.user) {
      return NextResponse.json(
        { message: 'Você precisa estar logado para cadastrar colaboradores' },
        { status: 401 }
      )
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true }
    })

    if (!currentUser || !ADMIN_ROLES.includes(currentUser.role)) {
      return NextResponse.json(
        { message: 'Apenas administradores podem cadastrar colaboradores' },
        { status: 403 }
      )
    }

    const { email, password, organizationCode } = await req.json()

    if (!email || !password || !organizationCode) {
      return NextResponse.json(
        { message: 'Email, senha e código da organização são obrigatórios' },
        { status: 400 }
      )
    }

    // Validate organization code
    const organization = await prisma.organization.findUnique({
      where: { slug: organizationCode.toUpperCase() }
    })

    if (!organization) {
      return NextResponse.json(
        { message: 'Código de organização inválido ou não cadastrado' },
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
        role: 'OPERADOR_I', // Default role for new collaborators
        organizationId: organization.id
      },
    })

    return NextResponse.json({ userId: user.id }, { status: 201 })
  } catch (error: any) {
    console.error('Registration error:', error)
    
    if (error.message?.includes('PrismaClientInitializationError') || error.message?.includes('Authentication failed')) {
      return NextResponse.json(
        { message: 'Erro de conexão com o banco de dados.' },
        { status: 500 }
      )
    }

    if (error.code === 'P2002') {
      return NextResponse.json(
        { message: 'Este email já está em uso.' },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { message: `Erro no banco de dados: ${error.code || 'Desconhecido'}` },
      { status: 500 }
    )
  }
}
