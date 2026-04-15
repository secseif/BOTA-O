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

Exemplos:
Usuário: "quero limpar a máquina todos os dias"
Resposta: {"type":"ROUTINE","title":"Limpeza da máquina","description":"Realizar limpeza diária","frequency":"DAILY","setor":"Produção","items":["Limpar superfície","Verificar lubrificação"]}

Usuário: "consertar motor quebrado na área 2 até amanhã"
Resposta: {"type":"ACTION","what":"Consertar motor","why":"Motor quebrado","where":"Área 2","when":"2026-04-16","how":"Substituir motor defeituoso","category":"Manutenção","prioritySLA":"URGENTE_24H"}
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
      await sendMessage(botToken, chatId, '🤖 *Bem-vindo ao Assistente de Produção!*\n\nEnvie uma descrição do que você quer criar:\n\n📋 *Exemplos:*\n• "Criar rotina de limpeza das máquinas todos os dias"\n• "Consertar motor quebrado na área 2 com urgência"\n• "Fazer manutenção preventiva toda semana"')
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // USANDO API V1 COM MODELO CORRETO
    console.log('🤖 Processando com Gemini API v1...')
    
    // Modelos disponíveis na API v1: gemini-1.5-flash, gemini-1.5-pro, gemini-1.0-pro
    const model = "gemini-1.5-flash" // Mais rápido e barato
    
    const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1/models/${model}:generateContent?key=${geminiKey}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: SYSTEM_PROMPT }]
          },
          {
            role: "user", 
            parts: [{ text: `Usuário: ${text}` }]
          },
          {
            role: "user",
            parts: [{ text: "Responda APENAS com o JSON, sem explicações adicionais." }]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          topP: 0.95,
          topK: 40,
          maxOutputTokens: 1024
        }
      })
    })

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text()
      console.error('❌ Erro Gemini:', errorText)
      
      // Se falhar, tenta o modelo gemini-1.0-pro
      console.log('⚠️ Tentando modelo gemini-1.0-pro...')
      const fallbackResponse = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.0-pro:generateContent?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${SYSTEM_PROMPT}\n\nUsuário: ${text}\n\nJSON:` }] }],
          generationConfig: { temperature: 0.1 }
        })
      })
      
      if (!fallbackResponse.ok) {
        const fallbackError = await fallbackResponse.text()
        console.error('❌ Fallback também falhou:', fallbackError)
        await sendMessage(botToken, chatId, '❌ Erro ao conectar com IA. Tente novamente em alguns instantes.')
        return new Response(JSON.stringify({ error: 'Gemini API error' }), { status: 500, headers: corsHeaders })
      }
      
      const fallbackData = await fallbackResponse.json()
      const aiText = fallbackData.candidates?.[0]?.content?.parts?.[0]?.text || '{}'
      console.log('📝 Resposta (fallback):', aiText)
      
      // Processar resposta do fallback
      await processAIResponse(aiText, chatId, botToken, text)
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    const geminiData = await geminiResponse.json()
    console.log('📥 Resposta Gemini:', JSON.stringify(geminiData, null, 2))
    
    const aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || '{}'
    console.log('📝 Texto da IA:', aiText)
    
    await processAIResponse(aiText, chatId, botToken, text)
    
    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    
  } catch (err) {
    console.error('❌ Erro geral:', err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders })
  }
})

async function processAIResponse(aiText: string, chatId: number, botToken: string, originalText: string) {
  try {
    // Parse do JSON
    let cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim()
    // Tentar extrair JSON se tiver texto ao redor
    const jsonMatch = cleanJson.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      cleanJson = jsonMatch[0]
    }
    
    const data = JSON.parse(cleanJson)
    console.log('✅ JSON parseado:', data)
    
    // Validar tipo
    if (!data.type || (data.type !== 'ROUTINE' && data.type !== 'ACTION')) {
      await sendMessage(botToken, chatId, `🤔 *Não consegui classificar sua solicitação.*\n\nMensagem: "${originalText}"\n\nTente ser mais específico como nos exemplos.`)
      return
    }
    
    // Conectar Supabase
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )
    
    // Buscar usuário/organização (criar se não existir)
    let { data: user } = await supabase.from('User').select('id').limit(1).single()
    let { data: org } = await supabase.from('Organization').select('id').limit(1).single()
    
    // Se não tiver usuário, cria um padrão
    if (!user) {
      console.log('📝 Criando usuário padrão...')
      const { data: newUser, error: userError } = await supabase
        .from('User')
        .insert({ name: 'Telegram User', email: `telegram_${chatId}@example.com` })
        .select()
        .single()
      
      if (!userError && newUser) {
        user = newUser
      }
    }
    
    if (!org) {
      console.log('📝 Criando organização padrão...')
      const { data: newOrg, error: orgError } = await supabase
        .from('Organization')
        .insert({ name: 'Default Organization' })
        .select()
        .single()
      
      if (!orgError && newOrg) {
        org = newOrg
      }
    }
    
    if (!user || !org) {
      // Apenas mostra o que a IA entendeu
      await sendMessage(botToken, chatId, `📋 *IA interpretou como ${data.type === 'ROUTINE' ? 'ROTINA' : 'AÇÃO'}*\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``)
      return
    }
    
    // Inserir no banco
    if (data.type === 'ROUTINE') {
      const { data: routine, error: rError } = await supabase
        .from('Routine')
        .insert({
          title: data.title,
          description: data.description || 'Criado via Telegram',
          setor: data.setor || 'Geral',
          frequency: data.frequency || 'DAILY',
          responsibleId: user.id,
          organizationId: org.id
        })
        .select()
        .single()
      
      if (rError) {
        console.error('❌ Erro ao salvar rotina:', rError)
        await sendMessage(botToken, chatId, `❌ Erro ao salvar: ${rError.message}`)
      } else {
        await sendMessage(botToken, chatId, `✅ *Rotina Criada com Sucesso!*\n\n📌 *Título:* ${data.title}\n⏰ *Frequência:* ${data.frequency}\n🏭 *Setor:* ${data.setor || 'Geral'}\n\n📝 *Itens do Checklist:*\n${data.items?.map((item: string, i: number) => `${i+1}. ${item}`).join('\n') || 'Não especificado'}`)
      }
      
    } else if (data.type === 'ACTION') {
      const { error: aError } = await supabase
        .from('ActionPlan')
        .insert({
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
        await sendMessage(botToken, chatId, `❌ Erro ao salvar: ${aError.message}`)
      } else {
        let priorityEmoji = "🟢"
        if (data.prioritySLA === "URGENTE_24H") priorityEmoji = "🔴"
        else if (data.prioritySLA === "IMPORTANTE_7D") priorityEmoji = "🟠"
        
        await sendMessage(botToken, chatId, `🚀 *Ação Criada com Sucesso!*\n\n${priorityEmoji} *O que:* ${data.what}\n❓ *Por que:* ${data.why}\n📍 *Onde:* ${data.where}\n📅 *Quando:* ${data.when}\n🔧 *Como:* ${data.how}\n📂 *Categoria:* ${data.category}\n⚡ *Prioridade:* ${data.prioritySLA || 'MÉDIO'}`)
      }
    }
    
  } catch (err) {
    console.error('❌ Erro no processamento:', err)
    await sendMessage(botToken, chatId, `📝 *Entendi sua mensagem, mas não consegui estruturar como JSON.*\n\nResposta da IA:\n${aiText.substring(0, 300)}\n\nTente reformular sua solicitação.`)
  }
}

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
