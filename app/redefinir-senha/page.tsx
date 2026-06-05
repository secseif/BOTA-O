'use client'
import { useState, useEffect, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { Lock, Loader2, CheckCircle2, AlertCircle, KeyRound, ArrowRight } from 'lucide-react'
import Link from 'next/link'

function ResetPasswordFormContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const email = searchParams.get('email') || ''
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [verifying, setVerifying] = useState(true)
  const [isValidToken, setIsValidToken] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  // Verify the token on load
  useEffect(() => {
    async function verifyToken() {
      if (!email || !token) {
        setError('Parâmetros de recuperação inválidos. Solicite um novo link.')
        setVerifying(false)
        return
      }

      try {
        const response = await fetch('/api/auth/reset-password/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, token }),
        })

        if (response.ok) {
          setIsValidToken(true)
        } else {
          const data = await response.json()
          setError(data.message || 'Link inválido ou expirado. Por favor, solicite a redefinição novamente.')
        }
      } catch (err) {
        setError('Erro ao verificar validade do link.')
      } finally {
        setVerifying(false)
      }
    }

    verifyToken()
  }, [email, token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (password.length < 6) {
      setError('A senha deve conter pelo menos 6 caracteres.')
      setLoading(false)
      return
    }

    if (password !== confirmPassword) {
      setError('As senhas não coincidem.')
      setLoading(false)
      return
    }

    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token, password }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Ocorreu um erro ao redefinir sua senha.')
      }

      setSuccess(true)
    } catch (err: any) {
      setError(err.message || 'Não foi possível redefinir a senha.')
    } finally {
      setLoading(false)
    }
  }

  if (verifying) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <Loader2 className="w-12 h-12 text-stone-900 animate-spin mb-4" />
        <p className="text-stone-500 font-semibold text-sm">Verificando link de segurança...</p>
      </div>
    )
  }

  return (
    <AnimatePresence mode="wait">
      {error && !isValidToken ? (
        <motion.div
          key="invalid-token"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center py-4"
        >
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 bg-red-100 rounded-2xl flex items-center justify-center">
              <AlertCircle className="text-red-600 w-8 h-8" />
            </div>
          </div>

          <h1 className="text-2xl font-bold text-stone-900 mb-2">Link Inválido</h1>
          <p className="text-stone-600 mb-8 font-medium">
            {error}
          </p>

          <Link
            href="/esqueci-senha"
            className="inline-block w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors"
          >
            Solicitar Novo Link
          </Link>
        </motion.div>
      ) : !success ? (
        <motion.div
          key="reset-form"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
        >
          <div className="flex justify-center mb-8">
            <div className="w-16 h-16 bg-stone-900 rounded-2xl flex items-center justify-center">
              <Lock className="text-white w-8 h-8" />
            </div>
          </div>

          <h1 className="text-3xl font-bold text-center text-stone-900 mb-2">Nova Senha</h1>
          <p className="text-center text-stone-500 mb-8 font-medium">
            Crie sua nova senha de acesso abaixo.
          </p>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-2">Nova Senha</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-stone-900 transition-all outline-none text-stone-900 font-semibold"
                  placeholder="Mínimo 6 caracteres"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-700 mb-2">Confirmar Nova Senha</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-stone-900 transition-all outline-none text-stone-900 font-semibold"
                  placeholder="Repita sua senha"
                />
              </div>
            </div>

            {error && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-red-500 text-sm text-center font-medium"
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
                'Salvar Nova Senha'
              )}
            </button>
          </form>
        </motion.div>
      ) : (
        <motion.div
          key="reset-success"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center"
        >
          <div className="flex justify-center mb-8">
            <div className="w-16 h-16 bg-emerald-100 rounded-2xl flex items-center justify-center">
              <CheckCircle2 className="text-emerald-600 w-8 h-8" />
            </div>
          </div>

          <h1 className="text-2xl font-bold text-stone-900 mb-2">Senha Alterada!</h1>
          <p className="text-stone-600 mb-8 font-medium">
            Sua senha foi redefinida com sucesso. Agora você já pode acessar sua conta utilizando a nova credencial.
          </p>

          <Link
            href="/login"
            className="inline-flex w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors items-center justify-center gap-2"
          >
            Ir para o Login
            <ArrowRight className="w-5 h-5" />
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f5f4] p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden border border-stone-200 p-8">
        <Suspense fallback={
          <div className="flex flex-col items-center justify-center py-12">
            <Loader2 className="w-12 h-12 text-stone-900 animate-spin mb-4" />
            <p className="text-stone-500 font-semibold text-sm">Carregando formulário...</p>
          </div>
        }>
          <ResetPasswordFormContent />
        </Suspense>
      </div>
    </div>
  )
}
