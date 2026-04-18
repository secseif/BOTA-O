import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ==================== FUNÇÃO DE TRANSCRIÇÃO DE ÁUDIO (VERSÃO SIMPLIFICADA) ====================
async function transcribeAudio(fileId: string, botToken: string): Promise<string | null> {
  try {
    console.log('🎤 Iniciando transcrição do áudio:', fileId)
    
    // 1. Obter informações do arquivo de áudio
    const fileResponse = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`)
    const fileData = await fileResponse.json()
    
    if (!fileData.ok) {
      console.error('Erro ao obter arquivo:', fileData)
      return null
    }
    
    const filePath = fileData.result.file_path
    const audioUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`
    
    console.log('📥 Baixando áudio de:', audioUrl)
    
    // 2. Baixar o áudio
    const audioResponse = await fetch(audioUrl)
    const audioBlob = await audioResponse.blob()
    
    // 3. Tentar usar Google Speech-to-Text (se tiver chave configurada)
    const googleApiKey = Deno.env.get('GOOGLE_API_KEY')
    
    if (googleApiKey) {
      try {
        // Converter para base64
        const arrayBuffer = await audioBlob.arrayBuffer()
        const base64Audio = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)))
        
        const response = await fetch(`https://speech.googleapis.com/v1/speech:recognize?key=${googleApiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            config: {
              encoding: 'OGG_OPUS',
              sampleRateHertz: 48000,
              languageCode: 'pt-BR',
              enableAutomaticPunctuation: true
            },
            audio: { content: base64Audio }
          })
        })
        
        const result = await response.json()
        
        if (result.results?.[0]?.alternatives?.[0]?.transcript) {
          const text = result.results[0].alternatives[0].transcript
          console.log('✅ Transcrição via Google:', text)
          return text
        }
      } catch (googleError) {
        console.error('Erro no Google Speech:', googleError)
      }
    }
    
    // 4. Fallback: Se não conseguiu transcrever, retorna null
    console.log('⚠️ Transcrição automática não disponível. Áudio será salvo para processamento manual.')
    return null
    
  } catch (error) {
    console.error('Erro na transcrição:', error)
    return null
  }
}

// ==================== FUNÇÃO PARA SALVAR ÁUDIO PENDENTE ====================
async function savePendingAudio(supabase: any, fileId: string, telegramUserId: string, chatId: number, duration: number): Promise<void> {
  try {
    const { error } = await supabase
      .from('PendingAudios')
      .insert({
        file_id: fileId,
        user_id: telegramUserId,
        chat_id: chatId.toString(),
        duration: duration,
        status: 'pending',
        created_at: new Date().toISOString()
      })
    
    if (error) {
      console.error('Erro ao salvar áudio pendente:', error)
    } else {
      console.log('💾 Áudio salvo para processamento manual')
    }
  } catch (error) {
    console.error('Erro ao salvar áudio:', error)
  }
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

    const body = await req.json()
    console.log('📨 Mensagem recebida:', JSON.stringify(body))
    
    const message = body.message
    if (!message) {
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const chatId = message.chat.id
    const telegramUserId = message.from?.id?.toString() || chatId.toString()
    let text = message.text

    // ========== SUPORTE A ÁUDIO ==========
    // Se não tem texto mas tem áudio, tentar transcrever
    if (!text && message.voice) {
      console.log('🎤 Áudio recebido, tentando transcrever...')
      
      // Tentar transcrição automática
      const transcription = await transcribeAudio(message.voice.file_id, botToken)
      
      if (transcription) {
        text = transcription
        await sendMessage(botToken, chatId, 
          `🎤 *Áudio transcrito:*\n"${transcription}"\n\nProcessando...`, 
          'Markdown')
      } else {
        // Se não conseguiu transcrever, salvar para processamento manual
        await savePendingAudio(supabase, message.voice.file_id, telegramUserId, chatId, message.voice.duration || 0)
        
        await sendMessage(botToken, chatId, 
          "🎤 *Áudio recebido!*\n\n" +
          "✅ Seu áudio foi salvo e será processado em breve.\n\n" +
          "Você também pode *digitar* sua mensagem para continuar.", 
          'Markdown')
        
        // Notificar admin se configurado
        const ADMIN_CHAT_ID = Deno.env.get('ADMIN_CHAT_ID')
        if (ADMIN_CHAT_ID) {
          await sendMessage(botToken, ADMIN_CHAT_ID, 
            `🎤 *Novo áudio pendente*\n\n` +
            `👤 Usuário: ${telegramUserId}\n` +
            `📁 Arquivo: ${message.voice.file_id}\n` +
            `⏱️ Duração: ${message.voice.duration}s\n\n` +
            `Para ouvir: baixe do bot ou verifique a tabela PendingAudios.`, 
            'Markdown')
        }
        
        return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
      }
    }
    // ========== FIM DO SUPORTE A ÁUDIO ==========

    if (!text) {
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Buscar ou criar usuário e obter o nome
    const user = await getOrCreateUser(supabase, telegramUserId, message.from?.first_name || 'Usuário')
    const userFirstName = user?.name?.split(' ')[0] || message.from?.first_name || 'Usuário'

    // Carregar sessão do banco de dados
    let session = await loadSession(supabase, telegramUserId)
    
    // Comandos especiais
    if (text === '/start') {
      await deleteSession(supabase, telegramUserId)
      await showMainMenu(botToken, chatId, userFirstName)
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    if (text === '/cancelar' || text.toLowerCase() === 'cancelar') {
      await deleteSession(supabase, telegramUserId)
      await sendMessage(botToken, chatId, "✅ *Operação cancelada*\n\nVoltando ao menu principal...", 'Markdown')
      await showMainMenu(botToken, chatId, userFirstName)
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Se não tem sessão ativa, mostrar menu principal ou processar escolha
    if (!session) {
      const lowerText = text.toLowerCase()
      
      if (text === '1' || lowerText.includes('criar rotina')) {
        session = { mainMenuStep: 'creating_routine', routineStep: 'asking_title', routineData: {} }
        await saveSession(supabase, telegramUserId, session)
        await sendMessage(botToken, chatId, "📋 *Vamos criar uma nova Rotina!*\n\n*Pergunta 1/5:*\n📌 *Qual o título da rotina?*\n\nDigite /cancelar para voltar ao menu.", 'Markdown')
      } 
      else if (text === '2' || lowerText.includes('criar ação') || lowerText.includes('nova ação')) {
        session = { 
          mainMenuStep: 'creating_action', 
          actionStep: 'asking_what', 
          actionData: {} 
        }
        await saveSession(supabase, telegramUserId, session)
        await sendMessage(botToken, chatId, 
          `🎯 *Vamos criar um novo Plano de Ação 5W2H!*\n\n` +
          `*Pergunta 1/9:*\n` +
          `❓ *O que precisa ser feito?*\n\n` +
          `_(Ex: 'Trocar filtro de óleo', 'Revisar documentação')_\n\n` +
          `💡 *Dica:* Você também pode enviar um *áudio* falando sua resposta!`, 'Markdown')
      }
      else if (text === '3' || lowerText.includes('atualizar status') || lowerText.includes('concluir')) {
        session = { mainMenuStep: 'updating_status', statusStep: 'asking_type', statusData: {} }
        await saveSession(supabase, telegramUserId, session)
        await sendMessage(botToken, chatId, "🔄 *Atualizar Status*\n\nO que você deseja atualizar?\n1️⃣ *Ação*\n2️⃣ *Rotina*\n\nResponda com 1 ou 2.", 'Markdown')
      }
      else if (text === '4' || lowerText.includes('cadastrar membro') || lowerText.includes('novo membro')) {
        session = { mainMenuStep: 'registering_member', memberStep: 'asking_name', memberData: {} }
        await saveSession(supabase, telegramUserId, session)
        await sendMessage(botToken, chatId, "👥 *Cadastrar Novo Membro*\n\n*Pergunta 1/4:*\n👤 *Qual o nome completo do membro?*", 'Markdown')
      }
      else if (text === '5' || lowerText.includes('minhas informações') || lowerText.includes('meus dados')) {
        await showUserInfo(botToken, supabase, chatId, telegramUserId, userFirstName)
      }
      else {
        await showMainMenu(botToken, chatId, userFirstName)
      }
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    // Processar criação de ação (5W2H)
    if (session.mainMenuStep === 'creating_action' && session.actionStep) {
      const newSession = await processActionCreation(botToken, supabase, chatId, telegramUserId, session, text, userFirstName)
      if (newSession) {
        await saveSession(supabase, telegramUserId, newSession)
      } else {
        await deleteSession(supabase, telegramUserId)
      }
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }
    
    // Processar criação de rotina
    if (session.mainMenuStep === 'creating_routine' && session.routineStep) {
      const newSession = await processRoutineCreation(botToken, supabase, chatId, telegramUserId, session, text, userFirstName)
      if (newSession) {
        await saveSession(supabase, telegramUserId, newSession)
      } else {
        await deleteSession(supabase, telegramUserId)
      }
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }
    
    // Processar atualização de status
    if (session.mainMenuStep === 'updating_status' && session.statusStep) {
      const newSession = await processStatusUpdate(botToken, supabase, chatId, telegramUserId, session, text, userFirstName)
      if (newSession) {
        await saveSession(supabase, telegramUserId, newSession)
      } else {
        await deleteSession(supabase, telegramUserId)
      }
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }
    
    // Processar cadastro de membro
    if (session.mainMenuStep === 'registering_member' && session.memberStep) {
      const newSession = await processMemberRegistration(botToken, supabase, chatId, telegramUserId, session, text, userFirstName)
      if (newSession) {
        await saveSession(supabase, telegramUserId, newSession)
      } else {
        await deleteSession(supabase, telegramUserId)
      }
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    }

    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
    
  } catch (err) {
    console.error('❌ Erro geral:', err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders })
  }
})

// ==================== FUNÇÕES DO MENU PRINCIPAL ====================

async function showMainMenu(botToken: string, chatId: number, userName: string) {
  const menu = `
🎯 *SISTEMA DE GESTÃO 5W2H* 🎯

*Olá ${userName}! O que deseja fazer?*

1️⃣ 📋 *Criar Rotina*
2️⃣ 🚀 *Criar Ação (5W2H)*
3️⃣ 🔄 *Atualizar Status*
4️⃣ 👥 *Cadastrar Membro*
5️⃣ ℹ️ *Minhas Informações*

*Digite o número da opção:*

💡 Para cancelar, digite /cancelar
💡 Você também pode enviar *áudios* para criar ações!

`;

  await sendMessage(botToken, chatId, menu, 'Markdown');
}

// ==================== FUNÇÕES PARA CRIAÇÃO DE AÇÃO (5W2H) ====================

async function processActionCreation(botToken: string, supabase: any, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.actionStep
  
  switch(step) {
    case 'asking_what':
      session.actionData.what = text
      session.actionStep = 'asking_why'
      await sendMessage(botToken, chatId, 
        `✅ *O que:* ${text}\n\n` +
        `*Pergunta 2/10:*\n` +
        `🤔 *Por que fazer isso? Qual o motivo/benefício?*\n\n` +
        `💡 *Dica:* Você pode enviar um áudio com sua resposta!`, 'Markdown')
      break
      
    case 'asking_why':
      session.actionData.why = text
      session.actionStep = 'asking_how'
      await sendMessage(botToken, chatId, 
        `✅ *Por que:* ${text}\n\n` +
        `*Pergunta 3/10:*\n` +
        `🛠️ *Como isso será feito? Descreva o método/processo.*`, 'Markdown')
      break
      
    case 'asking_how':
      session.actionData.how = text
      session.actionStep = 'asking_where'
      await sendMessage(botToken, chatId, 
        `✅ *Como:* ${text}\n\n` +
        `*Pergunta 4/10:*\n` +
        `📍 *Onde será executado?*\n\n` +
        `_(Ex: 'Setor de Produção', 'Escritório Central', 'Depósito')_`, 'Markdown')
      break

    case 'asking_where':
      session.actionData.where = text
      session.actionStep = 'asking_when'
      await sendMessage(botToken, chatId, 
        `✅ *Onde:* ${text}\n\n` +
        `*Pergunta 5/10:*\n` +
        `⏰ *Quando deve ser concluído?*\n\n` +
        `_(Ex: 'Hoje', 'Amanhã', '25/12/2024', '5 dias úteis')_`, 'Markdown')
      break
      
    case 'asking_when':
      session.actionData.when = text
      session.actionStep = 'asking_priority'
      await sendMessage(botToken, chatId, 
        `✅ *Quando:* ${text}\n\n` +
        `*Pergunta 6/10:*\n` +
        `⚡ *Qual a prioridade desta ação?*\n\n` +
        `1️⃣ - ALTA (Imediato)\n` +
        `2️⃣ - MÉDIA (15 dias)\n` +
        `3️⃣ - BAIXA (30 dias)\n\n` +
        `Digite o número:`, 'Markdown')
      break
      
    case 'asking_priority':
  let priority = 'media'  // Valor padrão
  let priorityText = 'MÉDIA (15 dias)'
  
  if (text === '1') {
    priority = 'alta'  // ← valor compatível com o frontend
    priorityText = 'ALTA (7 dias)'
  } else if (text === '2') {
    priority = 'media'  // ← valor compatível com o frontend
    priorityText = 'MÉDIA (15 dias)'
  } else if (text === '3') {
    priority = 'baixa'  // ← valor compatível com o frontend
    priorityText = 'BAIXA (30 dias)'
  }
  
  // Se o usuário digitar "urgente" manualmente
  if (text.toLowerCase() === 'urgente') {
    priority = 'urgente'
    priorityText = 'URGENTE (24 horas)'
  }
  
  session.actionData.priority = priority
  session.actionData.priorityText = priorityText
  session.actionStep = 'asking_who'
  
  await sendMessage(botToken, chatId, 
    `✅ *Prioridade:* ${priorityText}\n\n` +
    `*Pergunta 7/10:*\n` +
    `👤 *Quem é o responsável pela ação?*\n\n` +
    `Digite o nome completo do responsável.\n\n` +
    `_(Ex: 'João Silva', 'Maria Santos')_\n\n` +
    `💡 *Dica:* Você pode cadastrar um novo membro se não encontrar!`, 'Markdown')
  break
      
    case 'asking_who':
      const searchName = text.toLowerCase()
      
      const { data: foundUsers, error: searchError } = await supabase
        .from('User')
        .select('id, name, role, telegram_id')
        .ilike('name', `%${searchName}%`)
        .limit(5)
      
      console.log('🔍 Buscando por:', searchName)
      console.log('📋 Usuários encontrados:', foundUsers?.length || 0)
      
      if (foundUsers && foundUsers.length === 1) {
        const selectedUser = foundUsers[0]
        session.actionData.who = selectedUser.name
        session.actionData.whoId = selectedUser.id
        session.actionStep = 'asking_collaborators'
        session.suggestedUsers = undefined
        
        await saveSession(supabase, telegramUserId, session)
        await sendMessage(botToken, chatId, 
          `✅ *Responsável selecionado:* ${selectedUser.name}\n\n` +
          `*Pergunta 8/10:*\n` +
          `👥 *Quais colaboradores irão participar?*\n\n` +
          `_(Digite os nomes separados por vírgula ou 'nenhum')_`, 'Markdown')
        
      } else if (foundUsers && foundUsers.length > 1) {
        session.suggestedUsers = foundUsers
        session.actionData.tempWhoInput = text
        session.actionStep = 'confirming_who'
        await saveSession(supabase, telegramUserId, session)
        
        let suggestions = `🔍 *Encontrei ${foundUsers.length} nomes parecidos com "${text}":*\n\n`
        foundUsers.forEach((u: any, index: number) => {
          suggestions += `${index + 1}️⃣ ${u.name}${u.role ? ` - ${u.role}` : ''}\n`
        })
        suggestions += `\n0️⃣ *Nenhum desses* (Cadastrar novo membro)\n`
        suggestions += `Digite o número correspondente:`
        
        await sendMessage(botToken, chatId, suggestions, 'Markdown')
        
      } else {
        session.actionData.tempWhoInput = text
        session.actionStep = 'confirming_who'
        await saveSession(supabase, telegramUserId, session)
        
        await sendMessage(botToken, chatId, 
          `❓ *"${text}" não foi encontrado no sistema.*\n\n` +
          `O que deseja fazer?\n\n` +
          `1️⃣ - Cadastrar novo membro agora\n` +
          `2️⃣ - Tentar novamente com outro nome\n\n` +
          `Digite 1 ou 2:`, 'Markdown')
      }
      break
      
    case 'confirming_who':
      if (session.suggestedUsers && session.suggestedUsers.length > 0) {
        const selected = parseInt(text)
        if (!isNaN(selected) && selected >= 1 && selected <= session.suggestedUsers.length) {
          const selectedUser = session.suggestedUsers[selected - 1]
          session.actionData.who = selectedUser.name
          session.actionData.whoId = selectedUser.id
          session.actionStep = 'asking_collaborators'
          session.suggestedUsers = undefined
          await saveSession(supabase, telegramUserId, session)
          
          await sendMessage(botToken, chatId, 
            `✅ *Responsável selecionado:* ${selectedUser.name}\n\n` +
            `*Pergunta 8/10:*\n` +
            `👥 *Quais colaboradores irão participar?*\n\n` +
            `_(Digite os nomes separados por vírgula ou 'nenhum')_`, 'Markdown')
        } else if (text === '0') {
          session.mainMenuStep = 'registering_member'
          session.memberStep = 'asking_name'
          session.memberData = { returnToAction: true, actionData: session.actionData }
          session.actionStep = undefined
          session.suggestedUsers = undefined
          await saveSession(supabase, telegramUserId, session)
          
          await sendMessage(botToken, chatId, 
            `📝 *Vamos cadastrar um novo membro!*\n\n` +
            `*Pergunta 1/4:*\n` +
            `👤 *Qual o nome completo do membro?*\n\n` +
            `_(Após cadastrar, voltaremos para a criação da ação)_`, 'Markdown')
        } else {
          await sendMessage(botToken, chatId, `❓ Opção inválida. Digite o número correspondente ao nome desejado.`, 'Markdown')
        }
      } else {
        if (text === '1') {
          session.mainMenuStep = 'registering_member'
          session.memberStep = 'asking_name'
          session.memberData = { returnToAction: true, actionData: session.actionData }
          session.actionStep = undefined
          await saveSession(supabase, telegramUserId, session)
          
          await sendMessage(botToken, chatId, 
            `📝 *Vamos cadastrar um novo membro!*\n\n` +
            `*Pergunta 1/4:*\n` +
            `👤 *Qual o nome completo do membro?*\n\n` +
            `_(Após cadastrar, voltaremos para a criação da ação)_`, 'Markdown')
        } else if (text === '2') {
          session.actionStep = 'asking_who'
          session.suggestedUsers = undefined
          await saveSession(supabase, telegramUserId, session)
          
          await sendMessage(botToken, chatId, 
            `🔄 *Ok, digite o nome do responsável novamente:*\n\n` +
            `_(Digite o nome completo ou apenas o primeiro nome)_\n\n` +
            `💡 *Dica:* O sistema busca por nomes parecidos automaticamente.`, 'Markdown')
        } else {
          await sendMessage(botToken, chatId, 
            `❓ Opção inválida.\n\n` +
            `1️⃣ - Cadastrar novo membro\n` +
            `2️⃣ - Tentar novamente\n\n` +
            `Digite 1 ou 2:`, 'Markdown')
        }
      }
      break
      
   case 'asking_collaborators':
  session.actionData.participants = text === 'nenhum' ? 'nenhum' : text
  session.actionStep = 'asking_budget'
  await sendMessage(botToken, chatId, 
    `✅ *Participantes:* ${session.actionData.participants === 'nenhum' ? 'Nenhum' : session.actionData.participants}\n\n` +
    `*Pergunta 9/10:*\n` +
    `💰 *Qual o orçamento mais ou menos?*\n\n` +
    `_(Ex: 'R$ 500,00', 'Não informado', 'Aproximadamente R$ 1000,00')_\n\n` +
    `💡 *Dica:* Você pode digitar "Não informado" se não souber o valor.`, 'Markdown')
  break
      
    case 'asking_budget':
      session.actionData.budget = text === 'não informado' ? 'Não informado' : text
      session.actionStep = 'asking_reminder'
      await sendMessage(botToken, chatId, 
        `✅ *Orçamento:* ${session.actionData.budget}\n\n` +
        `*Pergunta 10/10:*\n` +
        `🔔 *Quer que eu configure um lembrete?*\n\n` +
        `1️⃣ - Sim, 1 dia antes\n` +
        `2️⃣ - Sim, 3 dias antes\n` +
        `3️⃣ - Sim, 1 semana antes\n` +
        `4️⃣ - Não, obrigado\n\n` +
        `Digite o número:`, 'Markdown')
      break
      
    case 'asking_reminder':
      let reminder = 'NENHUM'
      let reminderText = 'Sem lembrete'
      if (text === '1') {
        reminder = '1_DAY'
        reminderText = '1 dia antes'
      } else if (text === '2') {
        reminder = '3_DAYS'
        reminderText = '3 dias antes'
      } else if (text === '3') {
        reminder = '1_WEEK'
        reminderText = '1 semana antes'
      } else if (text === '4') {
        reminder = 'NENHUM'
        reminderText = 'Sem lembrete'
      }
      
      session.actionData.reminder = reminder
      
      const dueDate = new Date()
      if (session.actionData.priority === 'ALTO_7D') {
        dueDate.setDate(dueDate.getDate() + 7)
      } else if (session.actionData.priority === 'MEDIO_15D') {
        dueDate.setDate(dueDate.getDate() + 15)
      } else {
        dueDate.setDate(dueDate.getDate() + 30)
      }
      
      let responsibleId = null
      if (session.actionData.whoId) {
        responsibleId = session.actionData.whoId
      } else {
        const responsibleUser = await getOrCreateUser(supabase, telegramUserId, session.actionData.who || userName)
        responsibleId = responsibleUser?.id
      }
      
      const orgIdForInsert = await getDefaultOrgId(supabase)
      
      // Converter participantes para ARRAY corretamente
// Converter participantes para ARRAY corretamente
let participantsArray = []
if (session.actionData.participants && session.actionData.participants !== 'nenhum' && session.actionData.participants !== 'Nenhum') {
  participantsArray = session.actionData.participants.split(',').map((c: string) => c.trim()).filter((c: string) => c.length > 0)
}

console.log('📝 Participantes processados:', participantsArray)

const { error } = await supabase.from('ActionPlan').insert({
  what: session.actionData.what,
  why: session.actionData.why,
  how: session.actionData.how,
  where: session.actionData.where,
  when: dueDate.toISOString(),
  whoId: responsibleId?.toString() || null,
  leaderId: responsibleId?.toString() || null,
  organizationId: orgIdForInsert?.toString() || null,
  status: 'EM_ANDAMENTO',
  priority: session.actionData.priority,
  participants: participantsArray,
  budget: session.actionData.budget,
  reminder: session.actionData.reminder,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
})
      
      if (error) {
        await sendMessage(botToken, chatId, `❌ *Erro ao salvar ação:* ${error.message}`, 'Markdown')
        console.error('Erro detalhado:', error)
        return session
      } else {
        const summary = `🎉 *AÇÃO CRIADA COM SUCESSO!* 🎉\n\n` +
          `📋 *Resumo 5W2H:*\n` +
          `❓ O que: ${session.actionData.what}\n` +
          `🤔 Por que: ${session.actionData.why}\n` +
          `🛠️ Como: ${session.actionData.how}\n` +
          `📍 Onde: ${session.actionData.where}\n` +
          `⏰ Quando: ${session.actionData.when}\n` +
          `⚡ Prioridade: ${session.actionData.priorityText}\n` +
          `👤 Responsável: ${session.actionData.who || userName}\n` +
          `👥 Colaboradores: ${participantsArray.length > 0 ? participantsArray.join(', ') : 'Nenhum'}\n` +
          `💰 Orçamento: ${session.actionData.budget || 'Não informado'}\n` +
          `✅ Ação registrada!\n\nVoltando ao menu principal...`
        
        await sendMessage(botToken, chatId, summary, 'Markdown')
      }
      
      await showMainMenu(botToken, chatId, userName)
      return null
  }
  
  return session
}

// ==================== FUNÇÕES PARA CRIAÇÃO DE ROTINA ====================

async function processRoutineCreation(botToken: string, supabase: any, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.routineStep
  
  switch(step) {
    case 'asking_title':
      session.routineData.title = text
      session.routineStep = 'asking_description'
      await sendMessage(botToken, chatId, `✅ *Título:* ${text}\n\n📝 *Descreva a rotina (opcional)*\n\nDigite 'pular' para ignorar.`, 'Markdown')
      break
      
    case 'asking_description':
      session.routineData.description = text === 'pular' ? '' : text
      session.routineStep = 'asking_frequency'
      await sendMessage(botToken, chatId, 
        `⏰ *Qual a frequência da rotina?*\n\n` +
        `1 - HOURLY (A cada hora)\n` +
        `2 - DAILY (Diariamente)\n` +
        `3 - WEEKLY (Semanalmente)\n` +
        `4 - MONTHLY (Mensalmente)\n\n` +
        `Digite o número:`, 'Markdown')
      break
      
    case 'asking_frequency':
      let frequency = 'DAILY'
      if (text === '1') frequency = 'HOURLY'
      if (text === '2') frequency = 'DAILY'
      if (text === '3') frequency = 'WEEKLY'
      if (text === '4') frequency = 'MONTHLY'
      
      session.routineData.frequency = frequency
      session.routineStep = 'asking_sector'
      await sendMessage(botToken, chatId, `✅ *Frequência:* ${frequency}\n\n🏭 *Qual o setor responsável?*`, 'Markdown')
      break
      
    case 'asking_sector':
      session.routineData.sector = text
      session.routineStep = 'asking_items'
      await sendMessage(botToken, chatId, 
        `✅ *Setor:* ${text}\n\n📋 *Itens do checklist* (máximo 5)\n` +
        `Digite os itens um por um. Quando terminar, digite 'concluir'.`, 'Markdown')
      session.routineData.items = []
      break
      
    case 'asking_items':
      if (text.toLowerCase() === 'concluir') {
        const user = await getOrCreateUser(supabase, telegramUserId, userName)
        const orgId = await getDefaultOrgId(supabase)
        
        const { data: routine, error } = await supabase.from('Routine').insert({
          title: session.routineData.title,
          description: session.routineData.description,
          setor: session.routineData.sector,
          frequency: session.routineData.frequency,
          responsibleId: user.id,
          organizationId: orgId,
          nextExecutionAt: new Date().toISOString()
        }).select().single()
        
        if (error) {
          await sendMessage(botToken, chatId, `❌ *Erro ao salvar rotina:* ${error.message}`, 'Markdown')
          return session
        } else {
          await sendMessage(botToken, chatId, 
            `✅ *ROTINA CRIADA COM SUCESSO!*\n\n` +
            `📋 Título: ${routine.title}\n` +
            `⏰ Frequência: ${routine.frequency}\n` +
            `🏭 Setor: ${routine.setor}\n\n` +
            `Voltando ao menu principal...`, 'Markdown')
        }
        
        await showMainMenu(botToken, chatId, userName)
        return null
      } else {
        if (session.routineData.items.length < 5) {
          session.routineData.items.push(text)
          await sendMessage(botToken, chatId, `✅ Item adicionado: "${text}"\n\nFaltam ${5 - session.routineData.items.length} itens. Digite 'concluir' para finalizar.`, 'Markdown')
        } else {
          await sendMessage(botToken, chatId, `⚠️ Limite de 5 itens atingido! Digite 'concluir'.`, 'Markdown')
        }
      }
      break
  }
  
  return session
}

// ==================== FUNÇÕES PARA ATUALIZAÇÃO DE STATUS ====================

async function processStatusUpdate(botToken: string, supabase: any, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.statusStep
  
  switch(step) {
    case 'asking_type':
      if (text === '1') {
        session.statusData.type = 'ACTION'
        session.statusStep = 'asking_identifier'
        await sendMessage(botToken, chatId, "🔍 *Qual o nome da ação que deseja atualizar?*", 'Markdown')
      } else if (text === '2') {
        session.statusData.type = 'ROUTINE'
        session.statusStep = 'asking_identifier'
        await sendMessage(botToken, chatId, "🔍 *Qual o nome da rotina que deseja atualizar?*", 'Markdown')
      } else {
        await sendMessage(botToken, chatId, "❓ Opção inválida. Digite 1 para Ação ou 2 para Rotina.", 'Markdown')
      }
      break
      
    case 'asking_identifier':
      session.statusData.identifier = text
      session.statusStep = 'asking_new_status'
      await sendMessage(botToken, chatId, 
        `🔄 *Qual o novo status?*\n\n` +
        `1 - CONCLUIDA\n` +
        `2 - EM_ANDAMENTO\n` +
        `3 - CANCELADA\n\n` +
        `Digite o número:`, 'Markdown')
      break
      
    case 'asking_new_status':
      let newStatus = 'CONCLUIDA'
      if (text === '1') newStatus = 'CONCLUIDA'
      if (text === '2') newStatus = 'EM_ANDAMENTO'
      if (text === '3') newStatus = 'CANCELADA'
      
      const user = await getOrCreateUser(supabase, telegramUserId, userName)
      
      if (session.statusData.type === 'ACTION') {
        const { data: actions } = await supabase
          .from('ActionPlan')
          .select('*')
          .ilike('what', `%${session.statusData.identifier}%`)
          .eq('whoId', user.id)
          .limit(1)
        
        if (actions && actions.length > 0) {
          await supabase
            .from('ActionPlan')
            .update({ status: newStatus })
            .eq('id', actions[0].id)
          await sendMessage(botToken, chatId, `✅ Ação "${actions[0].what}" atualizada para ${newStatus}!`, 'Markdown')
        } else {
          await sendMessage(botToken, chatId, `❌ Ação não encontrada: "${session.statusData.identifier}"`, 'Markdown')
        }
      } else {
        const { data: routines } = await supabase
          .from('Routine')
          .select('*')
          .ilike('title', `%${session.statusData.identifier}%`)
          .limit(1)
        
        if (routines && routines.length > 0) {
          await supabase.from('RoutineExecution').insert({
            routineId: routines[0].id,
            userId: user.id,
            status: newStatus,
            executedAt: new Date().toISOString()
          })
          await sendMessage(botToken, chatId, `✅ Rotina "${routines[0].title}" atualizada para ${newStatus}!`, 'Markdown')
        } else {
          await sendMessage(botToken, chatId, `❌ Rotina não encontrada: "${session.statusData.identifier}"`, 'Markdown')
        }
      }
      
      await showMainMenu(botToken, chatId, userName)
      return null
  }
  
  return session
}

// ==================== FUNÇÕES PARA CADASTRO DE MEMBRO ====================

async function processMemberRegistration(botToken: string, supabase: any, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.memberStep
  
  switch(step) {
    case 'asking_name':
      session.memberData.name = text
      session.memberStep = 'asking_email'
      await sendMessage(botToken, chatId, `✅ Nome: ${text}\n\n📧 *Qual o e-mail do membro?*`, 'Markdown')
      break
      
    case 'asking_email':
      session.memberData.email = text
      session.memberStep = 'asking_role'
      await sendMessage(botToken, chatId, `✅ E-mail: ${text}\n\n👔 *Qual a função/cargo?*`, 'Markdown')
      break
      
    case 'asking_role':
      session.memberData.role = text
      
      const orgId = await getDefaultOrgId(supabase)
      const { data: newMember, error } = await supabase.from('User').insert({
        name: session.memberData.name,
        email: session.memberData.email,
        role: session.memberData.role,
        organizationId: orgId,
        telegram_id: null
      }).select().single()
      
      if (error) {
        await sendMessage(botToken, chatId, `❌ *Erro ao cadastrar:* ${error.message}`, 'Markdown')
        return session
      } else {
        await sendMessage(botToken, chatId, 
          `✅ *MEMBRO CADASTRADO COM SUCESSO!*\n\n` +
          `Nome: ${session.memberData.name}\n` +
          `E-mail: ${session.memberData.email}\n` +
          `Função: ${session.memberData.role}\n`, 'Markdown')
        
        if (session.memberData.returnToAction) {
          session.mainMenuStep = 'creating_action'
          session.actionStep = 'asking_collaborators'
          session.actionData = session.memberData.actionData || {}
          session.actionData.who = session.memberData.name
          session.actionData.whoId = newMember?.id
          session.memberStep = undefined
          session.memberData = undefined
          
          await saveSession(supabase, telegramUserId, session)
          await sendMessage(botToken, chatId, 
            `✅ *Responsável selecionado:* ${session.memberData.name}\n\n` +
            `*Pergunta 7/9:*\n` +
            `👥 *Quais colaboradores irão participar?*\n\n` +
            `_(Digite os nomes separados por vírgula ou 'nenhum')_`, 'Markdown')
          
          return session
        } else {
          await sendMessage(botToken, chatId, 
            `Voltando ao menu principal...`, 'Markdown')
          await showMainMenu(botToken, chatId, userName)
          return null
        }
      }
  }
  
  return session
}

// ==================== FUNÇÕES AUXILIARES ====================

async function saveSession(supabase: any, telegramUserId: string, session: any) {
  const { error } = await supabase
    .from('UserSession')
    .upsert({
      telegram_user_id: telegramUserId,
      session_data: session,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'telegram_user_id'
    })
  
  if (error) console.error('Erro ao salvar sessão:', error)
}

async function loadSession(supabase: any, telegramUserId: string) {
  const { data, error } = await supabase
    .from('UserSession')
    .select('session_data')
    .eq('telegram_user_id', telegramUserId)
    .maybeSingle()
  
  if (error) {
    console.error('Erro ao carregar sessão:', error)
    return null
  }
  
  return data?.session_data || null
}

async function deleteSession(supabase: any, telegramUserId: string) {
  await supabase
    .from('UserSession')
    .delete()
    .eq('telegram_user_id', telegramUserId)
}

async function showUserInfo(botToken: string, supabase: any, chatId: number, telegramUserId: string, userName: string) {
  const user = await getOrCreateUser(supabase, telegramUserId, userName)
  
  const { data: actions } = await supabase
    .from('ActionPlan')
    .select('*')
    .eq('whoId', user.id)
    .eq('status', 'EM_ANDAMENTO')
    .limit(5)
  
  let info = `ℹ️ *MINHAS INFORMAÇÕES*\n\n`
  info += `👤 Usuário: ${user.name}\n`
  info += `🆔 Telegram ID: ${telegramUserId}\n\n`
  info += `📋 *AÇÕES PENDENTES:* ${actions?.length || 0}\n`
  
  if (actions && actions.length > 0) {
    actions.forEach((a: any) => {
      info += `  • ${a.what}\n`
    })
  }
  
  info += `\n💡 Digite o número do menu para continuar.`
  await sendMessage(botToken, chatId, info, 'Markdown')
  await showMainMenu(botToken, chatId, userName)
}

async function getOrCreateUser(supabase: any, telegramId: string, name: string) {
  const { data: existing } = await supabase
    .from('User')
    .select('*')
    .eq('telegram_id', telegramId)
    .maybeSingle()
  
  if (existing) return existing
  
  const { data: newUser, error } = await supabase
    .from('User')
    .insert({
      telegram_id: telegramId,
      name: name,
      email: `${telegramId}@telegram.user`
    })
    .select()
    .single()
  
  if (error) {
    console.error('Erro ao criar usuário:', error)
    return { id: null, name: name, telegram_id: telegramId }
  }
  
  return newUser
}

async function getDefaultOrgId(supabase: any) {
  const { data: org } = await supabase
    .from('Organization')
    .select('id')
    .limit(1)
    .maybeSingle()
  
  return org?.id || null
}

async function sendMessage(token: string, chatId: number, text: string, parseMode: string = 'Markdown') {
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
        parse_mode: parseMode
      })
    })
  } catch (error) {
    console.error('Erro ao enviar mensagem:', error)
  }
}
