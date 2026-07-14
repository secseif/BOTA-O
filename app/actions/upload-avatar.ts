'use server'

import { supabase } from '@/lib/supabase/client'
import { revalidatePath } from 'next/cache'

export async function uploadAvatar(formData: FormData) {
  const file = formData.get('avatar') as File
  const userId = formData.get('userId') as string

  if (!file || !userId) {
    return { error: 'Arquivo ou ID do usuário não fornecido' }
  }

  // Validar tipo de arquivo
  const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
  if (!allowedTypes.includes(file.type)) {
    return { error: 'Formato de imagem não suportado' }
  }

  // Validar tamanho (max 5MB)
  if (file.size > 5 * 1024 * 1024) {
    return { error: 'Arquivo muito grande. Máximo 5MB' }
  }

  try {
    // Converter File para Buffer/Blob
    const arrayBuffer = await file.arrayBuffer()
    const buffer = new Uint8Array(arrayBuffer)

    // Upload para o Supabase Storage
    const filePath = `${userId}/avatar-${Date.now()}.${file.name.split('.').pop()}`
    
    const { data, error } = await supabase.storage
      .from('avatars')
      .upload(filePath, buffer, {
        contentType: file.type,
        upsert: true // Substitui se já existir
      })

    if (error) throw error

    // Obter URL pública
    const { data: urlData } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath)

    const publicUrl = urlData.publicUrl

    // Atualizar o campo image do usuário no banco de dados
    // (Aqui você usa seu método preferido - Prisma, Drizzle, etc)
    // Exemplo com Prisma:
    // await prisma.user.update({
    //   where: { id: userId },
    //   data: { image: publicUrl }
    // })

    revalidatePath('/profile') // ou onde for necessário

    return { 
      success: true, 
      url: publicUrl,
      message: 'Avatar atualizado com sucesso!' 
    }

  } catch (error) {
    console.error('Erro no upload:', error)
    return { 
      error: 'Erro ao fazer upload da imagem. Tente novamente.' 
    }
  }
}
