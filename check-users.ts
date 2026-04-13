
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
async function main() {
  const orgs = await prisma.organization.findMany()
  console.log('Orgs:', JSON.stringify(orgs, null, 2))
  const eliton = await prisma.user.findUnique({
    where: { email: 'eliton.pereira@unemat.br' }
  })
  console.log('User Eliton:', JSON.stringify(eliton, null, 2))
}
main()
