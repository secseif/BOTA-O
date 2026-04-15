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
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
    
    console.log('🔑 Token bot:', botToken ? '✓ Configurado' : '✗ Faltando')
    console.log('🔑 Gemini key:', geminiKey ? `✓ Configurado (${geminiKey.substring(0, 10)}...)` : '✗ Faltando')

    if (!botToken || !geminiKey) {
      console.error('❌ Erro: TELEGRAM_BOT_TOKEN ou GEMINI_API_KEY não encontrados')
      return new Response(JSON.stringify({ error: 'Missing secrets' }), { status: 500, headers: corsHeaders })
    }

    const body = await req.json()
    console.log('📨 Mensagem recebida:', JSON.stringify(body))
    
    const message = body.message
    if (!message || !message.text) {
      return new Response(JSON.stringify({ ok: true }), { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      })
    }

    const chatId = message.chat.id
    const text = message.text

    if (text === '/start') {
      await sendMessage(botToken, chatId, '🤖 Olá! Eu sou o seu assistente de produção!\n\nEnvie uma descrição do que você quer criar:\n• "Limpar máquina todos os dias"\n• "Consertar motor quebrado na área 2"\n• "Fazer manutenção preventiva"')
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // USANDO MODELO CORRETO: gemini-1.5-pro (mais estável) ou gemini-pro
    console.log('🤖 Processando com Gemini...')
    
    // Tentativa 1: gemini-1.5-pro
    let geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=${geminiKey}`, {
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
          topP: 0.95,
          topK: 40
        }
      })
    })

    // Se falhar, tenta gemini-pro (versão mais antiga)
    if (!geminiResponse.ok) {
      console.log('⚠️ Tentando modelo gemini-pro...')
      geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-pro:generateContent?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: `${SYSTEM_PROMPT}\n\nUsuário: ${text}\n\nResposta JSON:`
            }]
          }],
          generationConfig: {
            temperature: 0.1
          }
        })
      })
    }

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text()
      console.error('❌ Erro Gemini:', errorText)
      await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Tente novamente em alguns segundos.')
      return new Response(JSON.stringify({ error: 'Gemini API error' }), { status: 500, headers: corsHeaders })
    }

    const geminiData = await geminiResponse.json()
    console.log('📥 Resposta Gemini completa:', JSON.stringify(geminiData, null, 2))
    
    // Extrair texto da resposta (formato diferente entre versões)
    let aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text
    if (!aiText && geminiData.candidates?.[0]?.output) {
      aiText = geminiData.candidates[0].output
    }
    
    if (!aiText) {
      console.error('❌ Resposta vazia do Gemini')
      await sendMessage(botToken, chatId, '❌ IA não conseguiu processar. Tente reformular sua mensagem.')
      return new Response(JSON.stringify({ error: 'Empty response' }), { status: 200, headers: corsHeaders })
    }
    
    console.log('📝 Texto da IA:', aiText)
    
    // Parse do JSON
    let data
    try {
      const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim()
      data = JSON.parse(cleanJson)
      console.log('✅ JSON parseado:', data)
    } catch (e) {
      console.error('❌ Erro parse JSON:', e)
      await sendMessage(botToken, chatId, `📝 *Entendi isso:*\n${aiText.substring(0, 300)}\n\nMas não consegui estruturar como JSON. Tente ser mais específico.`)
      return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 200, headers: corsHeaders })
    }

    // Validar tipo
    if (!data.type || (data.type !== 'ROUTINE' && data.type !== 'ACTION')) {
      await sendMessage(botToken, chatId, `🤔 *Não consegui classificar sua solicitação.*\n\nSua mensagem: "${text}"\n\nTente:\n• Criar rotina de [atividade] [frequência]\n• Criar ação para [problema] em [local]`)
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Conectar Supabase
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Buscar usuário/organização
    const { data: user } = await supabase.from('User').select('id').limit(1).single()
    const { data: org } = await supabase.from('Organization').select('id').limit(1).single()

    if (!user || !org) {
      console.warn('⚠️ Usuário ou organização não encontrados')
      // Apenas mostra o que a IA entendeu
      await sendMessage(botToken, chatId, `📋 *IA interpretou como ${data.type === 'ROUTINE' ? 'ROTINA' : 'AÇÃO'}*\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\n\n⚠️ Configure usuários no sistema para salvar automaticamente.`)
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Inserir no banco
    if (data.type === 'ROUTINE') {
      const { error: rError } = await supabase.from('Routine').insert({
        title: data.title,
        description: data.description || 'Criado via Telegram',
        setor: data.setor || 'Geral',
        frequency: data.frequency || 'DAILY',
        responsibleId: user.id,
        organizationId: org.id
      })
      
      if (rError) {
        console.error('❌ Erro ao salvar rotina:', rError)
        await sendMessage(botToken, chatId, `❌ Erro ao salvar no banco: ${rError.message}`)
      } else {
        await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n📌 ${data.title}\n⏰ Frequência: ${data.frequency}\n🏭 Setor: ${data.setor || 'Geral'}`)
      }
      
    } else if (data.type === 'ACTION') {
      const { error: aError } = await supabase.from('ActionPlan').insert({
        what: data.what,
        why: data.why || 'Não informado',
        where: data.where || 'Geral',
        when: data.when || new Date().toISOString().split('T')[0],
        how: data.how || 'Não informado',
        category: data.category || 'Geral',
        prioritySLA: data.prioritySLA || 'MEDIO_15D',
        whoId: user.id,
        leaderId: user.id,
        organizationId: org.id,
        status: 'EM_ANDAMENTO'
      })
      
      if (aError) {
        console.error('❌ Erro ao salvar ação:', aError)
        await sendMessage(botToken, chatId, `❌ Erro ao salvar no banco: ${aError.message}`)
      } else {
        await sendMessage(botToken, chatId, `🚀 *Ação Criada!*\n\n📌 ${data.what}\n🎯 Prioridade: ${data.prioritySLA || 'MÉDIO'}\n📍 Local: ${data.where || 'Geral'}`)
      }
    }

    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    
  } catch (err) {
    console.error('❌ Erro geral:', err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders })
  }
})

async function sendMessage(token: string, chatId: number, text: string) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
        parse_mode: 'Markdown'
      })
    })
    if (!response.ok) {
      const error = await response.text()
      console.error('❌ Erro Telegram:', error)
    }
  } catch (err) {
    console.error('❌ Falha ao enviar mensagem:', err)
  }
}
