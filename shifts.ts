'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'

export async function getShifts() {
  try {
    // Usando queryRaw como fallback caso o Prisma Client ainda não tenha sido regenerado
    let shifts: any[] = []
    try {
      shifts = await (prisma as any).shift.findMany({
        orderBy: { name: 'asc' }
      })
    } catch (e) {
      console.log('Prisma client not updated, falling back to queryRaw')
      shifts = await prisma.$queryRaw`SELECT * FROM "Shift" ORDER BY name ASC`
    }
    
    // Ensure the 4 default shifts exist
    const defaultShifts = ['Turno A', 'Turno B', 'Turno C', 'ADM']
    const existingNames = shifts.map((s: any) => s.name)
    
    const missingShifts = defaultShifts.filter(name => !existingNames.includes(name))
    
    if (missingShifts.length > 0) {
      for (const name of missingShifts) {
        await prisma.$executeRaw`INSERT INTO "Shift" (id, name, "updatedAt") VALUES (${Math.random().toString(36).substring(7)}, ${name}, NOW())`
      }
      
      try {
        return await (prisma as any).shift.findMany({
          orderBy: { name: 'asc' }
        })
      } catch (e) {
        return await prisma.$queryRaw`SELECT * FROM "Shift" ORDER BY name ASC`
      }
    }
    
    return shifts
  } catch (error) {
    console.error('Error fetching shifts:', error)
    return []
  }
}

export async function updateShiftImage(id: string, image: string) {
  try {
    try {
      await (prisma as any).shift.update({
        where: { id },
        data: { image }
      })
    } catch (e) {
      await prisma.$executeRaw`UPDATE "Shift" SET image = ${image}, "updatedAt" = NOW() WHERE id = ${id}`
    }
    revalidatePath('/equipe')
    return { success: true }
  } catch (error) {
    console.error('Error updating shift image:', error)
    return { error: 'Failed to update shift image' }
  }
}
