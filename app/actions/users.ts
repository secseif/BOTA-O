'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { getLoggedBadgeUser } from './auth'
import { triggerPusherUpdate } from '@/lib/pusher-server'
import { supabase } from '@/lib/supabase'
import { revalidatePath } from 'next/cache'

async function getCurrentUser() {
  const session = await auth()
  if (session?.user?.id) return { id: session.user.id, organizationId: session.user.organizationId }

  const badgeUser = await getLoggedBadgeUser()
  if (badgeUser) return { id: badgeUser.id, organizationId: badgeUser.organizationId }

  return null
}

const RESPONSIBLE_ROLES = [
  'ADMIN',
  'GERENTE',
  'SUPERVISOR',
  'COORDENADOR',
  'COORDENACAO',
  'LIDER',
  'ANALISTA',
  'DIRETOR',
  'OPERADOR_I',
  'OPERADOR_II',
  'OPERADOR_III',
  'AUXILIAR_OPERACAO',
  'AUXILIAR_LABORATORIO',
  'LABORATORISTA_I',
  'LABORATORISTA_II',
  'LABORATORISTA_III',
  'TECNICO_QUIMICO'
]

// Configurações (podem vir do .env)
const MAX_AVATAR_SIZE = parseInt(process.env.MAX_AVATAR_SIZE || '5242880') // 5MB default
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

export async function getResponsibles() {
  const userSession = await getCurrentUser()
  const organizationId = userSession?.organizationId

  if (!organizationId) {
    console.error('No organizationId found for user')
    return []
  }

  try {
    const allUsers = await prisma.user.findMany({
      where: {
        organizationId: organizationId,
      },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        role: true,
        setor: true,
        area: true,
        shift: true,
        team: true,
        badgeNumber: true,
        isManagement: true,
        admissionDate: true,
      },
      orderBy: { name: 'asc' }
    })
    
    console.log(`Found ${allUsers.length} users in organization ${organizationId}`)
    console.log('Roles found:', [...new Set(allUsers.map(u => u.role))])
    
    return allUsers
    
  } catch (error) {
    console.error('Error fetching responsibles:', error)
    return []
  }
}

