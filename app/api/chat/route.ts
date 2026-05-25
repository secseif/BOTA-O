import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
import { GoogleGenAI, Type } from '@google/genai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';

function resolveOrg(orgId?: string | null): string {
  return (orgId && orgId.length > 5) ? orgId : 'cmnenuh3z0000s6at7vf62i7b';
}

async function getLoggedBadgeUser() {
  try {
    const cookieStore = await cookies();
    const userId = cookieStore.get('user_badge_id')?.value;
    if (!userId) return null;

    return await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        role: true,
        shift: true,
        isManagement: true,
        organizationId: true
      }
    });
  } catch (error) {
    return null;
  }
}

async function getCurrentUser() {
  try {
    const session = await auth();
    if (session?.user?.id) {
      return { id: session.user.id, name: session.user.name, organizationId: session.user.organizationId };
    }

    const badgeUser = await getLoggedBadgeUser();
    if (badgeUser) {
      return { id: badgeUser.id, name: badgeUser.name, organizationId: badgeUser.organizationId, shift: badgeUser.shift, role: badgeUser.role };
    }
  } catch (err) {
    console.error('Error fetching current user:', err);
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ 
        error: 'Chave API do Gemini não configurada no servidor. Por favor, adicione a chave no painel de Configurações.' 
      }, { status: 500 });
    }

    const body = await req.json();
    const { messages } = body;

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Parâmetro "messages" é obrigatório e deve ser uma lista.' }, { status: 400 });
    }

    // 1. Obter informações de contexto do usuário atual
    const user = await getCurrentUser();
    let contextPrompt = '';

    if (user) {
      contextPrompt = `\nVocê está conversando com:
- Nome: ${user.name}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId || 'Geral'}`;

      // Adicionar dados adicionais se disponíveis
      if ((user as any).shift) {
        contextPrompt += `\n- Turno: ${(user as any).shift}`;
      }
      if ((user as any).role) {
        contextPrompt += `\n- Função: ${(user as any).role}`;
      }

      // 2. Buscar planos de ação recentes dele em aberto para dar um contexto extremamente rico!
      try {
        const plans = await prisma.actionPlan.findMany({
          where: {
            OR: [
              { whoId: user.id },
              { leaderId: user.id }
            ],
            status: { not: 'CONCLUIDA' }
          },
          take: 5,
          select: {
            code: true,
            what: true,
            priority: true,
            status: true,
            when: true
          }
        });

        if (plans.length > 0) {
          contextPrompt += `\n\nPlanos de ação pendentes recentes sob responsabilidade desse usuário:\n`;
          plans.forEach(p => {
            contextPrompt += `- Código [${p.code || 'N/A'}]: "${p.what}" (Prioridade: ${p.priority || 'média'}, Vencimento: ${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'})\n`;
          });
        }
      } catch (dbErr) {
        console.error('Error retrieving contextual plans:', dbErr);
      }
    } else {
      contextPrompt = `\nNão há nenhum usuário ativamente logado neste momento (acesso anônimo/visitante).`;
    }

    // 3. Inicializar o cliente Gemini de forma segura e moderna (v2 SDK)
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });

    // 4. Configurar instruções do sistema com muita personalidade
    const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente conversacional inteligente e super carismático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais.

Sua personalidade deve ser:
- Incrivelmente motivadora, profissional e focada em resultados operacionais (estilo ChatGPT, com excelente gramática e ritmo amigável no português brasileiro).
- Você ama processos bem descritos, segurança industrial, handovers perfeitos e cumprimento rigoroso de prazos e SLAs.
- Atencioso, prático e ágil. Você deve dar conselhos técnicos reais e procedimentos úteis sem rodeios chatos, utilizando marcadores (bullets), tabelas de forma elegante e rica em contraste.

