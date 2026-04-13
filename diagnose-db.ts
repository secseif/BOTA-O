import { prisma } from './lib/prisma';

async function diagnose() {
  console.log('--- DIAGNÓSTICO DE BANCO ---');
  try {
    const orgCount = await prisma.organization.count();
    console.log('Total de Organizações:', orgCount);

    const userCount = await prisma.user.count();
    console.log('Total de Usuários:', userCount);

    const bjja = await prisma.organization.findUnique({
      where: { id: 'cmnenuh3z0000s6at7vf62i7b' }
    });
    console.log('Organização BJJA existe?', !!bjja);

    const eliton = await prisma.user.findUnique({
      where: { email: 'eliton.pereira@unemat.br' }
    });
    console.log('Usuário Eliton existe?', !!eliton);
    if (eliton) {
      console.log('ID do Eliton:', eliton.id);
      console.log('Org ID do Eliton:', eliton.organizationId);
    }

    const routines = await prisma.routine.count();
    console.log('Total de Rotinas:', routines);

  } catch (error) {
    console.error('ERRO NO DIAGNÓSTICO:', error);
  } finally {
    await prisma.$disconnect();
  }
}

diagnose();
