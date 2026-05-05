import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const plans = await prisma.actionPlan.findMany({
      include: {
        who: true,
        leader: true,
        event: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
    return NextResponse.json(plans);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}


export async function POST(req: Request) {
  try {
    const body = await req.json();
    const plan = await prisma.actionPlan.create({
      data: {
        what: body.what,
        why: body.why,
        where: body.where,
        when: new Date(body.when),
        how: body.how,
        whoId: body.whoId,
        leaderId: body.leaderId || body.whoId,
        status: body.status || 'ABERTA',
        prioritySLA: body.prioritySLA || 'MEDIO_15D',
        eventId: body.eventId || null,
      },
    });
    return NextResponse.json(plan);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const { id, ...data } = body;

    // Use server action logic or duplicate it here for consistency
    const oldPlan = await prisma.actionPlan.findUnique({ where: { id } });
    if (!oldPlan) throw new Error('Plano não encontrado');

    const updateData: any = {};
    if (data.what !== undefined) updateData.what = data.what;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.eventId !== undefined) updateData.eventId = data.eventId;

    // Event Lock Logic (Duplicate from actions/plans.ts for this legacy API)
    if (data.status === 'EM_ANDAMENTO' && oldPlan.status !== 'EM_ANDAMENTO' && oldPlan.eventId) {
       // Since the API doesn't necessarily have a session here in the same way, 
       // we should ideally use the logged in user's ID
    }

    const plan = await prisma.actionPlan.update({
      where: { id },
      data: {
        ...updateData,
        when: data.when ? new Date(data.when) : undefined,
      },
    });
    return NextResponse.json(plan);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
