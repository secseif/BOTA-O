import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const SYSTEM_PROMPT = `
Você é um assistente de automação industrial especializado em 5W2H e Gestão de Rotinas.
Sua tarefa é identificar se o usuário quer criar uma "ROTINA" (algo repetitivo) ou um "PLANO_DE_ACAO" (uma ação específica 5W2H).

Se for CONCLUSAO_DE_ROTINA:
{
  "type": "COMPLETION",
  "routineTitle": string (O título ou parte do título da rotina que foi concluída)
}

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

    // Lógica de Confirmação de Rotina
    if (text.startsWith('/concluir_')) {
      const routineId = text.split('_')[1]
      console.log(`✅ Confirmando execução da rotina: ${routineId}`)

      // Buscar a rotina
      const { data: routine, error: fetchError } = await supabase
        .from('Routine')
        .select('*')
        .eq('id', routineId)
        .single()

      if (fetchError || !routine) {
        await sendMessage(botToken, chatId, '❌ Rotina não encontrada ou erro ao buscar.')
        return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
      }

      // Calcular próxima execução
      const calculateNext = (freq: string, interval?: number | null) => {
        const d = new Date()
        if (freq === 'HOURLY') d.setHours(d.getHours() + (interval || 1))
        else if (freq === 'DAILY') d.setDate(d.getDate() + 1)
        else if (freq === 'WEEKLY') d.setDate(d.getDate() + 7)
        else if (freq === 'MONTHLY') d.setMonth(d.getMonth() + 1)
        return d.toISOString()
      }

      const nextExec = calculateNext(routine.frequency, routine.interval)

      // Inserir execução e atualizar rotina
      const { error: execError } = await supabase.from('RoutineExecution').insert({
        routineId: routine.id,
        userId: routine.responsibleId,
        status: 'COMPLETED',
        executedAt: new Date().toISOString()
      })

      const { error: updateError } = await supabase
        .from('Routine')
        .update({ 
          nextExecutionAt: nextExec,
          lastNotifiedAt: null // Resetar notificação para o próximo ciclo
        })
        .eq('id', routineId)

      if (execError || updateError) {
        console.error('Erro ao atualizar execução:', { execError, updateError })
        await sendMessage(botToken, chatId, '❌ Erro ao salvar a conclusão no banco de dados.')
      } else {
        await sendMessage(botToken, chatId, `✅ *Excelente!* A rotina "${routine.title}" foi marcada como concluída.\n\nPróxima execução agendada para: ${new Date(nextExec).toLocaleString('pt-BR')}`)
      }
      
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    if (text === '/start') {
      await sendMessage(botToken, chatId, 'Olá! Eu sou o seu assistente de produção via Supabase Edge Functions.\n\nVocê pode:\n1. Criar **Rotinas**\n2. Criar **Ações (5W2H)**')
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Gemini Processing via Fetch (Usando Gemini 3 - Mais estável)
    console.log('🤖 [v3.0] Processando com Gemini 3 Flash...')
    
    let geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${geminiKey}`, {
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

    // Fallback para gemini-3.1-pro-preview se o flash falhar
    if (!geminiResponse.ok) {
      console.warn('⚠️ gemini-3-flash falhou, tentando fallback pro...')
      geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-pro-preview:generateContent?key=${geminiKey}`, {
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
    }

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text()
      console.error('❌ Erro Gemini:', errorText)
      await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Verifique se sua chave do Gemini está correta e tem acesso aos modelos.')
      return new Response(JSON.stringify({ error: 'Gemini API error', details: errorText }), { status: 500, headers: corsHeaders })
    }

    const geminiData = await geminiResponse.json()
    const aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text
    
    if (!aiText) {
      console.error('❌ Resposta vazia do Gemini')
      await sendMessage(botToken, chatId, '❌ IA não conseguiu processar. Tente reformular sua mensagem.')
      return new Response(JSON.stringify({ error: 'Empty response' }), { status: 200, headers: corsHeaders })
    }
    
    console.log('📝 Texto da IA:', aiText)
    
    let data
    try {
      const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim()
      data = JSON.parse(cleanJson)
    } catch (e) {
      console.error('❌ Erro ao parsear JSON da IA:', e)
      await sendMessage(botToken, chatId, `📝 *IA entendeu:* ${aiText.substring(0, 200)}...\n\n⚠️ Mas não consegui salvar no formato correto.`)
      return new Response(JSON.stringify({ error: 'Invalid JSON from AI' }), { status: 200, headers: corsHeaders })
    }

    // Get Default User/Org (Using Supabase Client)
    const { data: user, error: uError } = await supabase.from('User').select('id').limit(1).single()
    const { data: org, error: oError } = await supabase.from('Organization').select('id').limit(1).single()

    if (uError || oError || !user || !org) {
      console.error('❌ Usuário ou Organização não encontrados:', { uError, oError })
      await sendMessage(botToken, chatId, '⚠️ Erro: Não encontrei nenhum usuário ou organização cadastrada no sistema. Por favor, cadastre pelo menos um usuário no painel administrativo.')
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

      if (rError) {
        console.error('❌ Erro ao inserir rotina:', rError)
        await sendMessage(botToken, chatId, `❌ Erro ao salvar rotina: ${rError.message}`)
        return new Response(JSON.stringify({ error: rError.message }), { status: 200, headers: corsHeaders })
      }

      if (routine && data.items) {
        const { error: iError } = await supabase.from('ChecklistItem').insert(
          data.items.map((i: string) => ({
            routineId: routine.id,
            description: i
          }))
        )
        if (iError) console.error('❌ Erro ao inserir itens da rotina:', iError)
      }
      await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n*Título:* ${data.title}`)
    } else if (data.type === 'ACTION') {
      const { error: aError } = await supabase.from('ActionPlan').insert({
        what: data.what,
        why: data.why || 'Não informado',
        where: data.where || 'Geral',
        when: data.when ? new Date(data.when).toISOString() : new Date().toISOString(),
        how: data.how || 'Não informado',
        category: data.category || 'Geral',
        prioritySLA: data.prioritySLA || 'MEDIO_15D',
        whoId: user.id,
        leaderId: user.id,
        organizationId: org.id,
        status: 'EM_ANDAMENTO'
      })

      if (aError) {
        console.error('❌ Erro ao inserir ação:', aError)
        await sendMessage(botToken, chatId, `❌ Erro ao salvar ação: ${aError.message}`)
        return new Response(JSON.stringify({ error: aError.message }), { status: 200, headers: corsHeaders })
      }

      await sendMessage(botToken, chatId, `🚀 *Ação Criada!*\n\n*O que:* ${data.what}`)
    } else if (data.type === 'COMPLETION') {
      // Tentar encontrar a rotina pelo título
      const { data: routines, error: fError } = await supabase
        .from('Routine')
        .select('*')
        .ilike('title', `%${data.routineTitle}%`)
        .eq('responsibleId', user.id)
        .order('nextExecutionAt', { ascending: true })
        .limit(1)

      if (fError || !routines || routines.length === 0) {
        await sendMessage(botToken, chatId, `⚠️ Não encontrei nenhuma rotina com o título "${data.routineTitle}" pendente para você.`)
      } else {
        const routine = routines[0]
        
        // Calcular próxima execução
        const calculateNext = (freq: string, interval?: number | null) => {
          const d = new Date()
          if (freq === 'HOURLY') d.setHours(d.getHours() + (interval || 1))
          else if (freq === 'DAILY') d.setDate(d.getDate() + 1)
          else if (freq === 'WEEKLY') d.setDate(d.getDate() + 7)
          else if (freq === 'MONTHLY') d.setMonth(d.getMonth() + 1)
          return d.toISOString()
        }

        const nextExec = calculateNext(routine.frequency, routine.interval)

        await supabase.from('RoutineExecution').insert({
          routineId: routine.id,
          userId: user.id,
          status: 'COMPLETED'
        })

        await supabase.from('Routine').update({ 
          nextExecutionAt: nextExec,
          lastNotifiedAt: null
        }).eq('id', routine.id)

        await sendMessage(botToken, chatId, `✅ *Confirmado!* Marquei a rotina "${routine.title}" como concluída.\n\nPróxima execução: ${new Date(nextExec).toLocaleString('pt-BR')}`)
      }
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
