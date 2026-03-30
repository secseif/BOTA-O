import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const whatsapp = '5534998194627';
  
  try {
    // Usando raw SQL para evitar problemas de prepared statements com PgBouncer
    await prisma.$executeRawUnsafe(`
      INSERT INTO "User" ("id", "whatsapp", "name", "firstName", "lastName", "email", "role", "updatedAt")
      VALUES (gen_random_uuid()::text, '${whatsapp}', 'Bernardo Schunke', 'Bernardo', 'Schunke', 'bernardo@whatsapp.com', 'GERENTE', NOW())
      ON CONFLICT ("email") DO UPDATE SET
        "name" = 'Bernardo Schunke',
        "firstName" = 'Bernardo',
        "lastName" = 'Schunke',
        "role" = 'GERENTE',
        "updatedAt" = NOW();
    `);
    
    // Atualizar também pelo whatsapp caso o email não tenha dado conflito mas o whatsapp já exista
    await prisma.$executeRawUnsafe(`
      UPDATE "User"
      SET "name" = 'Bernardo Schunke', "firstName" = 'Bernardo', "lastName" = 'Schunke', "role" = 'GERENTE', "updatedAt" = NOW()
      WHERE "whatsapp" = '${whatsapp}';
    `);

    console.log('User created/updated successfully!');
  } catch (error) {
    console.error('Error executing raw SQL:', error);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
