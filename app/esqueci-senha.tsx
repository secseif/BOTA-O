'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Mail, ArrowLeft, Loader2, KeyRound, CheckCircle2 } from 'lucide-react'
import Link from 'next/link'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Ocorreu um erro ao solicitar redefinição.')
      }

      setSuccess(true)
    } catch (err: any) {
      setError(err.message || 'Falha ao solicitar redefinição de senha.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f5f4] p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden border border-stone-200"
      >
        <div className="p-8">
          <AnimatePresence mode="wait">
            {!success ? (
              <motion.div
                key="request-form"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
              >
                <div className="flex justify-center mb-8">
                  <div className="w-16 h-16 bg-stone-900 rounded-2xl flex items-center justify-center">
                    <KeyRound className="text-white w-8 h-8" />
                  </div>
                </div>

                <h1 className="text-3xl font-bold text-center text-stone-900 mb-2">Recuperar Senha</h1>
                <p className="text-center text-stone-500 mb-8 font-medium">
                  Insira seu e-mail cadastrado para receber as instruções de recuperação.
                </p>

                <form onSubmit={handleSubmit} className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-2">Email</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full pl-11 pr-4 py-3 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-stone-900 transition-all outline-none text-stone-900 font-semibold"
                        placeholder="seu@email.com"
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
                    disabled={loading}
                    className="w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-70 cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      'Enviar Link de Recuperação'
                    )}
                  </button>
                </form>

                <div className="mt-8 pt-6 border-t border-stone-100 text-center">
                  <Link href="/login" className="inline-flex items-center gap-2 text-stone-500 hover:text-stone-950 font-semibold transition-colors">
                    <ArrowLeft className="w-4 h-4" />
                    Voltar para o Login
                  </Link>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="request-success"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center"
              >
                <div className="flex justify-center mb-8">
                  <div className="w-16 h-16 bg-emerald-100 rounded-2xl flex items-center justify-center">
                    <CheckCircle2 className="text-emerald-600 w-8 h-8" />
                  </div>
                </div>

                <h1 className="text-2xl font-bold text-stone-900 mb-2">E-mail Enviado!</h1>
                <p className="text-stone-600 mb-6 font-medium">
                  Se o e-mail <strong>{email}</strong> estiver cadastrado no sistema, você receberá um link de redefinição de senha em alguns minutos.
                </p>

                <div className="bg-stone-50 border border-stone-200 p-4 rounded-2xl text-stone-600 text-sm mb-8 font-medium">
                  Por favor, verifique também sua caixa de spam se não encontrar o e-mail na caixa de entrada principal.
                </div>

                <Link
                  href="/login"
                  className="inline-block w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors"
                >
                  Ir para o Login
                </Link>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  )
}
