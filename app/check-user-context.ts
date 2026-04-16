
import { PrismaClient } from '@prisma/client'
import fs from 'fs'

const prisma = new PrismaClient()

async function main() {
  const sql = fs.readFileSync('app/fix-database.sql', 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0)

  console.log('Applying database fix...')
  
  for (const statement of statements) {
    try {
      await prisma.$executeRawUnsafe(statement)
      console.log('Executed:', statement.substring(0, 50) + '...')
    } catch (e: any) {
      console.error('Error executing statement:', statement.substring(0, 50))
      console.error('Reason:', e.message)
    }
  }

  console.log('Fix applied successfully!')

  // Verify the user now
  const user = await prisma.user.findUnique({
    where: { email: 'silvaeliton0920@gmail.com' }
  })
  console.log('Current User Status After Fix:', JSON.stringify(user, null, 2))
}

main()
  .catch(e => console.error(e))
  .finally(() => prisma.$disconnect())
