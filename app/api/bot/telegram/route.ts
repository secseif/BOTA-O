import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { triggerPusherUpdate } from '@/lib/pusher-server';
import { getNextActionCode } from '@/lib/action-codes';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SYSTEM_PROMPT = `
Você é um assistente de automação industrial especializado em 5W2H e Gestão de Rotinas.
Sua tarefa é identificar se o usuário quer criar uma "ROTINA", um "PLANO_DE_ACAO" ou iniciar um "EVENTO".

Retorne APENAS um JSON válido.

Se for ROTINA: {"type": "ROUTINE", ...}
Se for PLANO_DE_ACAO: {"type": "ACTION", ...}
Se for EVENTO: {"type": "EVENT_START", "templateName": string}
`;

export async function POST(req: Request) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const geminiKey = process.env.GEMINI_API_KEY?.trim();

    if (!botToken || !geminiKey) {
      return NextResponse.json({ error: 'Missing secrets' }, { status: 500 });
    }

    const body = await req.json();
    const message = body.message || body.callback_query?.message;
    const callbackData = body.callback_query?.data;
    
    if (!message) return NextResponse.json({ ok: true });

    const chatId = message.chat.id;
    const text = message.text || "";
    const messageId = message.message_id;

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // 1. Encontrar ou criar conversa (estado) e identificar usuário/org
    let { data: user } = await supabase.from('User').select('id, organizationId').eq('telegramChatId', chatId.toString()).single();

    if (!user) {
       // Tentar buscar por telegram_id se não achou por telegramChatId
       const { data: userByExtraId } = await supabase.from('User').select('id, organizationId').eq('telegram_id', chatId.toString()).single();
       user = userByExtraId;
    }

    if (!user) {
      await sendMessage(botToken, chatId, '⚠️ Usuário não encontrado. Por favor, registre seu Telegram Chat ID no painel administrativo antes de começar.');
      return NextResponse.json({ ok: true });
    }

    const orgId = user.organizationId;
    if (!orgId) {
      await sendMessage(botToken, chatId, '⚠️ Seu usuário não está vinculado a nenhuma organização.');
      return NextResponse.json({ ok: true });
    }

    let { data: conversation } = await supabase
      .from('Conversation')
      .select('*')
      .eq('telegramChatId', chatId.toString())
      .single();

    if (!conversation) {
      const { data: newConv } = await supabase
        .from('Conversation')
        .insert({ telegramChatId: chatId.toString(), state: 'IDLE' })
        .select()
        .single();
      conversation = newConv;
    }

    // 2. Processar Comandos Iniciais ou Callback
    if (text === '/start' || text === '/cancelar') {
      await supabase.from('Conversation').update({ state: 'IDLE', data: {} }).eq('id', conversation.id);
      await sendMessage(botToken, chatId, '🤖 Olá! Como posso ajudar hoje?', [
        [{ text: '🚀 Nova Ação', callback_data: 'cmd_action' }],
        [{ text: '📋 Nova Rotina', callback_data: 'cmd_routine' }],
        [{ text: '⚡ Iniciar Evento', callback_data: 'cmd_event' }]
      ]);
      return NextResponse.json({ ok: true });
    }

    // 3. Lógica de Estado (State Machine)
    if (conversation.state.startsWith('EVENT_')) {
      return handleEventFlow(botToken, supabase, conversation, text, callbackData, chatId, user);
    }

    if (callbackData === 'cmd_event') {
      return startEventFlow(botToken, supabase, conversation, chatId, orgId);
    }

    if (callbackData === 'cmd_action') {
      await sendMessage(botToken, chatId, 'Descreva a ação que deseja criar (ex: "Consertar vazamento na bomba 3")');
      await supabase.from('Conversation').update({ state: 'WAITING_AI_ACTION' }).eq('id', conversation.id);
      return NextResponse.json({ ok: true });
    }

    // fallback para IA
    return handleAIProcessing(botToken, geminiKey, supabase, conversation, text, chatId, user);

  } catch (err: any) {
    console.error('❌ Erro geral:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

async function startEventFlow(token: string, supabase: any, conversation: any, chatId: number, organizationId: string) {
  const { data: templates } = await supabase.from('EventTemplate').select('id, name').eq('organizationId', organizationId);
  
  if (!templates || templates.length === 0) {
    await sendMessage(token, chatId, '⚠️ Nenhum modelo de evento configurado para sua empresa.');
    return NextResponse.json({ ok: true });
  }

  const buttons = templates.map((t: any) => [{ text: t.name, callback_data: `evt_tpl_${t.id}` }]);
  await sendMessage(token, chatId, 'Selecione o tipo de evento:', buttons);
  await supabase.from('Conversation').update({ state: 'EVENT_SELECT_TPL' }).eq('id', conversation.id);
  return NextResponse.json({ ok: true });
}

async function handleEventFlow(token: string, supabase: any, conversation: any, text: string, callbackData: string, chatId: number, user: any) {
  const convData = conversation.data as any || {};

  // Seleção de Template
  if (conversation.state === 'EVENT_SELECT_TPL' && callbackData?.startsWith('evt_tpl_')) {
    const tplId = callbackData.replace('evt_tpl_', '');
    const { data: tpl } = await supabase.from('EventTemplate').select('*, steps(*)').eq('id', tplId).single();
    
    // Criar instância do Evento
    const { data: event } = await supabase.from('Event').insert({
      title: tpl.name,
      templateId: tpl.id,
      organizationId: user.organizationId,
      creatorId: user.id,
      status: 'IN_PROGRESS'
    }).select().single();

    const firstStep = tpl.steps.sort((a: any, b: any) => a.order - b.order)[0];
    
    await supabase.from('Conversation').update({
      state: 'EVENT_COLLECTING',
      data: { eventId: event.id, templateId: tpl.id, stepIndex: 0 }
    }).eq('id', conversation.id);

    return askStep(token, firstStep, chatId);
  }

  // Coleta de Respostas
  if (conversation.state === 'EVENT_COLLECTING') {
    const { eventId, templateId, stepIndex } = convData;
    const { data: tpl } = await supabase.from('EventTemplate').select('*, steps(*)').eq('id', templateId).single();
    const steps = tpl.steps.sort((a: any, b: any) => a.order - b.order);
    const currentStep = steps[stepIndex];

    // Salvar resposta
    await supabase.from('EventResponse').insert({
      eventId,
      stepId: currentStep.id,
      value: callbackData?.startsWith('step_opt_') ? callbackData.replace('step_opt_', '') : text
    });

    const nextIndex = stepIndex + 1;
    if (nextIndex < steps.length) {
      const nextStep = steps[nextIndex];
      await supabase.from('Conversation').update({
        data: { ...convData, stepIndex: nextIndex }
      }).eq('id', conversation.id);
      return askStep(token, nextStep, chatId);
    } else {
      // Finalizar
      await supabase.from('Event').update({ status: 'COMPLETED' }).eq('id', eventId);
      await supabase.from('Conversation').update({ state: 'IDLE', data: {} }).eq('id', conversation.id);
      await sendMessage(token, chatId, '✅ Evento concluído e registrado com sucesso!', [
         [{ text: '🏠 Menu Inicial', callback_data: 'menu' }]
      ]);
      return NextResponse.json({ ok: true });
    }
  }

  return NextResponse.json({ ok: true });
}

async function askStep(token: string, step: any, chatId: number) {
  if (step.type === 'SELECT' && step.options) {
    const buttons = step.options.map((opt: string) => [{ text: opt, callback_data: `step_opt_${opt}` }]);
    await sendMessage(token, chatId, `❓ ${step.question}`, buttons);
  } else {
    await sendMessage(token, chatId, `❓ ${step.question}`);
  }
  return NextResponse.json({ ok: true });
}

async function handleAIProcessing(botToken: string, geminiKey: string, supabase: any, conversation: any, text: string, chatId: number, user: any) {
  console.log('🤖 Processando com IA...');
  const orgId = user.organizationId;
  
  const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [{
          text: `${SYSTEM_PROMPT}\n\nUsuário: ${text}\n\nResposta JSON:`
        }]
      }],
      generationConfig: { temperature: 0.1 }
    })
  });

  if (!geminiResponse.ok) {
    await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Tente novamente mais tarde.');
    return NextResponse.json({ error: 'Gemini error' });
  }

  const geminiData = await geminiResponse.json();
  const aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
  
  if (!aiText) return NextResponse.json({ ok: true });

  let data;
  try {
    const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim();
    data = JSON.parse(cleanJson);
  } catch (e) {
    await sendMessage(botToken, chatId, '⚠️ Não consegui entender seu pedido. Tente ser mais específico.');
    return NextResponse.json({ ok: true });
  }

  if (data.type === 'ACTION') {
    const code = await getNextActionCode();
    await supabase.from('ActionPlan').insert({
      what: data.what,
      why: data.why || 'Via Telegram',
      where: data.where || 'Geral',
      when: data.when ? new Date(data.when).toISOString() : new Date().toISOString(),
      how: data.how || 'Ação rápida',
      category: data.category || 'Geral',
      prioritySLA: data.prioritySLA || 'MEDIO_15D',
      whoId: user.id,
      leaderId: user.id,
      organizationId: orgId,
      status: 'EM_ANDAMENTO',
      code
    });
    await triggerPusherUpdate('main-updates', 'new-action', { what: data.what });
    await sendMessage(botToken, chatId, `🚀 *Ação Criada!*\n\n📌 ${data.what}`);
  } else if (data.type === 'ROUTINE') {
    const { data: routine } = await supabase.from('Routine').insert({
      title: data.title,
      description: data.description || 'Via Telegram',
      frequency: data.frequency || 'DAILY',
      responsibleId: user.id,
      organizationId: orgId
    }).select().single();

    if (routine && data.items) {
      await supabase.from('ChecklistItem').insert(
        data.items.map((i: string) => ({ routineId: routine.id, description: i }))
      );
    }
    await triggerPusherUpdate('main-updates', 'new-routine', { title: data.title });
    await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n📌 ${data.title}`);
  } else if (data.type === 'EVENT_START') {
     const { data: orgIdRecord } = await supabase.from('User').select('organizationId').eq('id', user.id).single();
     return startEventFlow(botToken, supabase, conversation, chatId, orgIdRecord?.organizationId);
  }

  return NextResponse.json({ ok: true });
}


async function sendMessage(token: string, chatId: number, text: string, inlineKeyboard?: any[][]) {
  const body: any = {
    chat_id: chatId,
    text: text,
    parse_mode: 'Markdown'
  };
  if (inlineKeyboard) {
    body.reply_markup = { inline_keyboard: inlineKeyboard };
  }
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

export async function OPTIONS() {
  return new Response('ok', { headers: corsHeaders });
}
