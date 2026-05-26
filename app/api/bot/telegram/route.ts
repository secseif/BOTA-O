import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import OpenAI from 'openai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Obter organização fallback padrão se necessário
function resolveOrg(orgId?: string | null): string {
  return (orgId && orgId.length > 5) ? orgId : 'cmnenuh3z0000s6at7vf62i7b';
}

// Notificar a interface web em tempo real (dashboard) via Pusher
async function notifyPusher(channel: string, event: string, data: any) {
  try {
    await triggerPusherUpdate(channel, event, data);
    console.log(`📡 [TELEGRAM/PUSHER] Notificação de atualização enviada: ${event}`);
  } catch (err) {
    console.error('⚠️ [TELEGRAM/PUSHER] Falha ao notificar Pusher:', err);
  }
}

// Disparar resposta formatada em Markdown de volta para o Telegram
async function sendTelegramMessage(chatId: number | string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.warn('⚠️ [TELEGRAM OUTBOUND] TELEGRAM_BOT_TOKEN não está configurado nas variáveis de ambiente.');
    return;
  }

  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
        parse_mode: 'Markdown', // Habilita negritos, listas e mono-espaçado
      }),
    });

    const output = await res.json();
    if (!output.ok) {
      console.error(`❌ [TELEGRAM OUTBOUND] Resposta de erro do Telegram:`, output);
    } else {
      console.log(`📤 [TELEGRAM OUTBOUND] Mensagem enviada ao chat ${chatId}`);
    }
  } catch (err) {
    console.error('⚠️ [TELEGRAM OUTBOUND] Erro ao disparar chamada de volta para o Telegram:', err);
  }
}

