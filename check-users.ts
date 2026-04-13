import { prisma } from './lib/prisma'

async function main() {
  const users = await prisma.user.findMany()
  console.log('Users in database:', users.length)
  users.forEach(u => {
    console.log(`- ${u.name} (${u.email}) - Role: ${u.role}`)
  })
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
