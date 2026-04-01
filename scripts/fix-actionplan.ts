import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting ActionPlan fix...');

  // 1. Add teamId to ActionPlan
  try {
    await prisma.$executeRaw`ALTER TABLE "ActionPlan" ADD COLUMN IF NOT EXISTS "teamId" TEXT;`;
    console.log('Added teamId to ActionPlan table.');
  } catch (e) {
    console.error('Error adding teamId:', e);
  }

  // 2. Add foreign key from ActionPlan to Team
  try {
    await prisma.$executeRaw`
      ALTER TABLE "ActionPlan" ADD CONSTRAINT "ActionPlan_teamId_fkey" 
      FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    `;
    console.log('Added foreign key from ActionPlan to Team.');
  } catch (e) {
    console.error('Error adding foreign key from ActionPlan to Team (it might already exist):', e);
  }

  console.log('ActionPlan fix complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
