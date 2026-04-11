
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  try {
    const user = await prisma.user.findFirst()
    if (!user) {
      console.log('No users found in database.')
      return
    }
    console.log('Found user:', user.id)

    const routine = await prisma.routine.create({
      data: {
        title: 'Test Routine',
        frequency: 'DAILY',
        responsibleId: user.id,
        items: {
          create: [
            { description: 'Test Item 1' }
          ]
        }
      }
    })
    console.log('Successfully created routine:', routine.id)
    
    // Clean up
    await prisma.checklistItem.deleteMany({ where: { routineId: routine.id } })
    await prisma.routine.delete({ where: { id: routine.id } })
    console.log('Cleaned up test routine.')
  } catch (e: any) {
    console.error('Error:', e.message)
    if (e.code) console.error('Prisma Error Code:', e.code)
  } finally {
    await prisma.$disconnect()
  }
}

main()
