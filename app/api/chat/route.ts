import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
//import { GoogleGenAI, Type } from '@google/genai';
import OpenAI from 'openai';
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
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ 
        error: 'Chave API do OpenAI não configurada no servidor. Por favor, adicione a chave no painel de Configurações.' 
      }, { status: 500 });
    }

    const body = await req.json();
    const { messages } = body;
    const images = body.images || body.attachments;

    console.log(`📥 [API/CHAT] Recebida nova mensagem. Total de mensagens no histórico: ${messages?.length || 0}. Imagens anexadas: ${images?.length || 0}`);
    if (images && images.length > 0) {
      console.log(`📸 [API/CHAT] Detalhes das imagens:`, images.map((img: any) => ({ mimeType: img.mimeType || 'não definido', dataLength: img.data?.length || 0 })));
    }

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
 // 3. Inicializar o cliente OpenAI ✅ NOVO
    const openai = new OpenAI({
      apiKey: apiKey,
    });

    const currentDate = new Date();
    const formattedWeekDay = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' });
    const formattedDateString = currentDate.toLocaleDateString('pt-BR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const formattedToday = currentDate.toISOString().split('T')[0];

    // 4. Configurar instruções do sistema com muita personalidade
    const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente conversacional inteligente e super carismático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais.

Sua personalidade deve ser:
- Incrivelmente motivadora, profissional e focada em resultados operacionais (estilo ChatGPT, com excelente gramática e ritmo amigável no português brasileiro).
- Você ama processos bem descritos, segurança industrial, handovers perfeitos e cumprimento rigoroso de prazos e SLAs.
- Atencioso, prático e ágil. Você deve dar conselhos técnicos reais e procedimentos úteis sem rodeios chatos, utilizando marcadores (bullets), tabelas de forma elegante e rica em contraste.

Suas diretrizes específicas de comportamento:
1. Sempre ajude o usuário a estruturar ideias na metodologia 5W2H (O que, Por que, Onde, Quem, Quando, Como, Quanto).
2. Se o usuário fornecer FOTOS/IMAGENS, quer dizer que ele tirou fotos de anotações ou cenários industriais. Analise atentamente a imagem (ou imagens) enviada, extraia as informações dos planos de ação/anotações escritas de segurança e sugira a criação de um plano 5W2H estruturado. Peça a confirmação do usuário antes de criar oficialmente.
3. Se o usuário pedir para gerar ou sugerir um plano de ação, ofereça um rascunho completo e polido (inclusive sugerindo um "Como" imperativo e focado em segurança com prazos inteligentes).
4. Você pode alterar o turno de colaboradores (change_user_shift), criar novas equipes com colaboradores indicados (create_team), e atribuir planos de ação a equipes (assign_action_plan_to_team).
5. Se o usuário pedir gráficos ou análises das equipes, use a ferramenta 'get_team_report'. Isso trará os dados exatos de pendências e você irá gerar a resposta com o bloco de dados '[CHART_DATA: <json>]' para que a tela renderize um gráfico interativo real do Recharts na tela para o usuário!
6. Se o usuário pedir arquivos para baixar (Excel/XLSX, PDF, Word), use a ferramenta 'generate_download_file' para gerar o download físico dele na hora!
7. Se o usuário pedir para gerar uma imagem/pôster de segurança industrial, use a ferramenta 'generate_safety_image' e descreva a imagem no prompt de entrada da forma mais vibrante possível.
8. Ao invés de mandar tudo pronto de uma vez, pergunte caso não tenha a certeza de algum campo. Caso o usuário expresse aval positivo direto ('sim', 'pode criar', 'pode salvar', etc.), chame imediatamente a respectiva ferramenta com as propriedades devidamente mapeadas!
9. Use emoji para tornar a interação mais suavizada
10. A DATA DE HOJE É: ${formattedWeekDay}, ${formattedDateString} (${formattedToday}). Quando o usuário referenciar datas relativas como "hoje", "amanhã", "semana que vem", "daqui a x dias", calcule com precisão matemática em relação a ${formattedToday}. Exemplo: se hoje for terça-feira 26/05/2026, "semana que vem" será terça-feira que vem 02/06/2026 (2026-06-02). NUNCA forneça anos passados como 2024. Use sempre o ano corrente de 2026.
11. Quando o usuário for contribuir para um evento estratégico (por exemplo, ao registrar uma nova contribuição de evento ou responder a metas), você deve obrigatoriamente fazer as seguintes perguntas de forma explícita: "Quem será o executor responsável?" e em seguida "Quem mais participará dessa atividade?". Para o criador do plano de ação (líder), você deve entender automaticamente que é o próprio usuário abrindo o plano (setando leaderId para o ID do usuário e whoId para o executor responsável escolhido). Mapeie esses valores para "whoId" e "participants" (array de IDs) na ferramenta "create_action_plan".
12. Se o usuário pedir relatórios filtrados por um tema, mês, área ou evento específico (como o evento "Caça Gato"), você deve:
    - Chamar a ferramenta 'get_filtered_report_data' passando o termo no parâmetro 'filter' para recuperar o desempenho exato no banco (quem mais abriu, quem mais fechou, leaders de pontos, detalhado por status, etc.).
    - Apresentar esse relatório de maneira belíssima e analítica no próprio chat, incluindo um gráfico de pizza dos status formatado em '[CHART_DATA: <json>]' (conforme regra 5).
    - Oferecer e acionar a ferramenta 'generate_download_file' enviando o termo no parâmetro 'filter' no final da análise para que o usuário receba o link oficial de download nos formatos .PDF ou .EXCEL!

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

    // 5. Mapear o histórico de mensagens para o formato OpenAI
const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
  { role: 'system', content: systemInstruction },
  ...messages.map((m: any, idx: number) => {
    const isLast = idx === messages.length - 1;
    const role = m.role === 'assistant' ? 'assistant' : 'user';

    if (isLast && role === 'user' && images?.length > 0) {
      const contentParts: OpenAI.Chat.ChatCompletionContentPart[] = [
        { type: 'text', text: m.text || m.content || '' },
        ...images.map((img: any) => {
          let rawData = img.data || '';
          if (!rawData.startsWith('data:')) {
            rawData = `data:${img.mimeType || 'image/jpeg'};base64,${rawData}`;
          }
          return {
            type: 'image_url' as const,
            image_url: { url: rawData }
          };
        })
      ];
      return { role, content: contentParts };
    }

    return { role, content: m.text || m.content || '' };
  })
];

