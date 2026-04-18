import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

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
    
    if (!botToken) {
      console.error('[NOTIFIER] Token do bot não configurado!')
      return new Response(JSON.stringify({ error: 'Bot token not configured' }), { 
        status: 500, 
        headers: corsHeaders 
      })
    }

    const now = new Date()
    const nowISO = now.toISOString()
    
    console.log(`[NOTIFIER] 🔍 Buscando rotinas para notificar...`)

    // Buscar rotinas vencidas ou prestes a vencer
    const { data: routines, error: rError } = await supabase
      .from('Routine')
      .select(`
        id,
        title,
        description,
        setor,
        frequency,
        nextExecutionAt,
        status,
        responsibleId,
        responsible:User!responsibleId(
          id,
          name,
          telegram_id,
          email
        )
      `)
      .eq('status', 'ACTIVE')
      .lte('nextExecutionAt', nowISO)
      .is('lastNotifiedAt', null)
      .limit(50)

    if (rError) {
      console.error('[NOTIFIER] Erro na busca:', rError)
      throw rError
    }

    console.log(`[NOTIFIER] 📋 Encontradas ${routines?.length || 0} rotinas para notificar`)

    let notifiedCount = 0
    let errorCount = 0

    for (const routine of (routines || [])) {
      const chatId = routine.responsible?.telegram_id
      
      if (!chatId) {
        console.log(`[NOTIFIER] ⚠️ Rotina "${routine.title}" - Responsável sem Telegram`)
        errorCount++
        continue
      }

      // Calcular status
      const nextExecDate = new Date(routine.nextExecutionAt)
      const isLate = now > nextExecDate
      const daysLate = Math.floor((now.getTime() - nextExecDate.getTime()) / (1000 * 60 * 60 * 24))
      
      // Mensagem SEM Markdown (texto puro)
      let message = `🔔 LEMBRETE DE ROTINA 🔔\n\n`
      message += `📋 Rotina: ${routine.title}\n`
      if (routine.description) message += `📝 Descrição: ${routine.description}\n`
      message += `🏭 Setor: ${routine.setor || 'Geral'}\n`
      message += `👤 Responsável: ${routine.responsible?.name}\n`
      message += `📅 Data programada: ${nextExecDate.toLocaleDateString('pt-BR')} às ${nextExecDate.toLocaleTimeString('pt-BR')}\n`
      
      if (isLate) {
        message += `⚠️ ATRASADA! Atraso de ${daysLate} dia(s)\n`
      }
      
      message += `\nAções:\n`
      message += `✅ /concluir_${routine.id} - Marcar como concluída\n`
      message += `⏰ /adiar_${routine.id} - Adiar para amanhã\n`
      message += `❌ /cancelar_${routine.id} - Cancelar rotina\n`
      message += `\nResponda com um dos comandos acima`

      try {
        // Enviar mensagem SEM parse_mode (texto puro)
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: message
            // Sem parse_mode - texto puro
          })
        })

        const result = await response.json()
        
        if (result.ok) {
          // Atualizar lastNotifiedAt
          await supabase
            .from('Routine')
            .update({ 
              lastNotifiedAt: nowISO,
              updatedAt: nowISO
            })
            .eq('id', routine.id)
          
          notifiedCount++
          console.log(`[NOTIFIER] ✅ Notificado: ${routine.title} → ${routine.responsible?.name}`)
        } else {
          console.error(`[NOTIFIER] ❌ Erro Telegram:`, result)
          errorCount++
        }
        
      } catch (notifyError) {
        errorCount++
        console.error(`[NOTIFIER] ❌ Erro ao enviar:`, notifyError)
      }
    }

    // Registrar log
    await supabase
      .from('NotificationLogs')
      .insert({
        executed_at: nowISO,
        routines_notified: notifiedCount,
        error_count: errorCount,
        status: errorCount > 0 ? 'partial_success' : 'success'
      })

    console.log(`[NOTIFIER] 📊 Resumo: ${notifiedCount} notificações, ${errorCount} erros`)

    return new Response(JSON.stringify({ 
      success: true, 
      notifiedCount,
      errorCount
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
    
  } catch (err) {
    console.error('[NOTIFIER] ❌ Erro geral:', err)
    
    return new Response(JSON.stringify({ error: err.message }), { 
      status: 500, 
      headers: corsHeaders 
    })
  }
})
