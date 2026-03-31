import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const bjja = await prisma.organization.upsert({
    where: { slug: 'BJJA' },
    update: {},
    create: {
      name: 'BJJA Organization',
      slug: 'BJJA',
    },
  })
  console.log('Organization BJJA ensured:', bjja)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
