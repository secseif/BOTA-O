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
    // 1. Pegar variáveis de ambiente
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim()
    
    console.log('🔑 Token bot:', botToken ? '✓ Configurado' : '✗ Faltando')
    console.log('🔑 Gemini key:', geminiKey ? `✓ Configurado (${geminiKey.substring(0, 10)}...)` : '✗ Faltando')

    if (!botToken || !geminiKey) {
      console.error('❌ Erro: TELEGRAM_BOT_TOKEN ou GEMINI_API_KEY não encontrados')
      return new Response(JSON.stringify({ error: 'Missing secrets' }), { status: 500, headers: corsHeaders })
    }

    // 2. Parse do body do Telegram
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

    // 3. Comando /start
    if (text === '/start') {
      await sendMessage(botToken, chatId, '🤖 Olá! Eu sou o seu assistente de produção!\n\nEnvie uma descrição do que você quer criar:\n• "Limpar máquina todos os dias"\n• "Consertar motor quebrado na área 2"')
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // 4. Usar API do Gemini com fetch direto (evita problemas do SDK)
    console.log('🤖 Processando com Gemini...')
    
    const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`, {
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
          responseMimeType: "application/json"
        }
      })
    })

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text()
      console.error('❌ Erro Gemini:', errorText)
      await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Tente novamente.')
      return new Response(JSON.stringify({ error: 'Gemini API error' }), { status: 500, headers: corsHeaders })
    }

    const geminiData = await geminiResponse.json()
    const aiText = geminiData.candidates[0]?.content?.parts[0]?.text || '{}'
    console.log('📝 Resposta Gemini:', aiText)
    
    // 5. Parse do JSON
    let data
    try {
      const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim()
      data = JSON.parse(cleanJson)
    } catch (e) {
      console.error('❌ Erro parse JSON:', e)
      await sendMessage(botToken, chatId, '❌ Não consegui entender. Tente ser mais específico.')
      return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 200, headers: corsHeaders })
    }

    // 6. Conectar Supabase
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // 7. Buscar usuário/organização (opcional - pode criar placeholder)
    const { data: user } = await supabase.from('User').select('id').limit(1).single()
    const { data: org } = await supabase.from('Organization').select('id').limit(1).single()

    if (!user || !org) {
      console.warn('⚠️ Usuário ou organização não encontrados, criando placeholder')
      // Se não tiver usuário, cria um placeholder ou apenas responde
      await sendMessage(botToken, chatId, `📋 *Análise da IA:*\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``)
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // 8. Inserir no banco
    if (data.type === 'ROUTINE') {
      const { error: rError } = await supabase.from('Routine').insert({
        title: data.title,
        description: data.description || 'Via Telegram',
        setor: data.setor || 'Geral',
        frequency: data.frequency || 'DAILY',
        responsibleId: user.id,
        organizationId: org.id
      })
      
      if (rError) throw rError
      await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n📌 ${data.title}\n⏰ Frequência: ${data.frequency}`)
      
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
      
      if (aError) throw aError
      await sendMessage(botToken, chatId, `🚀 *Ação Criada!*\n\n📌 ${data.what}\n🎯 Prioridade: ${data.prioritySLA}`)
    }

    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    
  } catch (err) {
    console.error('❌ Erro geral:', err)
    try {
      const body = await req.json()
      const chatId = body.message?.chat?.id
      if (chatId && Deno.env.get('TELEGRAM_BOT_TOKEN')) {
        await sendMessage(Deno.env.get('TELEGRAM_BOT_TOKEN')!, chatId, '❌ Ocorreu um erro interno. Tente novamente.')
      }
    } catch (e) {}
    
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
      console.error('❌ Erro ao enviar mensagem:', await response.text())
    }
  } catch (err) {
    console.error('❌ Falha ao enviar mensagem:', err)
  }
}
