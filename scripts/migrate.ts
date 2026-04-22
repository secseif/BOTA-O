import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  try {
    console.log('Attempting to add "area" column to User table...');
    await prisma.$executeRawUnsafe('ALTER TABLE "public"."User" ADD COLUMN IF NOT EXISTS "area" TEXT;');
    console.log('Success!');
  } catch (error) {
    console.error('Error adding column:', error);
    // Try without schema prefix if it fails
    try {
      console.log('Retrying without schema prefix...');
      await prisma.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "area" TEXT;');
      console.log('Success on retry!');
    } catch (retryError) {
      console.error('Retry failed:', retryError);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main();
