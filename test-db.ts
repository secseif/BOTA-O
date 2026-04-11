
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  try {
    const routines = await prisma.routine.findMany({ take: 1 })
    console.log('Routine table exists and is accessible.')
  } catch (e: any) {
    console.error('Error accessing Routine table:', e.message)
  } finally {
    await prisma.$disconnect()
  }
}

main()
