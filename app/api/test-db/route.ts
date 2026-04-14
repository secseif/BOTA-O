import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const routine = await prisma.routine.create({
      data: {
        title: 'Teste via API Route',
        responsibleId: '601dcedd-0812-4618-b076-91f8c60746a5',
        organizationId: 'cmnenuh3z0000s6at7vf62i7b',
        frequency: 'DAILY',
        items: {
          create: [{ description: 'Item via API' }]
        }
      }
    });
    return NextResponse.json({ success: true, routine });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
