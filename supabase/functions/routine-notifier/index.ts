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

    // 1. Buscar rotinas que precisam de notificação
    // nextExecutionAt <= agora E (lastNotifiedAt é nulo OU lastNotifiedAt < nextExecutionAt)
    const now = new Date().toISOString()
    
    const { data: routines, error: rError } = await supabase
      .from('Routine')
      .select(`
        *,
        responsible:User(id, name, telegramChatId)
      `)
      .lte('nextExecutionAt', now)
      .or(`lastNotifiedAt.is.null,lastNotifiedAt.lt.nextExecutionAt`)

    if (rError) throw rError

    console.log(`[NOTIFIER] Encontradas ${routines?.length || 0} rotinas para notificar.`)

    for (const routine of (routines || [])) {
      if (routine.responsible?.telegramChatId) {
        const chatId = routine.responsible.telegramChatId
        const message = `🔔 *Lembrete de Rotina*\n\nEstá na hora de executar: *${routine.title}*\nSetor: ${routine.setor || 'Geral'}\n\nVocê já concluiu esta tarefa?\n\nClique no link abaixo para confirmar:\n/concluir_${routine.id}`

        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: message,
            parse_mode: 'Markdown'
          })
        })

        // Atualizar lastNotifiedAt para não repetir a cada minuto
        await supabase
          .from('Routine')
          .update({ lastNotifiedAt: new Date().toISOString() })
          .eq('id', routine.id)
          
        console.log(`[NOTIFIER] Notificação enviada para ${routine.responsible.name} (Chat: ${chatId})`)
      }
    }

    return new Response(JSON.stringify({ success: true, notifiedCount: routines?.length || 0 }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  } catch (err) {
    console.error('[NOTIFIER] Erro:', err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders })
  }
})