export async function upsertTeamMember(data: any) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Unauthorized')

  const currentUser = await prisma.user.findUnique({
    where: { id: userSession.id },
    select: { organizationId: true }
  })

  if (!currentUser?.organizationId) throw new Error('User not associated with an organization')

  const { id, ...rest } = data
  
  const roleMapping: Record<string, any> = {
    'ADMIN': 'ADMIN',
    'Admin': 'ADMIN',
    'Administrador': 'ADMIN',
    'GERENTE': 'GERENTE',
    'Gerente': 'GERENTE',
    'SUPERVISOR': 'SUPERVISOR',
    'Supervisor': 'SUPERVISOR',
    'COORDENADOR': 'COORDENADOR',
    'Coordenador': 'COORDENADOR',
    'Coordenação': 'COORDENACAO',
    'COORDENACAO': 'COORDENACAO',
    'LIDER': 'LIDER',
    'Líder': 'LIDER',
    'ANALISTA': 'ANALISTA',
    'Analista': 'ANALISTA',
    'DIRETOR': 'DIRETOR',
    'Diretor': 'DIRETOR',
    'OPERADOR_III': 'OPERADOR_III',
    'OPERADOR III': 'OPERADOR_III',
    'OPERADOR 3': 'OPERADOR_III',
    'Operador 3': 'OPERADOR_III',
    'OPERADOR II': 'OPERADOR_II',
    'OPERADOR 2': 'OPERADOR_II',
    'Operador 2': 'OPERADOR_II',
    'OPERADOR_II': 'OPERADOR_II',
    'OPERADOR I': 'OPERADOR_I',
    'OPERADOR 1': 'OPERADOR_I',
    'Operador 1': 'OPERADOR_I',
    'OPERADOR_I': 'OPERADOR_I',
    'AUXILIAR_OPERACAO': 'AUXILIAR_OPERACAO',
    'AUXILIAR OPERACAO': 'AUXILIAR_OPERACAO',
    'AUXILIAR OPERAÇÃO': 'AUXILIAR_OPERACAO',
    'Auxiliar de operação': 'AUXILIAR_OPERACAO',
    'Auxiliar operação': 'AUXILIAR_OPERACAO',
    'AUXILIAR_LABORATORIO': 'AUXILIAR_LABORATORIO',
    'LABORATORISTA_III': 'LABORATORISTA_III',
    'LABORATORISTA III': 'LABORATORISTA_III',
    'LABORATORISTA 3': 'LABORATORISTA_III',
    'Laboratorista 3': 'LABORATORISTA_III',
    'LABORATORISTA_II': 'LABORATORISTA_II',
    'LABORATORISTA II': 'LABORATORISTA_II',
    'LABORATORISTA 2': 'LABORATORISTA_II',
    'Laboratorista 2': 'LABORATORISTA_II',
    'LABORATORISTA_I': 'LABORATORISTA_I',
    'LABORATORISTA I': 'LABORATORISTA_II',
    'LABORATORISTA 1': 'LABORATORISTA_I',
    'Laboratorista 1': 'LABORATORISTA_I',
    'TECNICO_QUIMICO': 'TECNICO_QUIMICO'
  }

  let mappedRole = 'OPERADOR_I'
  const roleInput = rest.role || ''
  
  if (roleMapping[roleInput]) {
    mappedRole = roleMapping[roleInput]
  } else {
    const roleUpper = roleInput.toUpperCase()
    if (roleUpper.includes('OPERADOR III')) mappedRole = 'OPERADOR_III'
    else if (roleUpper.includes('OPERADOR II')) mappedRole = 'OPERADOR_II'
    else if (roleUpper.includes('OPERADOR I')) mappedRole = 'OPERADOR_I'
    else if (roleUpper.includes('OPERADOR')) mappedRole = 'OPERADOR_I'
    else if (roleUpper.includes('LABORATORISTA III')) mappedRole = 'LABORATORISTA_III'
    else if (roleUpper.includes('LABORATORISTA II')) mappedRole = 'LABORATORISTA_II'
    else if (roleUpper.includes('LABORATORISTA I')) mappedRole = 'LABORATORISTA_I'
    else if (roleUpper.includes('LABORATORISTA')) mappedRole = 'LABORATORISTA_I'
    else if (roleUpper.includes('TECNICO QUIMICO')) mappedRole = 'TECNICO_QUIMICO'
    else if (roleUpper.includes('TECNICO')) mappedRole = 'TECNICO_QUIMICO'
    else if (roleUpper.includes('GERENTE')) mappedRole = 'GERENTE'
    else if (roleUpper.includes('SUPERVISOR')) mappedRole = 'SUPERVISOR'
    else if (roleUpper.includes('COORDENADOR')) mappedRole = 'COORDENADOR'
    else if (roleUpper.includes('LIDER') || roleUpper.includes('LÍDER')) mappedRole = 'LIDER'
    else if (roleUpper.includes('ANALISTA')) mappedRole = 'ANALISTA'
    else if (roleUpper.includes('DIRETOR')) mappedRole = 'DIRETOR'
    else if (roleUpper.includes('AUXILIAR LABORATORIO')) mappedRole = 'AUXILIAR_LABORATORIO'
    else if (roleUpper.includes('AUXILIAR')) mappedRole = 'AUXILIAR_OPERACAO'
  }
  
  const setorValue = rest.setor && rest.setor.trim() !== '' ? rest.setor : 'produção'
  const areaValue = rest.area && rest.area.trim() !== '' ? rest.area : setorValue
  
  const userData: any = {
    name: (rest.name || `${rest.firstName || ''} ${rest.lastName || ''}`).trim(),
    firstName: rest.firstName || null,
    lastName: rest.lastName || null,
    email: rest.email || null,
    image: rest.image || null,
    role: mappedRole,
    setor: setorValue,
    area: areaValue,
    shift: rest.shift || 'A',
    whatsapp: rest.whatsapp || null,
    badgeNumber: rest.badgeNumber || null,
    isManagement: rest.isManagement === true || rest.isManagement === 'true',
  }

  if (currentUser.organizationId) {
    userData.organization = {
      connect: { id: currentUser.organizationId }
    }
  }

  if (rest.teamId && typeof rest.teamId === 'string' && rest.teamId.length > 5) {
    userData.team = {
      connect: { id: rest.teamId }
    }
  }

  if (rest.age !== undefined && rest.age !== null && rest.age !== '') {
    const parsedAge = parseInt(rest.age.toString())
    if (!isNaN(parsedAge)) {
      userData.age = parsedAge
    }
  }

  const parseDate = (dateStr: any) => {
    if (!dateStr) return null
    const date = new Date(dateStr)
    if (isNaN(date.getTime())) return null
    
    let year = date.getFullYear()
    if (year < 1000) {
      const currentYear = new Date().getFullYear()
      const shortYear = year % 100
      year = shortYear + (shortYear > (currentYear % 100) + 10 ? 1900 : 2000)
      date.setFullYear(year)
    }
    return date
  }

  const bDate = parseDate(rest.birthday || rest.birthDate)
  if (bDate) userData.birthDate = bDate

  const aDate = parseDate(rest.admissionDate)
  if (aDate) userData.admissionDate = aDate

  try {
    if (id) {
      const result = await prisma.user.update({
        where: { id },
        data: userData
      })
      await triggerPusherUpdate('main-updates', 'user-updated', { id: result.id, name: result.name, shift: result.shift })
      return result
    } else {
      const result = await prisma.user.create({
        data: userData
      })
      await triggerPusherUpdate('main-updates', 'user-updated', { id: result.id, name: result.name, shift: result.shift })
      return result
    }
  } catch (error: any) {
    console.error('CRITICAL ERROR saving member:', error)
    console.log('Attempted data:', JSON.stringify({ ...userData, organization: 'HIDDEN', team: userData.team ? 'PRESENT' : 'ABSENT' }))
    throw error
  }
}

