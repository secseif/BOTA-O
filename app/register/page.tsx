'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { UserPlus, Mail, Lock, Loader2, ArrowRight, Building2, Phone, Briefcase, CheckCircle, ShieldCheck } from 'lucide-react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'

export default function RegisterPage() {
  const [step, setStep] = useState(1) // 1: Form, 2: Phone Verification, 3: Success
  const [email, setEmail] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [organizationCode, setOrganizationCode] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [setor, setSetor] = useState('')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [userId, setUserId] = useState('')
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (email !== confirmEmail) {
      setError('Os emails não coincidem')
      setLoading(false)
      return
    }

    if (password !== confirmPassword) {
      setError('As senhas não coincidem')
      setLoading(false)
      return
    }

    try {
      // Step 1: Create user in Prisma
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email, 
          confirmEmail, 
          password, 
          confirmPassword, 
          whatsapp, 
          organizationCode, 
          setor
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Erro ao criar conta')
      }

      setUserId(data.userId)

      // Step 2: Trigger Supabase Email Verification (Optional but good for UX)
      // Note: Supabase signUp will send the email automatically if configured
      await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            organizationCode,
            setor,
            whatsapp
          }
        }
      })

      // Move to phone verification step
      setStep(2)
      alert('Código de verificação enviado para o seu celular! (Simulação: use 123456)')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      // Mock OTP verification
      if (otp === '123456') {
        // Update phone verification status in Prisma
        await fetch('/api/register/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            isPhoneVerified: true,
            // We need to provide other required fields for the current API
            firstName: 'Novo',
            lastName: 'Colaborador',
            birthday: '2000-01-01',
            whatsapp,
            position: 'OPERADOR_I',
            setor,
            admissionDate: new Date().toISOString().split('T')[0],
            orgKey: organizationCode.toLowerCase() // Assuming slug is used as key
          }),
        })
        setStep(3)
      } else {
        setError('Código de verificação inválido')
      }
    } catch (err: any) {
      setError('Erro ao verificar código')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f5f4] p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden border border-stone-200"
      >
        <div className="p-8">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
              >
                <div className="flex justify-center mb-8">
                  <div className="w-16 h-16 bg-stone-900 rounded-2xl flex items-center justify-center">
                    <UserPlus className="text-white w-8 h-8" />
                  </div>
                </div>

                <h1 className="text-3xl font-bold text-center text-stone-900 mb-2">Criar Conta</h1>
                <p className="text-center text-stone-500 mb-8">Preencha seus dados para começar</p>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-stone-700 mb-1">Código da Organização</label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="text"
                          required
                          value={organizationCode}
                          onChange={(e) => setOrganizationCode(e.target.value.toUpperCase())}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="Ex: BJJA"
                        />
                      </div>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-stone-700 mb-1">Setor</label>
                      <div className="relative">
                        <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="text"
                          required
                          value={setor}
                          onChange={(e) => setSetor(e.target.value)}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="Ex: Produção"
                        />
                      </div>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-stone-700 mb-1">Email</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="seu@email.com"
                        />
                      </div>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-stone-700 mb-1">Confirmar Email</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="email"
                          required
                          value={confirmEmail}
                          onChange={(e) => setConfirmEmail(e.target.value)}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="Confirme seu email"
                        />
                      </div>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-stone-700 mb-1">Celular / WhatsApp</label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="tel"
                          required
                          value={whatsapp}
                          onChange={(e) => setWhatsapp(e.target.value)}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="(00) 00000-0000"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-stone-700 mb-1">Senha</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="••••••••"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-stone-700 mb-1">Confirmar Senha</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                        <input
                          type="password"
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full pl-11 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none text-stone-900 font-medium"
                          placeholder="••••••••"
                        />
                      </div>
                    </div>
                  </div>

                  {error && (
                    <p className="text-red-500 text-sm text-center">{error}</p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                  >
                    {loading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        Cadastrar
                        <ArrowRight className="w-5 h-5" />
                      </>
                    )}
                  </button>
                </form>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="text-center"
              >
                <div className="flex justify-center mb-8">
                  <div className="w-16 h-16 bg-blue-100 rounded-2xl flex items-center justify-center">
                    <ShieldCheck className="text-blue-600 w-8 h-8" />
                  </div>
                </div>

                <h1 className="text-2xl font-bold text-stone-900 mb-2">Verificação de Celular</h1>
                <p className="text-stone-500 mb-8">Enviamos um código para o número {whatsapp}. Digite-o abaixo para confirmar.</p>

                <form onSubmit={handleVerifyOtp} className="space-y-6">
                  <div>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      className="w-full text-center text-3xl tracking-[0.5em] font-bold py-4 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent outline-none"
                      placeholder="000000"
                    />
                  </div>

                  {error && (
                    <p className="text-red-500 text-sm">{error}</p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                  >
                    {loading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      'Verificar Código'
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-stone-500 hover:text-stone-900 text-sm font-medium"
                  >
                    Voltar e corrigir dados
                  </button>
                </form>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center"
              >
                <div className="flex justify-center mb-8">
                  <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center">
                    <CheckCircle className="text-green-600 w-8 h-8" />
                  </div>
                </div>

                <h1 className="text-2xl font-bold text-stone-900 mb-2">Cadastro Quase Pronto!</h1>
                <p className="text-stone-600 mb-6">
                  Sua conta foi criada com sucesso. Agora, por favor, <strong>verifique seu e-mail</strong> ({email}) para ativar seu acesso.
                </p>
                
                <div className="bg-blue-50 p-4 rounded-2xl text-blue-700 text-sm mb-8">
                  O Supabase enviou um link de confirmação. Clique nele para poder fazer login.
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

          {step === 1 && (
            <div className="mt-8 pt-8 border-t border-stone-100 text-center">
              <p className="text-stone-500">
                Já tem uma conta?{' '}
                <Link href="/login" className="text-stone-900 font-semibold hover:underline">
                  Faça login
                </Link>
              </p>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

