
import { PrismaClient, Frequency } from '@prisma/client'
const prisma = new PrismaClient()

async function main() {
  console.log('--- TESTING UPSERT LOGIC ---')
  const data = {
    title: 'Rotina de Teste via Script',
    description: 'Teste de depuração',
    setor: 'TI',
    frequency: 'DAILY' as Frequency,
    interval: 1,
    responsibleId: 'cmne2beq70001l304afbduvjt', // Eliton
    items: [{ description: 'Item 1' }, { description: 'Item 2' }]
  }

  const organizationId = 'cmnenuh3z0000s6at7vf62i7b'

  try {
    const routineData = {
      title: data.title,
      description: data.description || null,
      setor: data.setor || null,
      frequency: data.frequency,
      interval: data.frequency === 'HOURLY' ? data.interval : null,
      responsibleId: data.responsibleId,
      organizationId: organizationId,
    }

    console.log('Routine Data:', JSON.stringify(routineData))

    const result = await prisma.$transaction(async (tx) => {
      return await tx.routine.create({
        data: {
          ...routineData,
          items: {
            create: data.items
          }
        }
      })
    })

    console.log('Success! Created Routine ID:', result.id)
  } catch (error: any) {
    console.error('Error in test upsert:', error)
    if (error.code) console.error('Error Code:', error.code)
    if (error.meta) console.error('Error Meta:', error.meta)
  } finally {
    await prisma.$disconnect()
  }
}

main()