export async function deleteTeamMember(id: string) {
  const userSession = await getCurrentUser()
  if (!userSession) throw new Error('Unauthorized')

  const result = await prisma.user.delete({
    where: { id }
  })
  await triggerPusherUpdate('main-updates', 'user-updated', { id, deleted: true })
  return result
}

export async function getAllTeamMembers() {
  const userSession = await getCurrentUser()
  const organizationId = userSession?.organizationId

  if (!organizationId) return []

  try {
    return await prisma.user.findMany({
      where: {
        organizationId: organizationId
      },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        role: true,
        setor: true,
        area: true,
        shift: true,
        team: true,
        badgeNumber: true,
        isManagement: true,
        admissionDate: true,
      },
      orderBy: { name: 'asc' }
    })
  } catch (error) {
    console.error('Error fetching team members:', error)
    return []
  }
}

export async function updateUserImage(imageUrl: string) {
  const userSession = await getCurrentUser()
  if (!userSession?.id) throw new Error('Unauthorized')

  return await prisma.user.update({
    where: { id: userSession.id },
    data: { image: imageUrl }
  })
}

export async function getProfile() {
  const userSession = await getCurrentUser()
  if (!userSession?.id) throw new Error('Unauthorized')

  return await prisma.user.findUnique({
    where: { id: userSession.id },
    select: {
      id: true,
      name: true,
      firstName: true,
      lastName: true,
      email: true,
      image: true,
      whatsapp: true,
      telegramChatId: true,
      role: true,
      admissionDate: true,
      badgeNumber: true,
      setor: true,
      area: true,
      shift: true,
      isManagement: true,
      points: true,
      xp: true,
    }
  })
}

// ============================================
// 🚀 UPLOAD AVATAR MELHORADO
// ============================================

