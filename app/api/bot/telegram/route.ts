import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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

    console.log('🤖 Processando com Gemini via Fetch...');
    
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
        }
      })
    });

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error('❌ Erro Gemini:', errorText);
      await sendMessage(botToken, chatId, '❌ Erro ao processar com IA. Tente novamente em alguns segundos.');
      return NextResponse.json({ error: 'Gemini API error' }, { status: 500 });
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
      await sendMessage(botToken, chatId, `📝 *Entendi isso:*\n${aiText.substring(0, 300)}\n\nMas não consegui estruturar como JSON.`);
      return NextResponse.json({ error: 'Invalid JSON' });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: user } = await supabase.from('User').select('id').limit(1).single();
    const { data: org } = await supabase.from('Organization').select('id').limit(1).single();

    if (!user || !org) {
      await sendMessage(botToken, chatId, `📋 *IA interpretou como ${data.type}*\n⚠️ Configure usuários no sistema para salvar.`);
      return NextResponse.json({ ok: true });
    }

    if (data.type === 'ROUTINE') {
      await supabase.from('Routine').insert({
        title: data.title,
        description: data.description || 'Criado via Telegram',
        setor: data.setor || 'Geral',
        frequency: data.frequency || 'DAILY',
        responsibleId: user.id,
        organizationId: org.id
      });
      await sendMessage(botToken, chatId, `✅ *Rotina Criada!*\n\n📌 ${data.title}`);
    } else if (data.type === 'ACTION') {
      await supabase.from('ActionPlan').insert({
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
      });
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
