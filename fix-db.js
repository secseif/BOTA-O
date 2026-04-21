
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  try {
    console.log('Tentando adicionar colunas via SQL puro...');
    await prisma.$executeRawUnsafe(`ALTER TABLE "public"."User" ADD COLUMN IF NOT EXISTS "points" INTEGER DEFAULT 0;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "public"."User" ADD COLUMN IF NOT EXISTS "xp" INTEGER DEFAULT 0;`);
    console.log('✅ Colunas adicionadas com sucesso!');
  } catch (e) {
    console.error('❌ Erro ao adicionar colunas:', e.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();
