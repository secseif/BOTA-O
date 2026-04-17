const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  console.log('Verificando colunas no banco de dados...')
  try {
    // Tenta adicionar a coluna budget
    await prisma.$executeRawUnsafe(`ALTER TABLE "ActionPlan" ADD COLUMN IF NOT EXISTS "budget" TEXT`)
    console.log('Coluna budget verificada/adicionada.')
    
    // Tenta adicionar a coluna reminder
    await prisma.$executeRawUnsafe(`ALTER TABLE "ActionPlan" ADD COLUMN IF NOT EXISTS "reminder" TEXT DEFAULT 'NENHUM'`)
    console.log('Coluna reminder verificada/adicionada.')

    console.log('Migração manual concluída com sucesso.')
  } catch (error) {
    console.error('Erro na migração manual:', error)
  } finally {
    await prisma.$disconnect()
  }
}

main()
