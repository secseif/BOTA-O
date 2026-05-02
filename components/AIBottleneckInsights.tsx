'use client'

import { useState, useEffect } from 'react'
import { GoogleGenAI } from '@google/genai'
import { getBottleneckRawData } from '@/app/actions/ai-stats'
import { Sparkles, Loader2, AlertCircle, ChevronRight } from 'lucide-react'
import { motion, AnimatePresence } from 'motion/react'

export function AIBottleneckInsights() {
  const [insight, setInsight] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const analyzeBottlenecks = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await getBottleneckRawData()
      if (!data || data.totalOverdue === 0) {
        setInsight("✅ Nenhuma ação atrasada detectada. Sistema em dia!")
        setIsLoading(false)
        return
      }

      // Inicializa Gemini (o apiKey é configurado automaticamente pela plataforma no ambiente de preview)
      const ai = new GoogleGenAI({ 
        apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY || '' 
      })

      const prompt = `Analise os seguintes dados de ações atrasadas em uma indústria e identifique os 3 principais gargalos de forma extremamente curta e direta (bullet points).
      Tome cuidado para ser técnico e produtivo.
      
      DADOS:
      - Total atrasadas: ${data.totalOverdue}
      - Por Turno: ${JSON.stringify(data.byShift)}
      - Por Categoria: ${JSON.stringify(data.byCategory)}
      - Exemplos de ações: ${JSON.stringify(data.sampleActions)}
      
      FORMATO: Maximo 3 frases curtas, separadas por pontos. Foco em "Turno X tem X% mais atrasos" ou "Categoria Y é o maior problema".`

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt
      })

      if (response.text) {
        setInsight(response.text)
      }
    } catch (err) {
      console.error('AI Insights Error:', err)
      setError("Não foi possível gerar análise agora.")
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    analyzeBottlenecks()
  }, [])

  return (
    <div className="bg-[#0f1115] rounded-[2.5rem] border border-blue-500/10 p-8 shadow-2xl relative overflow-hidden group">
      {/* Background decoration */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 blur-[80px] -mr-32 -mt-32 rounded-full group-hover:bg-blue-500/10 transition-colors" />
      
      <div className="relative z-10">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-blue-400 animate-pulse" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white uppercase italic tracking-tighter">Insights de <span className="text-blue-400">Inteligência Artificial</span></h3>
              <p className="text-[10px] text-white/40 uppercase font-black tracking-widest">Análise preditiva de gargalos e performance</p>
            </div>
          </div>
          
          <button 
            onClick={analyzeBottlenecks}
            disabled={isLoading}
            className="text-[10px] font-black uppercase text-blue-400/60 hover:text-blue-400 flex items-center gap-1 transition-colors disabled:opacity-30"
          >
            {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Atualizar'}
          </button>
        </div>

        <div className="min-h-[80px] flex items-center">
          <AnimatePresence mode="wait">
            {isLoading ? (
              <motion.div 
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-3 text-white/30 italic text-sm"
              >
                <div className="flex gap-1">
                  <span className="w-1 h-1 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1 h-1 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1 h-1 bg-blue-500 rounded-full animate-bounce" />
                </div>
                Processando dados industriais...
              </motion.div>
            ) : error ? (
              <motion.div 
                key="error"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex items-center gap-2 text-error text-xs font-bold"
              >
                <AlertCircle className="w-4 h-4" />
                {error}
              </motion.div>
            ) : (
              <motion.div 
                key="content"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-3"
              >
                {insight?.split('.').filter(Boolean).map((line, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="w-5 h-5 rounded-lg bg-white/5 flex items-center justify-center shrink-0 mt-0.5">
                      <ChevronRight className="w-3 h-3 text-blue-500" />
                    </div>
                    <p className="text-sm text-white/80 font-medium leading-relaxed italic">
                      {line.trim()}
                    </p>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