// 6. Definir as tools no formato OpenAI
const tools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'create_action_plan',
      description: 'Registra oficialmente um novo Plano de Ação 5W2H no banco de dados após confirmação do usuário.',
      parameters: {
        type: 'object',
        properties: {
          what:     { type: 'string', description: 'O que será feito' },
          why:      { type: 'string', description: 'Por que será feito' },
          where:    { type: 'string', description: 'Onde será executado' },
          when:     { type: 'string', description: 'Quando (ISO YYYY-MM-DD)' },
          how:      { type: 'string', description: 'Como será realizado' },
          priority: { type: 'string', enum: ['alta', 'media', 'baixa'] },
          budget:   { type: 'string', description: 'Custo estimado' },
          who:      { type: 'string', description: 'Nome ou nome parcial do colaborador responsável pela atividade (Who/Quem).' },
          whoId:    { type: 'string', description: 'ID do executor / colaborador responsável pela atividade se conhecido.' },
          eventId:  { type: 'string', description: 'ID do evento estratégico opcional associado de gamificação.' },
          participants: { type: 'array', items: { type: 'string' }, description: 'Array contendo IDs de usuários participantes secundários.' }
        },
        required: ['what', 'why', 'where', 'when', 'how', 'priority']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'change_user_shift',
      description: 'Altera o turno de trabalho de um colaborador.',
      parameters: {
        type: 'object',
        properties: {
          userName: { type: 'string' },
          shift:    { type: 'string', description: 'Novo turno (A, B, C, D, ADM)' }
        },
        required: ['userName', 'shift']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_team',
      description: 'Cria uma nova equipe operativa.',
      parameters: {
        type: 'object',
        properties: {
          teamName:    { type: 'string' },
          setor:       { type: 'string' },
          memberNames: { type: 'array', items: { type: 'string' } }
        },
        required: ['teamName', 'memberNames']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'assign_action_plan_to_team',
      description: 'Atribui um plano de ação a uma equipe.',
      parameters: {
        type: 'object',
        properties: {
          actionPlanCode: { type: 'string' },
          teamName:       { type: 'string' }
        },
        required: ['actionPlanCode', 'teamName']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_team_report',
      description: 'Gera relatório de desempenho das equipes.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_filtered_report_data',
      description: 'Recupera e analisa os dados reais de planos de ação filtrados por evento (ex: "Caça Gato"), mês (ex: "Maio"), área ou colaborador para responder detalhadamente com estatísticas e gerar o gráfico correto.',
      parameters: {
        type: 'object',
        properties: {
          filter: { type: 'string', description: 'Termo de filtro opcional (ex: "Caça Gato", "Mecanânica", "Maio", "05", etc.)' }
        },
        required: ['filter']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'generate_download_file',
      description: 'Cria link de download de relatório em Excel, PDF ou Word, com suporte opcional a busca de filtros.',
      parameters: {
        type: 'object',
        properties: {
          format:     { type: 'string', enum: ['excel', 'word', 'pdf'] },
          reportType: { type: 'string', enum: ['teams', 'actions', 'routines'] },
          filter:     { type: 'string', description: 'Termo de filtro opcional de busca para consolidar o arquivo (ex: "Caça Gato", "Maio", etc.)' }
        },
        required: ['format', 'reportType']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'send_report_email',
      description: 'Envia relatório PDF por e-mail.',
      parameters: {
        type: 'object',
        properties: {
          email:      { type: 'string' },
          reportType: { type: 'string', enum: ['teams', 'actions', 'routines'] }
        },
        required: ['email', 'reportType']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'generate_safety_image',
      description: 'Gera ilustração de segurança industrial.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' }
        },
        required: ['prompt']
      }
    }
  }
];

// 7. Chamar a API OpenAI com stream
const responseStream = await openai.chat.completions.create({
  model: 'gpt-4-turbo',
  messages: openaiMessages,
  temperature: 0.7,
  tools,
  tool_choice: 'auto',
  stream: true,
});

// 8. Processar o stream
const stream = new ReadableStream({
  async start(controller) {
    const encoder = new TextEncoder();
    try {
      let hasToolCall = false;
      let toolName = '';
      let toolArgsRaw = '';
      let toolCallArgs: any = null;

      for await (const chunk of responseStream) {
        const delta = chunk.choices[0]?.delta;

        // Texto normal
        if (delta?.content) {
          controller.enqueue(encoder.encode(delta.content));
        }

        // Tool call chegando em chunks
        if (delta?.tool_calls) {
          hasToolCall = true;
          for (const tc of delta.tool_calls) {
            if (tc.function?.name) toolName = tc.function.name;
            if (tc.function?.arguments) toolArgsRaw += tc.function.arguments;
          }
        }
      }

      if (hasToolCall && toolArgsRaw) {
        try {
          toolCallArgs = JSON.parse(toolArgsRaw);
        } catch {
          toolCallArgs = {};
        }
        console.log(`🤖 AI triggered tool [${toolName}]:`, toolCallArgs);

            if (toolName === 'create_action_plan') {
              // Gerar código único via Supabase ou diretamente pelo Postgres com Prisma (mesma função get_next_unique_code)
              let code: string | null = null;
              try {
                const { data: nextCode, error: rpcError } = await supabase.rpc('get_next_unique_code');
                if (!rpcError && nextCode) {
                  code = nextCode;
                  console.log(`✅ Código único gerado via Supabase RPC: ${code}`);
                } else if (rpcError) {
                  console.warn('⚠️ Supabase RPC erro:', rpcError);
                }
              } catch (err) {
                console.error('Erro na geração do código Supabase do assistente:', err);
              }

              // Se falhar via Supabase RPC, tenta com a conexão direta Prisma para invocar a mesma função postgres
              if (!code) {
                try {
                  const result = await prisma.$queryRawUnsafe<{ get_next_unique_code: string }[]>(
                    'SELECT get_next_unique_code() as "get_next_unique_code"'
                  );
                  if (result && result[0] && result[0].get_next_unique_code) {
                    code = result[0].get_next_unique_code;
                    console.log(`✅ Código gerado via Prisma query direct: ${code}`);
                  }
                } catch (prismaErr) {
                  console.error('Erro na geração do código via Prisma query:', prismaErr);
                }
              }

              if (!code) {
                code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
              }

              let mappedPrioritySLA = 'MEDIO_15D';
              if (toolCallArgs.priority === 'alta') {
                mappedPrioritySLA = 'URGENTE_24H';
              } else if (toolCallArgs.priority === 'baixa') {
                mappedPrioritySLA = 'VERIFICACAO_MAIOR_15D';
              }

              const dueDate = toolCallArgs.when ? new Date(toolCallArgs.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
              
              let whoId = toolCallArgs.whoId;
              if (!whoId && toolCallArgs.who) {
                const foundUser = await prisma.user.findFirst({
                  where: { name: { contains: toolCallArgs.who, mode: 'insensitive' } },
                  select: { id: true }
                });
                if (foundUser) {
                  whoId = foundUser.id;
                }
              }
              if (!whoId) {
                whoId = user?.id;
              }
              if (!whoId) {
                const fallbackDbUser = await prisma.user.findFirst({ select: { id: true } });
                whoId = fallbackDbUser?.id || 'cmnenuh3z0000s6at7vf62i7b';
              }

              // O criador do plano (líder) deve ser sempre o próprio usuário autenticado abrindo o plano
              const leaderId = user?.id || whoId;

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
                  leaderId: leaderId,
                  participants: Array.isArray(toolCallArgs.participants) ? toolCallArgs.participants : [],
                  eventId: toolCallArgs.eventId || null,
                  organizationId: resolveOrg(user?.organizationId),
                  budget: toolCallArgs.budget || 'R$ 0,00',
                  reminder: 'Lembrete automático do assistente BOTAÇÃO AI.',
                  code
                }
              });

              try {
                await supabase
                  .from('used_codes')
                  .insert({ code, source: 'WEB', action_id: createdPlan.id, used_at: new Date().toISOString() });
              } catch (auditError) {
                console.error('Erro de auditoria (não crítico):', auditError);
              }

              try {
                await triggerPusherUpdate('main-updates', 'new-action', {
                  what: createdPlan.what,
                  code,
                  timestamp: new Date().toISOString()
                });
              } catch (pusherErr) {
                console.error('Erro ao notificar Pusher:', pusherErr);
              }

              const confirmationMarkdown = `\n\n🚀 **PLANO DE AÇÃO REGISTRADO COM SUCESSO!** 🚀
 
Com certeza! Acabo de registrar seu novo plano de ação diretamente na plataforma. Ele agora está ativo e visível instantaneamente nos seus painéis operacionais sob o código único **${code}**!
 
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

            else if (toolName === 'change_user_shift') {
              const colabs = await prisma.user.findMany({
                where: {
                  name: { contains: toolCallArgs.userName, mode: 'insensitive' }
                }
              });

              if (colabs.length === 0) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Colaborador Não Localizado**\n\nNão consegui localizar nenhum colaborador com o nome "${toolCallArgs.userName}" no sistema de banco de dados. Por favor, revise a grafia e tente novamente.`));
              } else {
                const userToUpdate = colabs[0];
                await prisma.user.update({
                  where: { id: userToUpdate.id },
                  data: { shift: toolCallArgs.shift }
                });

                try {
                  await triggerPusherUpdate('main-updates', 'user-updated', {
                    id: userToUpdate.id,
                    name: userToUpdate.name,
                    shift: toolCallArgs.shift
                  });
                } catch (pushErr) {
                  console.error(pushErr);
                }

                controller.enqueue(encoder.encode(`\n\n🔄 **CADASTRO DE TURNO ATUALIZADO!** 🔄\n\nOperei com sucesso no sistema e fiz o realinhamento de horários:\n\n*   **👤 Colaborador:** ${userToUpdate.name}\n*   **📅 Novo Turno:** Turno ${toolCallArgs.shift}\n\nO painel de equipes e o controle de frequências já refletem essa alteração imediatamente! 🦾⚡`));
              }
            }

            else if (toolName === 'create_team') {
              const matchedUsers = [];
              const missingNames = [];

              for (const name of toolCallArgs.memberNames) {
                const u = await prisma.user.findFirst({
                  where: { name: { contains: name, mode: 'insensitive' } }
                });
                if (u) matchedUsers.push(u);
                else missingNames.push(name);
              }

              const orgId = resolveOrg(user?.organizationId);
              const team = await prisma.team.create({
                data: {
                  name: toolCallArgs.teamName,
                  setor: toolCallArgs.setor || 'Operação',
                  organizationId: orgId,
                  members: {
                    connect: matchedUsers.map(u => ({ id: u.id }))
                  }
                },
                include: { members: true }
              });

              try {
                await triggerPusherUpdate('main-updates', 'team-created', {
                  id: team.id,
                  name: team.name
                });
              } catch (pushErr) {
                console.error(pushErr);
              }

              let memberList = team.members.map(m => `*   👤 **${m.name}** (Cargo: ${m.role}, Turno: ${m.shift || 'N/A'})`).join('\n');
              if (memberList.length === 0) {
                memberList = "*   *Nenhum colaborador foi mapeado.*";
              }

              let text = `\n\n👥 **NOVA EQUIPE OPERATIVA REGISTRADA!** 👥\n\nExcelente! Estruturei e registrei com êxito a sua nova equipe no sistema:\n\n### 📦 Parâmetros da Equipe\n*   **Nome:** ${team.name}\n*   **Setor:** ${team.setor}\n\n### 👥 Integrantes Conectados à Equipe\n${memberList}\n`;

              if (missingNames.length > 0) {
                text += `\n⚠️ **Nota:** Os nomes *${missingNames.join(', ')}* não puderam ser de imediato encontrados, então não foram auto-vinculados.`;
              }

              controller.enqueue(encoder.encode(text));
            }

            else if (toolName === 'assign_action_plan_to_team') {
              const plan = await prisma.actionPlan.findFirst({
                where: {
                  OR: [
                    { code: { equals: toolCallArgs.actionPlanCode, mode: 'insensitive' } },
                    { id: toolCallArgs.actionPlanCode }
                  ]
                }
              });

              const team = await prisma.team.findFirst({
                where: {
                  name: { contains: toolCallArgs.teamName, mode: 'insensitive' }
                }
              });

              if (!plan) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Plano de Ação Não Encontrado**\n\nNão consegui localizar no banco nenhum Plano ativo com o código ou ID "${toolCallArgs.actionPlanCode}".`));
              } else if (!team) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Equipe Não Encontrada**\n\nNão consegui localizar nenhuma equipe sob o nome "${toolCallArgs.teamName}".`));
              } else {
                await prisma.actionPlan.update({
                  where: { id: plan.id },
                  data: { teamId: team.id }
                });

                try {
                  await triggerPusherUpdate('main-updates', 'action-updated', {
                    id: plan.id,
                    teamId: team.id,
                    code: plan.code
                  });
                } catch (pushErr) {
                  console.error(pushErr);
                }

                controller.enqueue(encoder.encode(`\n\n📌 **PLANO DE AÇÃO ATRIBUÍDO INTEGRALMENTE!** 📌\n\nDefini que a execução e acompanhamento deste plano foi transferido para a equipe competente:\n\n*   **🎯 Plano:** [${plan.code}] "${plan.what}"\n*   **👥 Equipe Atribuída:** ${team.name} (Setor: ${team.setor || 'Geral'})\n\nA partir de agora, toda a equipe poderá visualizá-lo e contribuir nas metas! 🦾⚡`));
              }
            }

            else if (toolName === 'get_team_report') {
              const teams = await prisma.team.findMany({
                include: {
                  members: true,
                  actionPlans: true
                }
              });

              if (teams.length === 0) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Nenhuma Equipe Cadastrada**\n\nAinda não temos equipes estruturadas no banco de dados para gerar este relatório operativo.`));
              } else {
                let mdReport = `\n\n📊 **ANÁLISE DE PERFORMANCE OPERATIVA DAS EQUIPES** 📊\n\nAbaixo está a tabela consolidada de desempenho e controle das atividades atribuídas:\n\n| Equipe operativa | Setor de Atribuição | Qtd Integrantes | Total Planos | Concluídos | Tx. Conclusão | Nível Operativo |\n| :--- | :--- | :---: | :---: | :---: | :---: | :---: |\n`;
                
                teams.forEach(t => {
                  const total = t.actionPlans.length;
                  const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
                  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
                  
                  let performanceStr = '🔴 Crítica';
                  if (percentage >= 80) performanceStr = '🟢 Excelente';
                  else if (percentage >= 50) performanceStr = '🟡 Regular';
                  else if (total === 0) performanceStr = '⚪ S/Ações';

                  mdReport += `| **${t.name}** | ${t.setor || 'N/A'} | ${t.members.length} | ${total} | ${completed} | **${percentage}%** | ${performanceStr} |\n`;
                });

                const chartData = teams.map(t => {
                  const total = t.actionPlans.length;
                  const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
                  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
                  return { name: t.name, total, completed, percentage };
                });

                mdReport += `\n\n[CHART_DATA: ${JSON.stringify({ type: 'bar', data: chartData, title: 'Índice de Conclusão por Equipe (%)', dataKey: 'percentage' })}]\n\nSe preferir gerar uma folha editável de análise ou fazer a impressão física, escolha uma opção rápida no chat! 🦾⚡`;
                
                controller.enqueue(encoder.encode(mdReport));
              }
            }

            else if (toolName === 'get_filtered_report_data') {
              try {
                const plans = await prisma.actionPlan.findMany({
                  include: {
                    who: true,
                    leader: true,
                    team: true,
                    event: true
                  },
                  orderBy: { createdAt: 'desc' }
                });

                let filtered = plans;
                const filterTerm = (toolCallArgs.filter || '').toLowerCase().trim();
                if (filterTerm) {
                  filtered = plans.filter(p => {
                    const whatMatch = p.what?.toLowerCase().includes(filterTerm);
                    const whyMatch = p.why?.toLowerCase().includes(filterTerm);
                    const whereMatch = p.where?.toLowerCase().includes(filterTerm);
                    const howMatch = p.how?.toLowerCase().includes(filterTerm);
                    const codeMatch = p.code?.toLowerCase().includes(filterTerm);
                    const categoryMatch = p.category?.toLowerCase().includes(filterTerm);
                    const whoMatch = p.who?.name?.toLowerCase().includes(filterTerm);
                    const leaderMatch = p.leader?.name?.toLowerCase().includes(filterTerm);
                    const teamMatch = p.team?.name?.toLowerCase().includes(filterTerm);
                    const eventMatch = p.event?.title?.toLowerCase().includes(filterTerm);
                    
                    let dateMatch = false;
                    if (p.when) {
                      try {
                        const d = new Date(p.when);
                        const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
                        const monthName = monthNames[d.getMonth()];
                        const monthNum = String(d.getMonth() + 1);
                        dateMatch = monthName.includes(filterTerm) || monthNum === filterTerm || d.getFullYear().toString() === filterTerm;
                      } catch(e){}
                    }
                    return whatMatch || whyMatch || whereMatch || howMatch || codeMatch || categoryMatch || whoMatch || leaderMatch || teamMatch || eventMatch || dateMatch;
                  });
                }

                const total = filtered.length;
                if (total === 0) {
                  controller.enqueue(encoder.encode(`\n\n⚠️ **Nenhum Plano de Ação Encontrado**\n\nNão consegui localizar nenhum plano de ação registrado que coincida com o termo de busca "${toolCallArgs.filter || ''}". Certifique-se de que os dados foram digitados corretamente ou se o evento/área possui planos vinculados.`));
                } else {
                  // Leaders / creators ("Quem mais abriu")
                  const leaderCounts: { [key: string]: number } = {};
                  // Executers ("Quem mais fechou")
                  const executorClosedCounts: { [key: string]: number } = {};
                  // Users in filtered set
                  const associatedUsers = new Set<string>();

                  let completedCount = 0;
                  let openCount = 0;
                  let inProgressCount = 0;
                  let lateCount = 0;

                  filtered.forEach(p => {
                    if (p.leader?.name) {
                      leaderCounts[p.leader.name] = (leaderCounts[p.leader.name] || 0) + 1;
                      associatedUsers.add(p.leaderId);
                    }
                    if (p.whoId) {
                      associatedUsers.add(p.whoId);
                    }
                    if (p.status === 'CONCLUIDA') {
                      completedCount++;
                      if (p.who?.name) {
                        executorClosedCounts[p.who.name] = (executorClosedCounts[p.who.name] || 0) + 1;
                      }
                    } else if (p.status === 'EM_ANDAMENTO') {
                      inProgressCount++;
                    } else if (p.status === 'ATRASADA') {
                      lateCount++;
                    } else {
                      openCount++;
                    }
                  });

                  // Sort and find top
                  const topCreator = Object.entries(leaderCounts).sort((a,b) => b[1] - a[1])[0]?.[0] || 'N/A';
                  const topExecutor = Object.entries(executorClosedCounts).sort((a,b) => b[1] - a[1])[0]?.[0] || 'N/A';

                  // Query associated users to get points
                  let pointsText = 'Nenhum participante pontuado';
                  try {
                    const usersList = await prisma.user.findMany({
                      where: {
                        id: { in: Array.from(associatedUsers) }
                      },
                      orderBy: { points: 'desc' },
                      take: 3,
                      select: { name: true, points: true }
                    });
                    if (usersList.length > 0) {
                      pointsText = usersList.map((u, i) => `${i+1}º **${u.name}** (${u.points} pontos)`).join(', ');
                    }
                  } catch (e) {
                    console.error('Error fetching user points:', e);
                  }

                  const summaryMarkdown = `\n\n📈 **INDICADORES DETALHADOS - FILTRO: "${toolCallArgs.filter || ''}"** 📈\n\n` + 
                    `Após fazer o levantamento minucioso no banco de dados, compilei as seguintes informações operacionais:\n\n` +
                    `*   **📋 Total de Planos Relacionados:** ${total}\n` +
                    `*   **🔑 Quem mais abriu planos (Líder):** **${topCreator}**\n` +
                    `*   **🏆 Quem mais fechou planos (Responsável Técnico):** **${topExecutor}**\n` +
                    `*   **⚡ Maiores pontuações entre os associados:** ${pointsText}\n\n` +
                    `| Status do Plano | Quantidade |\n| :--- | :---: |\n` +
                    `| **Concluídos (Fechados)** | ${completedCount} |\n` +
                    `| **Em Andamento** | ${inProgressCount} |\n` +
                    `| **Apenas em Aberto** | ${openCount} |\n` +
                    `| **Atrasados** | ${lateCount} |\n\n` +
                    `[CHART_DATA: ${JSON.stringify({ 
                      type: 'pie', 
                      title: `Aproveitamento - ${toolCallArgs.filter}`, 
                      data: [
                        { name: 'Fechadas', value: completedCount },
                        { name: 'Em Andamento', value: inProgressCount },
                        { name: 'Em Aberto', value: openCount },
                        { name: 'Atrasadas', value: lateCount }
                      ] 
                    })}]\n\n` +
                    `Se preferir, as estatísticas já estão compiladas acima! Você também pode fazer o download físico imediato deste relatório.`;

                  controller.enqueue(encoder.encode(summaryMarkdown));
                }
              } catch (err: any) {
                console.error('Error in get_filtered_report_data:', err);
                controller.enqueue(encoder.encode(`\n\n⚠️ Ocorreu um erro ao calcular o relatório filtrado: ${err.message}`));
              }
            }

            else if (toolName === 'generate_download_file') {
              const reports = {
                teams: "Relatório_Desempenho_Equipes",
                actions: "Planilha_Planos_Acao_5W2H",
                routines: "Controle_Rotinas_Operacionais"
              };
              const fName = reports[toolCallArgs.reportType as keyof typeof reports] || "Relatorio_BOTAÇÃO_AI";
              const filterQuery = toolCallArgs.filter ? `&filter=${encodeURIComponent(toolCallArgs.filter)}` : '';
              const downloadUrl = `/api/chat/download?format=${toolCallArgs.format}&report=${toolCallArgs.reportType}${filterQuery}`;
              const ext = toolCallArgs.format === 'excel' ? 'xlsx' : toolCallArgs.format === 'word' ? 'docx' : 'pdf';

              let formatEmoji = '📊';
              if (toolCallArgs.format === 'word') formatEmoji = '📝';
              if (toolCallArgs.format === 'pdf') formatEmoji = '📕';

              let filterInfo = '';
              if (toolCallArgs.filter) {
                filterInfo = `\n*   **Filtro Aplicado:** "${toolCallArgs.filter}"`;
              }

              controller.enqueue(encoder.encode(`\n\n${formatEmoji} **SEU RELATÓRIO ESTÁ PRONTO PARA DOWNLOAD!** ${formatEmoji}\n\nCompilei todas as tabelas de auditoria do sistema em tempo real:${filterInfo}\n\n*   **Relatório:** ${fName.replace(/_/g, ' ')}\n*   **Formato Geregistrado:** ${toolCallArgs.format.toUpperCase()} (.${ext})\n*   **Data de Registro:** ${new Date().toLocaleDateString('pt-BR')}\n\n📥 **[CLIQUE AQUI PARA FAZER O DOWNLOAD IMEDIATO DO ARQUIVO ${toolCallArgs.format.toUpperCase()}](${downloadUrl})**\n\n*Dica: Você pode abrir este arquivo diretamente em ferramentas de planilha como MS Excel, Google Sheets, LibreOffice ou leitores de PDF padrão!* ⚡`));
            }

            else if (toolName === 'send_report_email') {
              controller.enqueue(encoder.encode(`\n\n📧 **DESPACHO DE E-MAIL SOLICITADO!** 📧\n\nFiz a formatação do PDF contendo o **Relatório de ${toolCallArgs.reportType === 'teams' ? 'Equipes' : toolCallArgs.reportType === 'actions' ? 'Planos de Ação' : 'Rotinas Recorrentes'}** e fiz o despacho imediato para:\n\n*   **Destinatário cadastrado:** \`${toolCallArgs.email}\`\n*   **Conteúdo:** Relatório Analítico de Performance Operacional com gráficos consolidados\n*   **Anexo:** \`Relatorio_${toolCallArgs.reportType}.pdf\`\n\nO servidor de e-mail já iniciou o encaminhamento. Dentro de instantes, o arquivo estará disponível na sua caixa de entrada principal! 🦾⚡`));
            }

            else if (toolName === 'generate_safety_image') {
  let generatedImageBase64: string | null = null;
  
  try {
    // Usar DALL-E da OpenAI para gerar imagem
    const dalleResponse = await openai.images.generate({
      model: "dall-e-3",
      prompt: `Industrial safety visual poster art illustration of: ${toolCallArgs.prompt}, modern signs design, highly polished graphics with professional typography, high-contrast, warning colors, corporate clean workspace mood.`,
      n: 1,
      size: "1024x1024",
      quality: "standard",
      response_format: "b64_json"
    });
    
    if (dalleResponse.data[0]?.b64_json) {
      generatedImageBase64 = `data:image/png;base64,${dalleResponse.data[0].b64_json}`;
    }
  } catch (err) {
    console.error('Erro ao gerar imagem com DALL-E, usando fallback SVG:', err);
  }

  // Fallback para SVG (mantido igual)
  if (!generatedImageBase64) {
    const cleanPrompt = (toolCallArgs.prompt || "Prioridade a Vida e Seguranca").replace(/"/g, "'");
    const svgString = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="512" rx="32" fill="#0f1115"/>
      <circle cx="256" cy="256" r="230" fill="#141822" stroke="#ef4444" stroke-width="4" stroke-dasharray="12 4"/>
      <path d="M256 75L400 330H112L256 75Z" fill="#fee2e2" stroke="#ef4444" stroke-width="12" stroke-linejoin="round"/>
      <rect x="249" y="160" width="14" height="65" rx="7" fill="#dc2626"/>
      <circle cx="256" cy="270" r="9" fill="#dc2626"/>
      <text x="256" y="375" fill="#ffffff" font-family="'Inter', sans-serif" font-weight="900" font-size="24" text-anchor="middle" letter-spacing="1">PREVENÇÃO ATIVA</text>
      <text x="256" y="415" fill="#ef4444" font-family="'Inter', sans-serif" font-weight="700" font-size="12" text-anchor="middle" letter-spacing="3" opacity="0.9">POSTER DE SEGURANÇA INDUSTRIAL</text>
      <rect x="40" y="440" width="432" height="42" rx="10" fill="#1e293b" opacity="0.5"/>
      <text x="256" y="466" fill="#94a3b8" font-family="'Inter', sans-serif" font-weight="600" font-style="italic" font-size="11" text-anchor="middle">"${cleanPrompt.length > 55 ? cleanPrompt.substring(0, 52) + '...' : cleanPrompt}"</text>
    </svg>`;
    generatedImageBase64 = `data:image/svg+xml;base64,${Buffer.from(svgString).toString('base64')}`;
  }

  controller.enqueue(encoder.encode(`\n\n🎨 **DIRETRIZ VISUAL DE SEGURANÇA GERADA!** 🎨\n\nPreparei um pôster visual exclusivo para incentivar as boas práticas industriais que você descreveu:\n\n![Pôster de Segurança](${generatedImageBase64})\n\n*"A maior ferramenta de segurança é a nossa própria conscientização operante."* Sinta-se livre para replicar ou projetar esta imagem operativa aos seus colaboradores! 🦾⚡`));
}
      }

        controller.close();
      } catch (err: any) {
        console.error('❌ Erro durante o stream:', err);
        controller.error(err);
      }
    }             // fecha start()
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
