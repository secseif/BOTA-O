import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const org = await prisma.organization.findFirst();
  if (!org) {
    console.log('❌ Nenhuma organização encontrada. Crie uma primeiro.');
    return;
  }

  console.log(`🌱 Criando template de evento para: ${org.name}`);

  const template = await prisma.eventTemplate.create({
    data: {
      name: 'Manutenção P&D',
      description: 'Template para manutenção de tubulações e instrumentos',
      organizationId: org.id,
      steps: {
        create: [
          {
            question: 'Qual é a categoria?',
            type: 'TEXT',
            order: 1,
          },
          {
            question: 'Em qual desenho (P&D) está?',
            type: 'TEXT',
            order: 2,
          },
          {
            question: 'O que deve ser feito?',
            type: 'SELECT',
            options: [
              'Add linha',
              'Remover linha',
              'Add bomba',
              'Remover bomba',
              'Add vaso',
              'Remover vaso/tanque',
              'Alterar linha',
            ],
            order: 3,
          },
          {
            question: 'Qual a linha? (Se selecionou alterar linha, se não digite N/A)',
            type: 'TEXT',
            order: 4,
          },
          {
            question: 'Qual instrumento deve ser adicionado? (Se não digite N/A)',
            type: 'TEXT',
            order: 5,
          },
        ],
      },
    },
  });

  console.log(`✅ Template "${template.name}" criado com sucesso!`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
