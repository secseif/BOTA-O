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

export async function POST(req: Request) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const geminiKey = process.env.GEMINI_API_KEY?.trim();

    if (!botToken || !geminiKey) {
      console.error('❌ Erro: TELEGRAM_BOT_TOKEN ou GEMINI_API_KEY não encontrados');
      return NextResponse.json({ error: 'Missing secrets' }, { status: 500 });
    }

    const body = await req.json();
    const message = body.message;
    
    if (!message || !message.text) {
      return NextResponse.json({ ok: true });
    }

    const chatId = message.chat.id;
    const text = message.text;

    if (text === '/start') {
      await sendMessage(botToken, chatId, '🤖 Olá! Eu sou o seu assistente de produção!\n\nEnvie uma descrição do que você quer criar:\n• "Limpar máquina todos os dias"\n• "Consertar motor quebrado na área 2"\n• "Fazer manutenção preventiva"');
      return NextResponse.json({ ok: true });
    }

    console.log('🤖 Processando com Gemini 2.0 Flash via Fetch...');
    
    let geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`, {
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
    });

    // Fallback para gemini-1.5-pro se o 2.0 falhar
    if (!geminiResponse.ok) {
      console.warn('⚠️ gemini-2.0-flash falhou, tentando fallback...');
      geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=${geminiKey}`, {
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
      });
    }

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error('❌ Erro Gemini:', errorText);
      await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Verifique se sua chave do Gemini está correta e tem acesso aos modelos.');
      return NextResponse.json({ error: 'Gemini API error', details: errorText }, { status: 500 });
    }

    const geminiData = await geminiResponse.json();
    const aiText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (!aiText) {
      await sendMessage(botToken, chatId, '❌ IA não conseguiu processar. Tente reformular sua mensagem.');
      return NextResponse.json({ error: 'Empty response' });
    }
    
    let data;
    try {
      const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim();
      data = JSON.parse(cleanJson);
    } catch (e) {
      console.error('❌ Erro ao parsear JSON da IA:', e);
      await sendMessage(botToken, chatId, `📝 *IA entendeu:* ${aiText.substring(0, 200)}...\n\n⚠️ Mas não consegui salvar no formato correto.`);
      return NextResponse.json({ error: 'Invalid JSON from AI' });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: user, error: uError } = await supabase.from('User').select('id').limit(1).single();
    const { data: org, error: oError } = await supabase.from('Organization').select('id').limit(1).single();

    if (uError || oError || !user || !org) {
      console.error('❌ Usuário ou Organização não encontrados:', { uError, oError });
      await sendMessage(botToken, chatId, '⚠️ Erro: Não encontrei nenhum usuário ou organização cadastrada no sistema. Por favor, cadastre pelo menos um usuário no painel administrativo.');
      return NextResponse.json({ ok: true });
    }

    if (data.type === 'ROUTINE') {
      const { data: routine, error: rError } = await supabase.from('Routine').insert({
        title: data.title,
        description: data.description || 'Criado via Telegram',
        setor: data.setor || 'Geral',
        frequency: data.frequency || 'DAILY',
        responsibleId: user.id,
        organizationId: org.id
      }).select().single();

      if (rError) {
        console.error('❌ Erro ao inserir rotina:', rError);
        await sendMessage(botToken, chatId, `❌ Erro ao salvar rotina: ${rError.message}`);
        return NextResponse.json({ error: rError.message });
      }

      if (routine && data.items) {
        const { error: iError } = await supabase.from('ChecklistItem').insert(
          data.items.map((i: string) => ({
            routineId: routine.id,
            description: i
          }))
        );
        if (iError) console.error('❌ Erro ao inserir itens da rotina:', iError);
      }
      await triggerPusherUpdate('main-updates', 'new-routine', { title: data.title });
      await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n📌 ${data.title}`);
    } else if (data.type === 'ACTION') {
      const code = await getNextActionCode();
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
        status: 'EM_ANDAMENTO',
        code
      });

      if (aError) {
        console.error('❌ Erro ao inserir ação:', aError);
        await sendMessage(botToken, chatId, `❌ Erro ao salvar ação: ${aError.message}`);
        return NextResponse.json({ error: aError.message });
      }

      await triggerPusherUpdate('main-updates', 'new-action', { what: data.what });
      await sendMessage(botToken, chatId, `🚀 *Ação Criada!*\n\n📌 ${data.what}`);
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('❌ Erro geral:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

async function sendMessage(token: string, chatId: number, text: string) {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'Markdown'
    })
  });
}

export async function OPTIONS() {
  return new Response('ok', { headers: corsHeaders });
}
