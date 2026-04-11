
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  try {
    const user = await prisma.user.findFirst()
    if (!user) {
      console.log('No users found.')
      return
    }

    console.log('Using user:', user.id)

    const routine = await prisma.routine.create({
      data: {
        title: 'Test Routine ' + Date.now(),
        frequency: 'DAILY',
        responsibleId: user.id,
        items: {
          create: [
            { description: 'Item 1' }
          ]
        }
      }
    })
    console.log('Created routine:', routine.id)
  } catch (e: any) {
    console.error('Error:', e.message)
    if (e.code) console.log('Code:', e.code)
  } finally {
    await prisma.$disconnect()
  }
}

main()
