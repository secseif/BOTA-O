'use client'

import { useState, useRef } from 'react'
import { uploadAvatar } from '@/app/actions/upload-avatar'
import Image from 'next/image'

interface AvatarUploadProps {
  userId: string
  currentAvatar?: string | null
}

export function AvatarUpload({ userId, currentAvatar }: AvatarUploadProps) {
  const [isUploading, setIsUploading] = useState(false)
  const [preview, setPreview] = useState<string | null>(currentAvatar || null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Validar tamanho
    if (file.size > 5 * 1024 * 1024) {
      setError('Arquivo muito grande. Máximo 5MB')
      return
    }

    // Validar tipo
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Formato não suportado. Use JPEG, PNG ou WEBP')
      return
    }

    setIsUploading(true)
    setError(null)

    // Preview local
    const reader = new FileReader()
    reader.onload = (e) => {
      setPreview(e.target?.result as string)
    }
    reader.readAsDataURL(file)

    // Upload via Server Action
    const formData = new FormData()
    formData.append('avatar', file)
    formData.append('userId', userId)

    const result = await uploadAvatar(formData)

    if (result.error) {
      setError(result.error)
      setPreview(currentAvatar || null)
    } else if (result.url) {
      setPreview(result.url)
    }

    setIsUploading(false)
    
    // Resetar input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-32 h-32 rounded-full overflow-hidden bg-gray-200">
        {preview ? (
          <Image 
            src={preview} 
            alt="Avatar" 
            fill 
            className="object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400">
            <span className="text-4xl">👤</span>
          </div>
        )}
        {isUploading && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <div className="w-8 h-8 border-4 border-white border-t-transparent rounded-full animate-spin"></div>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        id="avatar-upload"
      />

      <label 
        htmlFor="avatar-upload"
        className="px-4 py-2 bg-blue-500 text-white rounded-lg cursor-pointer hover:bg-blue-600 transition disabled:opacity-50"
      >
        {isUploading ? 'Enviando...' : 'Alterar Avatar'}
      </label>

      {error && (
        <p className="text-red-500 text-sm">{error}</p>
      )}
    </div>
  )
}
