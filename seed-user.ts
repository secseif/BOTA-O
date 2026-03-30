import { prisma } from './lib/prisma'
import bcrypt from 'bcryptjs'

async function main() {
  const email = 'test@example.com'
  const password = 'password123'
  const hashedPassword = await bcrypt.hash(password, 10)

  console.log('Creating test user...')
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: 'Test User',
      password: hashedPassword,
      role: 'GERENTE',
    },
  })
  console.log('User created/found:', user.id)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