export async function uploadAvatar(formData: FormData) {
  const file = formData.get('avatar') as File
  const userId = formData.get('userId') as string

  if (!file || !userId) {
    return { error: 'Arquivo ou ID do usuário não fornecido' }
  }

  // VALIDAÇÃO: Tipo de arquivo
  if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
    return { 
      error: `Formato de imagem não suportado. Use: ${ALLOWED_AVATAR_TYPES.join(', ')}` 
    }
  }

  // VALIDAÇÃO: Tamanho do arquivo
  if (file.size > MAX_AVATAR_SIZE) {
    const maxMB = (MAX_AVATAR_SIZE / 1024 / 1024).toFixed(1)
    const currentMB = (file.size / 1024 / 1024).toFixed(1)
    return { 
      error: `Arquivo muito grande. (${currentMB}MB) Máximo: ${maxMB}MB` 
    }
  }

  try {
    // Converter File para Buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = new Uint8Array(arrayBuffer)

    // ==========================================
    // 📤 UPLOAD PARA SUPABASE STORAGE
    // ==========================================
    const fileExt = file.name.split('.').pop() || 'png'
    const timestamp = Date.now()
    const filePath = `${userId}/avatar-${timestamp}.${fileExt}`
    
    const { data, error } = await supabase.storage
      .from('avatars')
      .upload(filePath, buffer, {
        contentType: file.type,
        upsert: true,
        cacheControl: '3600', // Cache por 1 hora
      })

    if (error) {
      console.error('❌ Erro no upload Supabase:', error)
      throw new Error('Falha ao enviar imagem para o storage')
    }

    // ==========================================
    // 🧹 LIMPEZA DE AVATARES ANTIGOS (PÓS-UPLOAD SEGURO)
    // ==========================================
    try {
      const { data: files } = await supabase.storage
        .from('avatars')
        .list(userId)

      if (files && files.length > 0) {
        // Deletar apenas arquivos que começam com 'avatar-' E não sejam a nova imagem que acabou de ser enviada
        const oldFiles = files.filter(f => f.name.startsWith('avatar-') && !f.name.includes(timestamp.toString()))
        if (oldFiles.length > 0) {
          const oldPaths = oldFiles.map(f => `${userId}/${f.name}`)
          await supabase.storage
            .from('avatars')
            .remove(oldPaths)
          
          console.log(`🗑️ Deletados ${oldPaths.length} avatares antigos para usuário ${userId}`)
        }
      }
    } catch (cleanError) {
      // Erro não bloqueante
      console.warn('⚠️ Erro ao limpar avatares antigos (não bloqueante):', cleanError)
    }

    // ==========================================
    // 🔗 GERAR URL PÚBLICA
    // ==========================================
    const { data: urlData } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath)

    const publicUrl = urlData.publicUrl

    // Adicionar timestamp para cache busting (evita imagens antigas no cache do navegador)
    const finalUrl = `${publicUrl}?t=${timestamp}`

    // ==========================================
    // 💾 ATUALIZAR BANCO DE DADOS
    // ==========================================
    await prisma.user.update({
      where: { id: userId },
      data: { image: finalUrl }
    })

    // ==========================================
    // 🔄 REVALIDAR CACHE DO NEXT.JS
    // ==========================================
    revalidatePath('/dashboard')
    revalidatePath('/')
    revalidatePath('/profile')

    // ==========================================
    // 📡 ENVIAR ATUALIZAÇÃO PUSHER EM TEMPO REAL
    // ==========================================
    await triggerPusherUpdate('main-updates', 'user-updated', {
      id: userId,
      image: finalUrl,
      timestamp: timestamp
    })

    // ==========================================
    // ✅ RETORNAR SUCESSO
    // ==========================================
    return { 
      success: true, 
      url: finalUrl,
      message: 'Avatar atualizado com sucesso! ✨',
      timestamp: timestamp
    }

  } catch (error: any) {
    console.error('❌ Erro crítico no upload:', error)
    return { 
      error: error.message || 'Erro ao fazer upload da imagem. Tente novamente.' 
    }
  }
}