// -----------------------------------------------------------------------------
// ENTRADA DO WEBHOOK (Rápida resposta para evitar timeouts e ações infinitas)
// -----------------------------------------------------------------------------
export async function POST(req: Request) {
  try {
    const body = await req.json();
    console.log('🤖 [TELEGRAM WEBHOOK] Payload carregado:', JSON.stringify(body, null, 2));

    const message = body.message;
    if (!message) {
      return NextResponse.json({ ok: true }); // Ignora eventos que não sejam mensagens diretas
    }

    const chatId = message.chat?.id;
    const text = message.text;

    if (!chatId || !text) {
      return NextResponse.json({ ok: true });
    }

    const openAiApiKey = process.env.OPENAI_API_KEY;
    if (!openAiApiKey) {
      console.warn('⚠️ [TELEGRAM WEBHOOK] OPENAI_API_KEY ausente.');
      await sendTelegramMessage(chatId, '⚠️ Desculpe, não consigo acessar minha central de inteligência operacional neste momento.');
      return NextResponse.json({ error: 'Configuração incorreta de API Key.' }, { status: 500 });
    }

    // DISPARO ASSÍNCRONO: Processa a inteligência e o banco em segundo plano!
    // Vercel recebe o "ok: true" imediatamente, impedindo duplicação de requisições.
    processTelegramAI(chatId, text, openAiApiKey).catch(err => {
      console.error('❌ Falha crítica no processamento assíncrono do Telegram AI:', err);
    });

    return NextResponse.json({ ok: true }, { headers: corsHeaders });
  } catch (err: any) {
    console.error('❌ [TELEGRAM WEBHOOK] Falha crítica de Parsing:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// -----------------------------------------------------------------------------
// CENTRAL INTELIGENTE DE PROCESSAMENTO DE LINGUAGEM NATURAL (OPENAI + TOOLS)
// -----------------------------------------------------------------------------
async function processTelegramAI(chatId: number | string, text: string, apiKey: string) {
  try {
    // 1. Identificar o usuário administrativo padrão para criar os roteiros
    let systemUser = await prisma.user.findFirst({
      where: { isManagement: true }
    });

    if (!systemUser) {
      systemUser = await prisma.user.findFirst();
    }

    const userId = systemUser?.id || 'cmnenuh3z0000s6at7vf62i7b';
    const userName = systemUser?.name || 'Responsável Operacional';

    let contextPrompt = `\nVocê está conversando remotamente via Telegram com o operador operacional:
- Nome do contato no painel: ${userName}
- ID do Sistema: ${userId}`;

    // Buscar planos pendentes para contextualização do bot
    try {
      const pendingPlans = await prisma.actionPlan.findMany({
        where: {
          status: { not: 'CONCLUIDA' }
        },
        take: 5,
        select: { code: true, what: true, when: true, status: true, priority: true }
      });

      if (pendingPlans.length > 0) {
        contextPrompt += `\n\nPlanos recentes em aberto sob vigilância operacional:\n`;
        pendingPlans.forEach(p => {
          contextPrompt += `- Código *${p.code || 'N/A'}*: "${p.what}" (Vencimento: ${p.when ? p.when.toLocaleDateString('pt-BR') : 'N/A'})\n`;
        });
      }
    } catch (err) {
      console.error('Fallback ao obter histórico de planos para o contexto:', err);
    }

    // 2. Coleta de datas de controle
    const currentDate = new Date();
    const formattedWeekDay = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' });
    const formattedDateString = currentDate.toLocaleDateString('pt-BR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const formattedToday = currentDate.toISOString().split('T')[0];

    const openai = new OpenAI({ apiKey });

    // 3. Prompt de Personalidade - Inteligência Focada em Processos
    const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente inteligente, focado e super didático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais.

Sua personalidade deve ser:
- Motivadora, pragmática, focado em segurança industrial e handovers impecáveis.
- Utilize emojis para melhorar a visualização e use formatação Markdown do Telegram (ex: asteriscos para negrito).
- Atencioso e prático. Diga procedimentos úteis sem rodeios.

Suas diretrizes específicas de comportamento:
1. Sempre ajude o usuário a estruturar ideias na metodologia 5W2H (O que, Por que, Onde, Quem, Quando, Como).
2. Se o usuário fornecer ou sugerir criar um plano, forneça um rascunho completo e polido.
3. Você pode usar a ferramenta 'create_action_plan' para salvar imediatamente um plano de ação após confirmação direta (ex: "salve", "criar", "sim", "certo"). Adicione sempre o preço estimado ou 'R$ 0,00' caso não mencionado.
4. Você pode alterar o turno de colaboradores (change_user_shift) direto por comando se solicitado.
5. A DATA DE HOJE É: ${formattedWeekDay}, ${formattedDateString} (${formattedToday}). Quando o usuário referenciar datas relativas como "hoje", "amanhã", "semana que vem", "daqui a x dias", calcule com precisão matemática em relação a ${formattedToday}. Exemplo: se hoje é terça-feira, "semana que vem" será terça-feira que vem. Se "semana que vem" for solicitado conte 7 dias a partir de hoje. NUNCA use o ano de 2024. Use o ano corrente de 2026.

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}`;

    const tools: OpenAI.Chat.ChatCompletionTool[] = [
      {
        type: 'function',
        function: {
          name: 'create_action_plan',
          description: 'Registra oficialmente um novo Plano de Ação 5W2H no banco de dados do sistema.',
          parameters: {
            type: 'object',
            properties: {
              what:     { type: 'string', description: 'O que será feito' },
              why:      { type: 'string', description: 'Por que será feito' },
              where:    { type: 'string', description: 'Onde será executado' },
              when:     { type: 'string', description: 'Quando (ISO YYYY-MM-DD)' },
              how:      { type: 'string', description: 'Como será realizado' },
              priority: { type: 'string', enum: ['alta', 'media', 'baixa'] },
              budget:   { type: 'string', description: 'Custo estimado (ex: R$ 500,00)' },
              who:      { type: 'string', description: 'Nome ou nome parcial do colaborador responsável pela atividade (Who/Quem).' }
            },
            required: ['what', 'why', 'where', 'when', 'how', 'priority']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'change_user_shift',
          description: 'Altera o turno de trabalho de um colaborador no sistema.',
          parameters: {
            type: 'object',
            properties: {
              userName: { type: 'string', description: 'Nome do colaborador' },
              shift:    { type: 'string', description: 'Novo turno (A, B, C, D, ADM)' }
            },
            required: ['userName', 'shift']
          }
        }
      }
    ];

    console.log(`🧠 [TELEGRAM AI] Consultando modelo de atendimento para: "${text}"`);

    const gptResponse = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: text }
      ],
      tools,
      tool_choice: 'auto',
      temperature: 0.7
    });

    const responseMsg = gptResponse.choices[0]?.message;
    let replyText = responseMsg?.content || '';

    // 4. Executar chamadas de Ferramentas / Banco de Dados
    if (responseMsg?.tool_calls && responseMsg.tool_calls.length > 0) {
      for (const call of responseMsg.tool_calls) {
        const toolName = call.function.name;
        let toolArgs: any = {};
        try {
          toolArgs = JSON.parse(call.function.arguments || '{}');
        } catch {
          // Fallback seguro de parsing
        }

        console.log(`🔧 [TELEGRAM AI] Resolvendo ferramenta: ${toolName}`, toolArgs);

        if (toolName === 'create_action_plan') {
          let code: string | null = null;
          try {
            const { data: nextCode } = await supabase.rpc('get_next_unique_code');
            code = nextCode;
          } catch {
            // Ignora erros de RPC
          }

          if (!code) {
            code = `AP5W-${Math.floor(100000 + Math.random() * 900000)}`;
          }

          let mappedPrioritySLA = 'MEDIO_15D';
          if (toolArgs.priority === 'alta') {
            mappedPrioritySLA = 'URGENTE_24H';
          } else if (toolArgs.priority === 'baixa') {
            mappedPrioritySLA = 'VERIFICACAO_MAIOR_15D';
          }

          let dueDate = toolArgs.when ? new Date(toolArgs.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
          const currentYearValue = new Date().getFullYear();
          if (dueDate.getFullYear() < currentYearValue) {
            dueDate.setFullYear(currentYearValue);
          }

          // Resolver Responsável (Who) com base no argumento repassado
          let whoId = userId;
          let whoName = userName;

          if (toolArgs.who) {
            try {
              const cleanedWho = toolArgs.who.trim();
              const foundUser = await prisma.user.findFirst({
                where: {
                  name: { contains: cleanedWho, mode: 'insensitive' }
                }
              });
              if (foundUser) {
                whoId = foundUser.id;
                whoName = foundUser.name || whoName;
              }
            } catch (err) {
              console.error('Erro de busca no banco para responsável:', err);
            }
          }

          const createdPlan = await prisma.actionPlan.create({
            data: {
              code: code,
              what: toolArgs.what,
              why: toolArgs.why,
              how: toolArgs.how,
              where: toolArgs.where,
              when: dueDate,
              priority: toolArgs.priority || 'media',
              status: 'ABERTA',
              difficulty: toolArgs.priority === 'alta' ? '30' : toolArgs.priority === 'baixa' ? '10' : '20',
              prioritySLA: mappedPrioritySLA as any,
              risk: 'adequacao',
              startDate: new Date(),
              whoId: whoId,
              leaderId: userId,
              organizationId: resolveOrg(systemUser?.organizationId),
              budget: toolArgs.budget || 'R$ 0,00',
              reminder: 'Lembrete gerado automaticamente pelo BOTAÇÃO AI via Telegram.',
              checklist: []
            }
          });

          // Notifica em tempo real a tela web exposta no painel
          await notifyPusher('main-updates', 'plan-created', {
            code: createdPlan.code,
            what: createdPlan.what,
            whoId: createdPlan.whoId,
            timestamp: new Date().toISOString()
          });

          replyText = `✅ *Plano de Ação Registrado com Sucesso!*

*🗒️ Informações Base 5W2H:*
* 🎯 *O que (What):* ${createdPlan.what}
* 🔥 *Por que (Why):* ${createdPlan.why}
* 📍 *Onde (Where):* ${createdPlan.where}
* 👤 *Quem (Who):* ${whoName} (Colaborador Responsável)
* ⏱️ *Quando (When):* ${dueDate.toLocaleDateString('pt-BR')} (Calculado para 2026)
* 🛠️ *Como (How):* ${createdPlan.how}
* 💰 *Custo (How Much):* ${createdPlan.budget}
* 🏷️ *Código:* \`${createdPlan.code}\`

🦾 Sincronizei o painel administrativo administrativo em tempo real! Algo mais que posso planejar hoje? ⚡`;
        }

        else if (toolName === 'change_user_shift') {
          try {
            const memberName = toolArgs.userName || '';
            const targetUser = await prisma.user.findFirst({
              where: {
                name: { contains: memberName, mode: 'insensitive' }
              }
            });

            if (targetUser) {
              await prisma.user.update({
                where: { id: targetUser.id },
                data: { shift: toolArgs.shift }
              });

              await notifyPusher('main-updates', 'user-updated', {
                userId: targetUser.id,
                name: targetUser.name,
                shift: toolArgs.shift
              });

              replyText = `🔄 *Turno Atualizado!*

O colaborador *${targetUser.name}* foi transferido para o turno *${toolArgs.shift}*. A monitoria geral foi sincronizada!`;
            } else {
              replyText = `⚠️ Não localizei colaboradores ativos com o nome "${memberName}".`;
            }
          } catch (err: any) {
            replyText = `❌ Erro operacional na atualização de escala: ${err.message}`;
          }
        }
      }
    }

    if (!replyText) {
      replyText = "Olá! Compreendi as rotinas da equipe. Como posso ajudar com sua metodologia 5W2H hoje? 🦾🤖";
    }

    // 5. Enviar mensagem de resposta ao usuário do chat
    await sendTelegramMessage(chatId, replyText);
  } catch (err: any) {
    console.error('❌ Erro no processamento de IA:', err);
    await sendTelegramMessage(chatId, `❌ Ocorreu um erro ao processar sua instrução por IA: ${err.message}`);
  }
}

export async function GET() {
  return new Response(JSON.stringify({ status: 'live', service: 'Telegram Webhook' }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export async function OPTIONS() {
  return new Response('ok', { headers: corsHeaders });
}
