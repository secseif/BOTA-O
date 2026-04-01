import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(req: Request) {
  try {
    const { userId, firstName, lastName, birthday, whatsapp, position, setor, shift, admissionDate, age, image, orgKey } = await req.json()

    if (!userId || !firstName || !lastName || !birthday || !whatsapp || !position || !admissionDate || !orgKey) {
      return NextResponse.json(
        { message: 'Todos os campos são obrigatórios' },
        { status: 400 }
      )
    }

    // Verify organization key
    const organization = await prisma.organization.findUnique({
      where: { slug: orgKey }
    })

    if (!organization) {
      return NextResponse.json(
        { message: 'Chave da organização inválida' },
        { status: 400 }
      )
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        firstName,
        lastName,
        name: `${firstName} ${lastName}`,
        birthDate: new Date(birthday),
        whatsapp,
        isPhoneVerified: true,
        role: position,
        setor,
        shift,
        image,
        organizationId: organization.id,
        admissionDate: new Date(admissionDate),
        age: age,
      },
    })

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error: any) {
    console.error('Complete profile error:', error)
    
    // Check if it's a database connection error
    if (error.message?.includes('PrismaClientInitializationError') || error.message?.includes('Authentication failed')) {
      return NextResponse.json(
        { message: 'Erro de conexão com o banco de dados. Verifique suas credenciais no menu Settings.' },
        { status: 500 }
      )
    }

    return NextResponse.json(
      { message: 'Erro interno do servidor' },
      { status: 500 }
    )
  }
}
