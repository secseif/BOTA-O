import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const SYSTEM_PROMPT = `
Você é um assistente de automação industrial especializado em 5W2H e Gestão de Rotinas.
Sua tarefa é identificar se o usuário quer criar uma "ROTINA" (algo repetitivo) ou um "PLANO_DE_ACAO" (uma ação específica 5W2H).

Retorne APENAS um JSON válido.

Se for ROTINA:
{
  "type": "ROUTINE",
  "title": string,
  "description": string,
  "frequency": "DAILY" | "WEEKLY" | "MONTHLY",
  "setor": string,
  "items": string[]
}

Se for PLANO_DE_ACAO (Ação):
{
  "type": "ACTION",
  "what": string (O que será feito),
  "why": string (Por que será feito),
  "where": string (Onde será feito),
  "when": string (Data sugerida em formato YYYY-MM-DD),
  "how": string (Como será feito),
  "category": string,
  "prioritySLA": "URGENTE_24H" | "IMPORTANTE_7D" | "MEDIO_15D"
}
`;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()

    if (!geminiKey) {
      console.error('ERRO: GEMINI_API_KEY não encontrada nos Secrets do Supabase.')
      return new Response(JSON.stringify({ error: 'Gemini Key missing' }), { status: 500, headers: corsHeaders })
    }

    console.log(`Chave Gemini carregada. Tamanho: ${geminiKey.length}. Começa com: ${geminiKey.substring(0, 4)}...`)

    const body = await req.json()
    console.log('Mensagem recebida do Telegram:', JSON.stringify(body))
    
    const message = body.message
    if (!message || !message.text) return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

    const chatId = message.chat.id
    const text = message.text

    if (text === '/start') {
      await sendMessage(botToken, chatId, 'Olá! Eu sou o seu assistente de produção via Supabase Edge Functions.\n\nVocê pode:\n1. Criar **Rotinas**\n2. Criar **Ações (5W2H)**')
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Gemini Processing via Fetch (Mais estável que o SDK no Deno)
    console.log('🤖 Processando com Gemini via Fetch...')
    
    const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${geminiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: `${SYSTEM_PROMPT}\n\nUsuário: ${text}\n\nResposta JSON:`
          }]
        }],
        generationConfig: {
          temperature: 0.1,
        }
      })
    })

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text()
      console.error('❌ Erro Gemini:', errorText)
      await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Tente novamente em alguns segundos.')
      return new Response(JSON.stringify({ error: 'Gemini API error' }), { status: 500, headers: corsHeaders })
    }

    const geminiData = await geminiResponse.json()
    const aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text
    
    if (!aiText) {
      console.error('❌ Resposta vazia do Gemini')
      await sendMessage(botToken, chatId, '❌ IA não conseguiu processar. Tente reformular sua mensagem.')
      return new Response(JSON.stringify({ error: 'Empty response' }), { status: 200, headers: corsHeaders })
    }
    
    console.log('📝 Texto da IA:', aiText)
    
    const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim()
    const data = JSON.parse(cleanJson)

    // Get Default User/Org (Using Supabase Client)
    const { data: user } = await supabase.from('User').select('id').limit(1).single()
    const { data: org } = await supabase.from('Organization').select('id').limit(1).single()

    if (!user || !org) {
      await sendMessage(botToken, chatId, 'Erro: Usuário ou Organização não encontrados no banco.')
      return new Response(JSON.stringify({ error: 'Config missing' }), { status: 200, headers: corsHeaders })
    }

    if (data.type === 'ROUTINE') {
      const { data: routine, error: rError } = await supabase.from('Routine').insert({
        title: data.title,
        description: data.description || 'Via Telegram Edge',
        setor: data.setor || 'Geral',
        frequency: data.frequency || 'DAILY',
        responsibleId: user.id,
        organizationId: org.id
      }).select().single()

      if (routine && data.items) {
        await supabase.from('ChecklistItem').insert(
          data.items.map((i: string) => ({
            routineId: routine.id,
            description: i
          }))
        )
      }
      await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n*Título:* ${data.title}`)
    } else if (data.type === 'ACTION') {
      await supabase.from('ActionPlan').insert({
        what: data.what,
        why: data.why || 'Não informado',
        where: data.where || 'Geral',
        when: data.when || new Date().toISOString(),
        how: data.how || 'Não informado',
        category: data.category || 'Geral',
        prioritySLA: data.prioritySLA || 'MEDIO_15D',
        whoId: user.id,
        leaderId: user.id,
        organizationId: org.id,
        status: 'EM_ANDAMENTO'
      })
      await sendMessage(botToken, chatId, `🚀 *Ação Criada!*\n\n*O que:* ${data.what}`)
    }

    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
  } catch (err) {
    console.error(err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders })
  }
})

async function sendMessage(token: string, chatId: number, text: string) {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'Markdown'
    })
  })
}
