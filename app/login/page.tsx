'use client'

import { useState, useActionState } from 'react'
import { login } from '@/app/actions/auth'
import { motion } from 'motion/react'
import { LogIn, Mail, Lock, Loader2 } from 'lucide-react'
import Link from 'next/link'

export default function LoginPage() {
  const [error, setError] = useState('')
  const [state, loginAction, isPending] = useActionState(async (prevState: any, formData: FormData) => {
    setError('')
    const result = await login(formData)
    if (result?.error) {
      setError(result.error)
      return { error: result.error }
    }
    return { error: null }
  }, { error: null })

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f5f4] p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden border border-stone-200"
      >
        <div className="p-8">
          <div className="flex justify-center mb-8">
            <div className="w-16 h-16 bg-stone-900 rounded-2xl flex items-center justify-center">
              <LogIn className="text-white w-8 h-8" />
            </div>
          </div>

          <h1 className="text-3xl font-bold text-center text-stone-900 mb-2">Bem-vindo</h1>
          <p className="text-center text-stone-500 mb-8">Acesse sua conta para gerenciar planos</p>

          <form action={loginAction} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-2">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                <input
                  type="email"
                  name="email"
                  required
                  className="w-full pl-11 pr-4 py-3 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-stone-900 transition-all outline-none text-stone-900 font-semibold"
                  placeholder="seu@email.com"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="block text-sm font-medium text-stone-700">Senha</label>
                <Link
                  href="/esqueci-senha"
                  className="text-xs font-semibold text-stone-600 hover:text-stone-900 hover:underline transition-colors animate-fade-in"
                >
                  Esqueceu sua senha?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                <input
                  type="password"
                  name="password"
                  required
                  className="w-full pl-11 pr-4 py-3 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-stone-900 transition-all outline-none text-stone-900 font-semibold"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {error && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-red-500 text-sm text-center"
              >
                {error}
              </motion.p>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {isPending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                'Entrar'
              )}
            </button>
          </form>

          <div className="mt-8 pt-8 border-t border-stone-100 text-center">
            <p className="text-stone-500">
              Não tem uma conta?{' '}
              <Link href="/register" className="text-stone-900 font-semibold hover:underline">
                Cadastre-se
              </Link>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
