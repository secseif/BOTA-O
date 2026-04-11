import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const plans = await prisma.actionPlan.findMany({
      include: {
        who: true,
        leader: true,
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
        status: body.status || 'EM_ANDAMENTO',
        prioritySLA: body.prioritySLA || 'MEDIO_15D',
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
    const plan = await prisma.actionPlan.update({
      where: { id: body.id },
      data: {
        what: body.what,
        why: body.why,
        where: body.where,
        when: body.when ? new Date(body.when) : undefined,
        how: body.how,
        status: body.status,
        prioritySLA: body.prioritySLA,
      },
    });
    return NextResponse.json(plan);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