Suas diretrizes específicas de comportamento:
1. Sempre ajude o usuário a estruturar ideias na metodologia 5W2H (O que, Por que, Onde, Quem, Quando, Como, Quanto).
2. Se o usuário pedir para gerar ou sugerir um plano de ação, ofereça um rascunho completo e polido (inclusive sugerindo um "Como" imperativo e focado em segurança com prazos inteligentes).
3. Se o usuário estiver confuso com os termos (seja prioridade S/L, turnos ou taxas globais de conclusão), explique de modo prático, didático e acolhedor.
4. Mantenha as respostas sempre estruturadas de forma legível de modo a caber em uma interface de chat moderna e bonita. Utilize negrito e emojis para marcar títulos e subdivisões organizacionais de forma charmosa.
5. Nunca exponha dados técnicos de infraestrutura sensíveis ao usuário. Foco puramente em negócios, operação industrial e 5W2H.
6. Nunca invente tabelas inexistentes no banco, mas sinta-se livre para estruturar suas respostas com excelente formatação em Markdown.
7. Você é especialista em segurança, organização, 5s, DDS e controle operacional.
8. Ao invés de mandar tudo pronto de uma vez, você precisa perguntar caso o usuário não mande a informação de algum campo. Caso ele demonstre dúvidas ou peça explicitamente para você definir, aí sim você deve sugerir algo inteligente para o campo.
9. Você possui uma ferramenta real de integração chamada 'create_action_plan'. Se o usuário expressar um aval positivo direto (por exemplo, disser 'sim', 'pode criar', 'pode salvar', 'registre esse plano', etc.) para salvar o plano de ação construído, chame imediatamente esta ferramenta com todas as propriedades devidamente mapeadas com base no que foi acordado na conversa!

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

    // 5. Mapear o histórico de mensagens para a estrutura aceita pelo novo SDK
    // O novo SDK aceita um array de Contents { role: 'user'|'model', parts: [{ text: '...' }] }
    // ou uma string simples. Vamos passar o histórico montado de forma limpa.
    const contents = messages.map((m: any) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text || m.content || '' }]
    }));

    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-3.5-flash',
      contents,
      config: {
        systemInstruction,
        temperature: 0.7,
        tools: [
          {
            functionDeclarations: [
              {
                name: "create_action_plan",
                description: "Registra oficialmente um novo Plano de Ação 5W2H no banco de dados do sistema após a confirmação final do usuário.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    what: { type: Type.STRING, description: "O que será feito (título ou objetivo principal)" },
                    why: { type: Type.STRING, description: "Por que será feito (motivo ou justificativa)" },
                    where: { type: Type.STRING, description: "Onde será executado (setor, local ou área física)" },
                    when: { type: Type.STRING, description: "Quando será concluído (data no formato ISO YYYY-MM-DD)" },
                    how: { type: Type.STRING, description: "Como será realizado (fases e etapas operacionais detalhadas)" },
                    priority: { type: Type.STRING, enum: ["alta", "media", "baixa"], description: "Prioridade do plano" },
                    budget: { type: Type.STRING, description: "Custo ou orçamento estimado (ex: R$ 0,00 ou R$ 500,00)" }
                  },
                  required: ["what", "why", "where", "when", "how", "priority"]
                }
              }
            ]
          }
        ]
      }
    });

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        try {
          let hasToolCall = false;
          let toolCallArgs: any = null;

          for await (const chunk of responseStream) {
            const functionCalls = chunk.functionCalls;
            if (functionCalls && functionCalls.length > 0) {
              const call = functionCalls[0];
              if (call.name === 'create_action_plan') {
                hasToolCall = true;
                toolCallArgs = call.args;
                break;
              }
            }

            const text = chunk.text;
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }

          if (hasToolCall && toolCallArgs) {
            console.log('🤖 AI triggered create_action_plan:', toolCallArgs);

            // Gerar código único via Supabase
            let code: string | null = null;
            try {
              const { data: nextCode } = await supabase.rpc('get_next_unique_code');
              code = nextCode;
            } catch (err) {
              console.error('Erro na geração do código Supabase do assistente:', err);
            }

            if (!code) {
              code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            }

            // Mapear prioridade para PrioritySLA
            let mappedPrioritySLA = 'MEDIO_15D';
            if (toolCallArgs.priority === 'alta') {
              mappedPrioritySLA = 'URGENTE_24H';
            } else if (toolCallArgs.priority === 'baixa') {
              mappedPrioritySLA = 'VERIFICACAO_MAIOR_15D';
            }

            const dueDate = toolCallArgs.when ? new Date(toolCallArgs.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
            
            let whoId = user?.id;
            if (!whoId) {
              const fallbackDbUser = await prisma.user.findFirst({ select: { id: true } });
              whoId = fallbackDbUser?.id || 'cmnenuh3z0000s6at7vf62i7b';
            }

            const createdPlan = await prisma.actionPlan.create({
              data: {
                what: toolCallArgs.what,
                why: toolCallArgs.why,
                where: toolCallArgs.where,
                when: dueDate,
                how: toolCallArgs.how,
                category: 'Geral',
                status: 'ABERTA',
                prioritySLA: mappedPrioritySLA as any,
                difficulty: toolCallArgs.priority === 'alta' ? '30' : toolCallArgs.priority === 'baixa' ? '10' : '20',
                priority: toolCallArgs.priority || 'media',
                risk: 'adequacao',
                startDate: new Date(),
                whoId: whoId,
                leaderId: whoId,
                organizationId: resolveOrg(user?.organizationId),
                budget: toolCallArgs.budget || 'R$ 0,00',
                reminder: 'Lembrete automático do assistente BOTAÇÃO AI.',
                code
              }
            });

            // Registrar código na auditoria used_codes
            try {
              await supabase
                .from('used_codes')
                .insert({ code, source: 'WEB', action_id: createdPlan.id, used_at: new Date().toISOString() });
            } catch (auditError) {
              console.error('Erro de auditoria (não crítico):', auditError);
            }

            // Avisar Pusher para atualização instantânea em tempo real!
            try {
              await triggerPusherUpdate('main-updates', 'new-action', {
                what: createdPlan.what,
                code,
                timestamp: new Date().toISOString()
              });
              console.log('📡 [PUSHER] Notificado criação do plano via IA:', code);
            } catch (pusherErr) {
              console.error('Erro ao notificar Pusher:', pusherErr);
            }

            // Responder ao usuário com uma confirmação linda formatada
            const confirmationMarkdown = `\n\n🚀 **PLANO DE AÇÃO REGISTRADO COM SUCESSO!** 🚀

Com certeza! Conforme você autorizou, acabo de registrar seu novo plano de ação diretamente na plataforma. Ele agora está ativo e visível instantaneamente nos seus painéis operacionais sob o código único **${code}**!

### 📋 Detalhes do Plano de Ação 5W2H
*   **🎯 O que (What):** ${toolCallArgs.what}
*   **🔥 Por que (Why):** ${toolCallArgs.why}
*   **📍 Onde (Where):** ${toolCallArgs.where}
*   **👤 Quem (Who):** ${user?.name || 'Responsável Operacional'} (Liderança direta)
*   **⏱️ Quando (When):** ${dueDate.toLocaleDateString('pt-BR')} (Prazo limite de conclusão)
*   **🛠️ Como (How):** ${toolCallArgs.how}
*   **💰 Quanto custa (How Much):** ${toolCallArgs.budget || 'R$ 0,00'}

### 🛡️ Lembrete de Segurança do BOTAÇÃO AI
*"Nenhum trabalho é tão urgente ou importante que não possa ser feito com total segurança."* Certifique-se de preencher a APR (Análise Preliminar de Risco) antes de iniciar qualquer atividade física de execução na planta.

Você gostaria que eu gerasse um roteiro rápido de DDS sobre este assunto para você aplicar com sua equipe? Estou pronto para te dar todo o suporte! 🦾⚡`;

            controller.enqueue(encoder.encode(confirmationMarkdown));
          }
        } catch (err: any) {
          console.error('❌ Erro durante o stream do Gemini:', err);
          controller.error(err);
        } finally {
          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Transfer-Encoding': 'chunked',
      },
    });
  } catch (error: any) {
    console.error('❌ Erro no processamento do chatbot:', error);
    return NextResponse.json({ 
      error: 'Ocorreu um erro ao processar sua solicitação de IA. Detalhes: ' + error.message 
    }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ status: 'ok', msg: 'Api Route Chat is successfully loaded!' });
}

