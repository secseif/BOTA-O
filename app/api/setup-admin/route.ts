import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const whatsapp = '5534998194627';
    
    // Upsert the user to ensure it exists with the correct role
    const user = await prisma.user.upsert({
      where: { whatsapp },
      update: {
        name: 'Bernardo Schunke',
        firstName: 'Bernardo',
        lastName: 'Schunke',
        role: 'GERENTE', // Gerente tem permissão total (CRUD)
      },
      create: {
        whatsapp,
        name: 'Bernardo Schunke',
        firstName: 'Bernardo',
        lastName: 'Schunke',
        email: 'bernardo@whatsapp.com',
        role: 'GERENTE',
      },
    });

    return NextResponse.json({ success: true, user });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
