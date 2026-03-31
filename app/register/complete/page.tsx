'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'motion/react'
import { User, Calendar, Phone, Briefcase, Loader2, CheckCircle } from 'lucide-react'

function CompleteProfileForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const userId = searchParams.get('userId')

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    birthday: '',
    whatsapp: '',
    position: 'OPERADOR_I',
    setor: '',
    shift: 'ADM',
    team: '',
    admissionDate: new Date().toISOString().split('T')[0],
    image: '',
    orgKey: '',
    smsCode: '',
  })
  const [age, setAge] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [smsSent, setSmsSent] = useState(false)
  const [smsVerified, setSmsVerified] = useState(false)
  const [sendingSms, setSendingSms] = useState(false)
  const [verifyingSms, setVerifyingSms] = useState(false)

  useEffect(() => {
    if (!userId) {
      router.push('/register')
    }
  }, [userId, router])

  const calculateAge = (birthDate: string) => {
    if (!birthDate) return null
    const today = new Date()
    const birth = new Date(birthDate)
    let age = today.getFullYear() - birth.getFullYear()
    const m = today.getMonth() - birth.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--
    }
    return age
  }

  const handleBirthdayChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setFormData({ ...formData, birthday: value })
    setAge(calculateAge(value))
  }

  const sendSmsCode = async () => {
    if (!formData.whatsapp) {
      setError('Por favor, insira o número do WhatsApp/Celular')
      return
    }
    setSendingSms(true)
    setError('')
    try {
      // Mock SMS sending
      await new Promise(resolve => setTimeout(resolve, 1500))
      setSmsSent(true)
      alert('Código SMS enviado! (Simulação: use o código 123456)')
    } catch (err: any) {
      setError('Erro ao enviar SMS')
    } finally {
      setSendingSms(false)
    }
  }

  const verifySmsCode = async () => {
    if (!formData.smsCode) {
      setError('Por favor, insira o código recebido')
      return
    }
    setVerifyingSms(true)
    setError('')
    try {
      // Mock SMS verification
      await new Promise(resolve => setTimeout(resolve, 1000))
      if (formData.smsCode === '123456') {
        setSmsVerified(true)
      } else {
        setError('Código inválido')
      }
    } catch (err: any) {
      setError('Erro ao verificar código')
    } finally {
      setVerifyingSms(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!smsVerified) {
      setError('Por favor, valide seu número de telefone via SMS primeiro')
      return
    }
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/register/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          ...formData,
          age,
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.message || 'Erro ao completar perfil')
      }

      // Success! Redirect to login
      router.push('/login?registered=true')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f5f4] p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-2xl bg-white rounded-3xl shadow-xl overflow-hidden border border-stone-200"
      >
        <div className="p-8">
          <div className="flex justify-center mb-8">
            <div className="w-16 h-16 bg-stone-900 rounded-2xl flex items-center justify-center">
              <User className="text-white w-8 h-8" />
            </div>
          </div>

          <h1 className="text-3xl font-bold text-center text-stone-900 mb-2">Completar Perfil</h1>
          <p className="text-center text-stone-500 mb-8">Passo 2: Informações profissionais e pessoais</p>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-stone-700 mb-2">Chave da Organização (Ex: bjja)</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="text"
                    required
                    value={formData.orgKey}
                    onChange={(e) => setFormData({ ...formData, orgKey: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                    placeholder="Chave fornecida pelo seu gestor"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Nome</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="text"
                    required
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                    placeholder="Seu nome"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Sobrenome</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="text"
                    required
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                    placeholder="Seu sobrenome"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Data de Nascimento</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="date"
                    required
                    value={formData.birthday}
                    onChange={handleBirthdayChange}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Idade (Calculada)</label>
                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    value={age !== null ? `${age} anos` : '--'}
                    className="w-full px-4 py-3 bg-stone-100 border border-stone-200 rounded-xl text-stone-500 outline-none"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-stone-700 mb-2">Celular / WhatsApp</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                    <input
                      type="tel"
                      required
                      disabled={smsVerified}
                      value={formData.whatsapp}
                      onChange={(e) => setFormData({ ...formData, whatsapp: e.target.value })}
                      className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none disabled:opacity-50"
                      placeholder="(00) 00000-0000"
                    />
                  </div>
                  {!smsVerified && (
                    <button
                      type="button"
                      onClick={sendSmsCode}
                      disabled={sendingSms || !formData.whatsapp}
                      className="px-6 bg-stone-900 text-white rounded-xl font-medium hover:bg-stone-800 transition-colors disabled:opacity-50"
                    >
                      {sendingSms ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enviar SMS'}
                    </button>
                  )}
                  {smsVerified && (
                    <div className="flex items-center gap-2 text-green-600 font-medium px-4">
                      <CheckCircle className="w-5 h-5" />
                      Verificado
                    </div>
                  )}
                </div>
              </div>

              {smsSent && !smsVerified && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="md:col-span-2"
                >
                  <label className="block text-sm font-medium text-stone-700 mb-2">Código SMS</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.smsCode}
                      onChange={(e) => setFormData({ ...formData, smsCode: e.target.value })}
                      className="flex-1 px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                      placeholder="Digite o código de 6 dígitos"
                    />
                    <button
                      type="button"
                      onClick={verifySmsCode}
                      disabled={verifyingSms || !formData.smsCode}
                      className="px-6 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
                    >
                      {verifyingSms ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Validar'}
                    </button>
                  </div>
                </motion.div>
              )}

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Cargo</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <select
                    value={formData.position}
                    onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none appearance-none"
                  >
                    <option value="DIRETOR">Diretor</option>
                    <option value="GERENTE">Gerente</option>
                    <option value="COORDENADOR">Coordenação</option>
                    <option value="SUPERVISOR">Supervisor</option>
                    <option value="ANALISTA">Analista</option>
                    <option value="LIDER">Líder</option>
                    <option value="OPERADOR_I">Operador I</option>
                    <option value="AUXILIAR_OPERACAO">Auxiliar de Operação</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Setor (Ex: Produção de Biodiesel)</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="text"
                    required
                    value={formData.setor}
                    onChange={(e) => setFormData({ ...formData, setor: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                    placeholder="Ex: Produção de Biodiesel"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-2">Turno</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <select
                    value={formData.shift}
                    onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none appearance-none"
                  >
                    <option value="A">Turno A</option>
                    <option value="B">Turno B</option>
                    <option value="C">Turno C</option>
                    <option value="ADM">Turno ADM</option>
                  </select>
                </div>
              </div>

              <div className="md:col-span-1">
                <label className="block text-sm font-medium text-stone-700 mb-2">Data de Admissão</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="date"
                    required
                    value={formData.admissionDate}
                    onChange={(e) => setFormData({ ...formData, admissionDate: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-stone-700 mb-2">URL da Foto de Perfil (Opcional)</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-5 h-5" />
                  <input
                    type="text"
                    value={formData.image}
                    onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                    className="w-full pl-11 pr-4 py-3 bg-stone-50 border border-stone-200 rounded-xl focus:ring-2 focus:ring-stone-900 focus:border-transparent transition-all outline-none"
                    placeholder="https://exemplo.com/foto.jpg"
                  />
                </div>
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
              className="w-full bg-stone-900 text-white py-4 rounded-xl font-semibold hover:bg-stone-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  Finalizar Cadastro
                  <CheckCircle className="w-5 h-5" />
                </>
              )}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  )
}

export default function CompleteProfilePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#f5f5f4]"><Loader2 className="w-10 h-10 animate-spin text-stone-900" /></div>}>
      <CompleteProfileForm />
    </Suspense>
  )
}
