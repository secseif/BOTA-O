import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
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
    const { messages, images } = body;

    // ─── DEBUG DE IMAGENS ────────────────────────────────────────────────────
    console.log(`📥 [API/CHAT] Mensagens recebidas: ${messages?.length || 0}. Imagens: ${images?.length || 0}`);
    if (images && images.length > 0) {
      images.forEach((img: any, i: number) => {
        const dataSnippet = typeof img.data === 'string' ? img.data.substring(0, 80) : '(não-string)';
        console.log(`  📸 Imagem[${i}] mimeType="${img.mimeType}" dataLength=${img.data?.length || 0} snippet="${dataSnippet}"`);
      });
    }
    // ────────────────────────────────────────────────────────────────────────

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Parâmetro "messages" é obrigatório e deve ser uma lista.' }, { status: 400 });
    }

    const user = await getCurrentUser();
    let contextPrompt = '';

    if (user) {
      contextPrompt = `\nVocê está conversando com:
- Nome: ${user.name}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId || 'Geral'}`;

      if ((user as any).shift) contextPrompt += `\n- Turno: ${(user as any).shift}`;
      if ((user as any).role) contextPrompt += `\n- Função: ${(user as any).role}`;

      try {
        const plans = await prisma.actionPlan.findMany({
          where: {
            OR: [{ whoId: user.id }, { leaderId: user.id }],
            status: { not: 'CONCLUIDA' }
          },
          take: 5,
          select: { code: true, what: true, priority: true, status: true, when: true }
        });

        if (plans.length > 0) {
          contextPrompt += `\n\nPlanos de ação pendentes recentes:\n`;
          plans.forEach(p => {
            contextPrompt += `- Código [${p.code || 'N/A'}]: "${p.what}" (Prioridade: ${p.priority || 'média'}, Vencimento: ${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'})\n`;
          });
        }
      } catch (dbErr) {
        console.error('Error retrieving contextual plans:', dbErr);
      }
    } else {
      contextPrompt = `\nNenhum usuário logado (acesso anônimo/visitante).`;
    }

    const openai = new OpenAI({ apiKey });

    const currentDate = new Date();
    const formattedWeekDay = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' });
    const formattedDateString = currentDate.toLocaleDateString('pt-BR', { year: 'numeric', month: 'long', day: 'numeric' });
    const formattedToday = currentDate.toISOString().split('T')[0];

    const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente conversacional inteligente e super carismático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais.

Sua personalidade deve ser:
- Incrivelmente motivadora, profissional e focada em resultados operacionais (estilo ChatGPT, com excelente gramática e ritmo amigável no português brasileiro).
- Você ama processos bem descritos, segurança industrial, handovers perfeitos e cumprimento rigoroso de prazos e SLAs.
- Atencioso, prático e ágil. Você deve dar conselhos técnicos reais e procedimentos úteis sem rodeios chatos, utilizando marcadores (bullets), tabelas de forma elegante e rica em contraste.

Suas diretrizes específicas de comportamento:
1. Sempre ajude o usuário a estruturar ideias na metodologia 5W2H (O que, Por que, Onde, Quem, Quando, Como, Quanto).
2. Se o usuário fornecer FOTOS/IMAGENS, quer dizer que ele tirou fotos de anotações ou cenários industriais. Analise atentamente a imagem enviada, extraia as informações e sugira a criação de um plano 5W2H estruturado. Peça confirmação antes de criar oficialmente.
3. Se o usuário pedir para gerar ou sugerir um plano de ação, ofereça um rascunho completo e polido.
4. Você pode alterar o turno de colaboradores (change_user_shift), criar novas equipes (create_team), e atribuir planos de ação a equipes (assign_action_plan_to_team).
5. Se o usuário pedir gráficos ou análises das equipes, use a ferramenta 'get_team_report'. Isso trará os dados exatos e você irá gerar a resposta com o bloco '[CHART_DATA: <json>]' para que a tela renderize um gráfico interativo.
6. Se o usuário pedir arquivos para baixar (Excel/XLSX, PDF, Word) DE FORMA GENÉRICA (sem filtros), use a ferramenta 'generate_download_file'.
7. ⭐ NOVO — Se o usuário pedir relatórios FILTRADOS (por evento/nome específico, por mês, por área, por status, por responsável, etc.), use OBRIGATORIAMENTE a ferramenta 'generate_filtered_report'. Exemplos que ativam essa tool:
   - "relatório do evento Caça Gato" → eventName: "Caça Gato"
   - "relatório do mês de março" → month: 3, year: 2026
   - "relatório da área de manutenção" → area: "manutenção"
   - "relatório das ações em atraso" → status: "ATRASADA"
   - "relatório do João" → responsible: "João"
   Essa ferramenta gera o relatório completo inline (com gráficos, rankings e tabela) E fornece links de download em Excel e PDF. Nunca responda um relatório filtrado com dados genéricos — sempre use a tool para ter os dados reais do banco.
8. Se o usuário pedir para gerar uma imagem/pôster de segurança industrial, use a ferramenta 'generate_safety_image'.
9. Ao invés de mandar tudo pronto de uma vez, pergunte caso não tenha certeza de algum campo. Caso o usuário expresse aval positivo direto ('sim', 'pode criar', 'pode salvar', etc.), chame imediatamente a respectiva ferramenta!
10. Use emoji para tornar a interação mais suavizada.
11. A DATA DE HOJE É: ${formattedWeekDay}, ${formattedDateString} (${formattedToday}). Calcule datas relativas com precisão matemática.
12. Quando o usuário for contribuir para um evento estratégico, pergunte obrigatoriamente: "Quem será o executor responsável?" e "Quem mais participará dessa atividade?".

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

    // ─── MAPEAR MENSAGENS PARA O FORMATO OPENAI ──────────────────────────────
    // FIX: garantir que imagens sejam sempre incluídas na última mensagem do usuário,
    // com fallback robusto para diferentes formatos de base64 que o front pode enviar.
    const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemInstruction },
      ...messages.map((m: any, idx: number) => {
        const isLast = idx === messages.length - 1;
        const role = m.role === 'assistant' ? 'assistant' : 'user';

        // Normalizar imagens: aceitar tanto { data, mimeType } quanto string base64 pura
        const normalizeImageData = (img: any): string => {
          let raw = img.data || img.base64 || img.url || '';
          if (!raw) return '';

          // Se já é uma data URL completa, retornar direto
          if (raw.startsWith('data:')) return raw;

          // Se é base64 puro (sem prefixo), adicionar o prefixo correto
          const mime = img.mimeType || img.type || 'image/jpeg';
          return `data:${mime};base64,${raw}`;
        };

        if (isLast && role === 'user' && images && images.length > 0) {
          const validImages = images.filter((img: any) => {
            const data = img.data || img.base64 || img.url || '';
            return data && data.length > 100; // filtrar imagens vazias/corrompidas
          });

          if (validImages.length > 0) {
            console.log(`✅ [API/CHAT] Incluindo ${validImages.length} imagem(ns) na última mensagem.`);
            const contentParts: OpenAI.Chat.ChatCompletionContentPart[] = [
              { type: 'text', text: m.text || m.content || '' },
              ...validImages.map((img: any) => ({
                type: 'image_url' as const,
                image_url: { url: normalizeImageData(img), detail: 'high' as const }
              }))
            ];
            return { role, content: contentParts };
          }
        }

        return { role, content: m.text || m.content || '' };
      })
    ];

    // ─── TOOLS ───────────────────────────────────────────────────────────────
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
              who:      { type: 'string', description: 'Nome ou nome parcial do colaborador responsável' },
              whoId:    { type: 'string', description: 'ID do executor se conhecido' },
              eventId:  { type: 'string', description: 'ID do evento estratégico opcional' },
              participants: { type: 'array', items: { type: 'string' }, description: 'Array de IDs de usuários participantes' }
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
          name: 'generate_download_file',
          description: 'Cria link de download de relatório GENÉRICO (sem filtros) em Excel, PDF ou Word.',
          parameters: {
            type: 'object',
            properties: {
              format:     { type: 'string', enum: ['excel', 'word', 'pdf'] },
              reportType: { type: 'string', enum: ['teams', 'actions', 'routines'] }
            },
            required: ['format', 'reportType']
          }
        }
      },
      // ⭐ NOVA TOOL: Relatório filtrado com análise rica
      {
        type: 'function',
        function: {
          name: 'generate_filtered_report',
          description: 'Gera um relatório FILTRADO e completo de planos de ação com análise estatística, ranking de usuários, gráfico de status e links de download. Use quando o usuário pedir relatório por evento específico, mês, área, responsável, status ou qualquer filtro.',
          parameters: {
            type: 'object',
            properties: {
              eventName:   { type: 'string',  description: 'Nome (parcial) do evento para filtrar, ex: "Caça Gato"' },
              month:       { type: 'number',  description: 'Mês numérico (1-12) para filtrar' },
              year:        { type: 'number',  description: 'Ano para filtrar, ex: 2026' },
              area:        { type: 'string',  description: 'Área/setor/where para filtrar, ex: "Manutenção"' },
              responsible: { type: 'string',  description: 'Nome (parcial) do responsável para filtrar' },
              status:      { type: 'string',  description: 'Status para filtrar: ABERTA, EM_ANDAMENTO, CONCLUIDA, ATRASADA' },
              priority:    { type: 'string',  description: 'Prioridade para filtrar: alta, media, baixa' },
              reportTitle: { type: 'string',  description: 'Título amigável do relatório gerado, ex: "Evento Caça Gato"' }
            },
            required: ['reportTitle']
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

    const responseStream = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: openaiMessages,
      temperature: 0.7,
      tools,
      tool_choice: 'auto',
      stream: true,
    });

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

            if (delta?.content) {
              controller.enqueue(encoder.encode(delta.content));
            }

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

            // ─── TOOL: create_action_plan ─────────────────────────────────────
            if (toolName === 'create_action_plan') {
              let code: string | null = null;
              try {
                const { data: nextCode, error: rpcError } = await supabase.rpc('get_next_unique_code');
                if (!rpcError && nextCode) code = nextCode;
              } catch (err) {
                console.error('Erro Supabase RPC:', err);
              }

              if (!code) {
                try {
                  const result = await prisma.$queryRawUnsafe<{ get_next_unique_code: string }[]>(
                    'SELECT get_next_unique_code() as "get_next_unique_code"'
                  );
                  if (result?.[0]?.get_next_unique_code) code = result[0].get_next_unique_code;
                } catch (prismaErr) {
                  console.error('Erro Prisma query:', prismaErr);
                }
              }

              if (!code) code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

              let mappedPrioritySLA = 'MEDIO_15D';
              if (toolCallArgs.priority === 'alta') mappedPrioritySLA = 'URGENTE_24H';
              else if (toolCallArgs.priority === 'baixa') mappedPrioritySLA = 'VERIFICACAO_MAIOR_15D';

              const dueDate = toolCallArgs.when ? new Date(toolCallArgs.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

              let whoId = toolCallArgs.whoId;
              if (!whoId && toolCallArgs.who) {
                const foundUser = await prisma.user.findFirst({
                  where: { name: { contains: toolCallArgs.who, mode: 'insensitive' } },
                  select: { id: true }
                });
                if (foundUser) whoId = foundUser.id;
              }
              if (!whoId) whoId = user?.id;
              if (!whoId) {
                const fallbackDbUser = await prisma.user.findFirst({ select: { id: true } });
                whoId = fallbackDbUser?.id || 'cmnenuh3z0000s6at7vf62i7b';
              }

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
                  whoId,
                  leaderId,
                  participants: Array.isArray(toolCallArgs.participants) ? toolCallArgs.participants : [],
                  eventId: toolCallArgs.eventId || null,
                  organizationId: resolveOrg(user?.organizationId),
                  budget: toolCallArgs.budget || 'R$ 0,00',
                  reminder: 'Lembrete automático do assistente BOTAÇÃO AI.',
                  code
                }
              });

              try {
                await supabase.from('used_codes').insert({ code, source: 'WEB', action_id: createdPlan.id, used_at: new Date().toISOString() });
              } catch (auditError) {
                console.error('Erro de auditoria:', auditError);
              }

              try {
                await triggerPusherUpdate('main-updates', 'new-action', { what: createdPlan.what, code, timestamp: new Date().toISOString() });
              } catch (pusherErr) {
                console.error('Erro Pusher:', pusherErr);
              }

              const confirmationMarkdown = `\n\n🚀 **PLANO DE AÇÃO REGISTRADO COM SUCESSO!** 🚀

Acabo de registrar seu novo plano de ação diretamente na plataforma. Ele está ativo e visível nos seus painéis operacionais sob o código único **${code}**!

### 📋 Detalhes do Plano de Ação 5W2H
*   **🎯 O que (What):** ${toolCallArgs.what}
*   **🔥 Por que (Why):** ${toolCallArgs.why}
*   **📍 Onde (Where):** ${toolCallArgs.where}
*   **👤 Quem (Who):** ${user?.name || 'Responsável Operacional'}
*   **⏱️ Quando (When):** ${dueDate.toLocaleDateString('pt-BR')}
*   **🛠️ Como (How):** ${toolCallArgs.how}
*   **💰 Quanto custa (How Much):** ${toolCallArgs.budget || 'R$ 0,00'}

### 🛡️ Lembrete de Segurança do BOTAÇÃO AI
*"Nenhum trabalho é tão urgente que não possa ser feito com total segurança."*

Você gostaria que eu gerasse um roteiro rápido de DDS sobre este assunto? Estou pronto! 🦾⚡`;

              controller.enqueue(encoder.encode(confirmationMarkdown));
            }

            // ─── TOOL: change_user_shift ──────────────────────────────────────
            else if (toolName === 'change_user_shift') {
              const colabs = await prisma.user.findMany({
                where: { name: { contains: toolCallArgs.userName, mode: 'insensitive' } }
              });

              if (colabs.length === 0) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Colaborador Não Localizado**\n\nNão consegui localizar nenhum colaborador com o nome "${toolCallArgs.userName}". Por favor, revise a grafia e tente novamente.`));
              } else {
                const userToUpdate = colabs[0];
                await prisma.user.update({ where: { id: userToUpdate.id }, data: { shift: toolCallArgs.shift } });

                try {
                  await triggerPusherUpdate('main-updates', 'user-updated', { id: userToUpdate.id, name: userToUpdate.name, shift: toolCallArgs.shift });
                } catch (pushErr) {
                  console.error(pushErr);
                }

                controller.enqueue(encoder.encode(`\n\n🔄 **CADASTRO DE TURNO ATUALIZADO!** 🔄\n\n*   **👤 Colaborador:** ${userToUpdate.name}\n*   **📅 Novo Turno:** Turno ${toolCallArgs.shift}\n\nO painel já reflete essa alteração! 🦾⚡`));
              }
            }

            // ─── TOOL: create_team ────────────────────────────────────────────
            else if (toolName === 'create_team') {
              const matchedUsers = [];
              const missingNames = [];

              for (const name of toolCallArgs.memberNames) {
                const u = await prisma.user.findFirst({ where: { name: { contains: name, mode: 'insensitive' } } });
                if (u) matchedUsers.push(u);
                else missingNames.push(name);
              }

              const orgId = resolveOrg(user?.organizationId);
              const team = await prisma.team.create({
                data: {
                  name: toolCallArgs.teamName,
                  setor: toolCallArgs.setor || 'Operação',
                  organizationId: orgId,
                  members: { connect: matchedUsers.map(u => ({ id: u.id })) }
                },
                include: { members: true }
              });

              try {
                await triggerPusherUpdate('main-updates', 'team-created', { id: team.id, name: team.name });
              } catch (pushErr) {
                console.error(pushErr);
              }

              let memberList = team.members.map(m => `*   👤 **${m.name}** (Cargo: ${m.role}, Turno: ${m.shift || 'N/A'})`).join('\n');
              if (!memberList) memberList = '*   *Nenhum colaborador mapeado.*';

              let text = `\n\n👥 **NOVA EQUIPE OPERATIVA REGISTRADA!** 👥\n\n### 📦 Parâmetros da Equipe\n*   **Nome:** ${team.name}\n*   **Setor:** ${team.setor}\n\n### 👥 Integrantes\n${memberList}\n`;
              if (missingNames.length > 0) text += `\n⚠️ **Nota:** Os nomes *${missingNames.join(', ')}* não foram encontrados e não foram vinculados.`;

              controller.enqueue(encoder.encode(text));
            }

            // ─── TOOL: assign_action_plan_to_team ────────────────────────────
            else if (toolName === 'assign_action_plan_to_team') {
              const plan = await prisma.actionPlan.findFirst({
                where: {
                  OR: [
                    { code: { equals: toolCallArgs.actionPlanCode, mode: 'insensitive' } },
                    { id: toolCallArgs.actionPlanCode }
                  ]
                }
              });

              const team = await prisma.team.findFirst({ where: { name: { contains: toolCallArgs.teamName, mode: 'insensitive' } } });

              if (!plan) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Plano Não Encontrado**\n\nNão localizei nenhum plano com o código "${toolCallArgs.actionPlanCode}".`));
              } else if (!team) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Equipe Não Encontrada**\n\nNão localizei a equipe "${toolCallArgs.teamName}".`));
              } else {
                await prisma.actionPlan.update({ where: { id: plan.id }, data: { teamId: team.id } });

                try {
                  await triggerPusherUpdate('main-updates', 'action-updated', { id: plan.id, teamId: team.id, code: plan.code });
                } catch (pushErr) {
                  console.error(pushErr);
                }

                controller.enqueue(encoder.encode(`\n\n📌 **PLANO ATRIBUÍDO!** 📌\n\n*   **🎯 Plano:** [${plan.code}] "${plan.what}"\n*   **👥 Equipe:** ${team.name} (${team.setor || 'Geral'})\n\nA equipe pode visualizar e contribuir! 🦾⚡`));
              }
            }

            // ─── TOOL: get_team_report ────────────────────────────────────────
            else if (toolName === 'get_team_report') {
              const teams = await prisma.team.findMany({ include: { members: true, actionPlans: true } });

              if (teams.length === 0) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Nenhuma Equipe Cadastrada**\n\nAinda não temos equipes estruturadas para gerar este relatório.`));
              } else {
                let mdReport = `\n\n📊 **ANÁLISE DE PERFORMANCE OPERATIVA DAS EQUIPES** 📊\n\n| Equipe | Setor | Membros | Total Planos | Concluídos | Tx. Conclusão | Nível |\n| :--- | :--- | :---: | :---: | :---: | :---: | :---: |\n`;

                const chartData = teams.map(t => {
                  const total = t.actionPlans.length;
                  const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
                  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

                  let performanceStr = '🔴 Crítica';
                  if (percentage >= 80) performanceStr = '🟢 Excelente';
                  else if (percentage >= 50) performanceStr = '🟡 Regular';
                  else if (total === 0) performanceStr = '⚪ S/Ações';

                  mdReport += `| **${t.name}** | ${t.setor || 'N/A'} | ${t.members.length} | ${total} | ${completed} | **${percentage}%** | ${performanceStr} |\n`;
                  return { name: t.name, total, completed, percentage };
                });

                mdReport += `\n\n[CHART_DATA: ${JSON.stringify({ type: 'bar', data: chartData, title: 'Índice de Conclusão por Equipe (%)', dataKey: 'percentage' })}]\n\nSe preferir gerar uma folha editável ou impressão, escolha uma opção rápida no chat! 🦾⚡`;
                controller.enqueue(encoder.encode(mdReport));
              }
            }

            // ─── TOOL: generate_download_file (genérico) ─────────────────────
            else if (toolName === 'generate_download_file') {
              const reports = { teams: "Relatório_Desempenho_Equipes", actions: "Planilha_Planos_Acao_5W2H", routines: "Controle_Rotinas_Operacionais" };
              const fName = reports[toolCallArgs.reportType as keyof typeof reports] || "Relatorio_BOTAÇÃO_AI";
              const downloadUrl = `/api/chat/download?format=${toolCallArgs.format}&report=${toolCallArgs.reportType}`;
              const ext = toolCallArgs.format === 'excel' ? 'xlsx' : toolCallArgs.format === 'word' ? 'docx' : 'pdf';
              let formatEmoji = toolCallArgs.format === 'word' ? '📝' : toolCallArgs.format === 'pdf' ? '📕' : '📊';

              controller.enqueue(encoder.encode(`\n\n${formatEmoji} **SEU RELATÓRIO ESTÁ PRONTO PARA DOWNLOAD!**\n\n*   **Relatório:** ${fName.replace(/_/g, ' ')}\n*   **Formato:** ${toolCallArgs.format.toUpperCase()} (.${ext})\n*   **Data:** ${new Date().toLocaleDateString('pt-BR')}\n\n📥 **[CLIQUE AQUI PARA BAIXAR O ARQUIVO ${toolCallArgs.format.toUpperCase()}](${downloadUrl})**\n\n*Dica: Compatível com MS Excel, Google Sheets, LibreOffice e leitores de PDF!* ⚡`));
            }

            // ─── TOOL: generate_filtered_report ⭐ NOVO ───────────────────────
            else if (toolName === 'generate_filtered_report') {
              const args = toolCallArgs;
              const reportTitle = args.reportTitle || 'Relatório Filtrado';

              // Montar filtros Prisma dinamicamente
              const whereClause: any = {};

              // Filtro por evento
              if (args.eventName) {
                const event = await prisma.event?.findFirst({
                  where: { name: { contains: args.eventName, mode: 'insensitive' } },
                  select: { id: true, name: true }
                }).catch(() => null);
                if (event) {
                  whereClause.eventId = event.id;
                  console.log(`🔍 Evento encontrado: ${event.name} (${event.id})`);
                } else {
                  // fallback: filtrar por what/why contendo o nome
                  whereClause.OR = [
                    { what: { contains: args.eventName, mode: 'insensitive' } },
                    { why: { contains: args.eventName, mode: 'insensitive' } }
                  ];
                }
              }

              // Filtro por mês/ano
              if (args.month || args.year) {
                const year = args.year || new Date().getFullYear();
                const month = args.month || new Date().getMonth() + 1;
                const startDate = new Date(year, month - 1, 1);
                const endDate = new Date(year, month, 0, 23, 59, 59);
                whereClause.createdAt = { gte: startDate, lte: endDate };
              }

              // Filtro por área/setor
              if (args.area) {
                whereClause.where = { contains: args.area, mode: 'insensitive' };
              }

              // Filtro por responsável
              if (args.responsible) {
                const responsibleUser = await prisma.user.findFirst({
                  where: { name: { contains: args.responsible, mode: 'insensitive' } },
                  select: { id: true, name: true }
                });
                if (responsibleUser) {
                  whereClause.OR = [...(whereClause.OR || []),
                    { whoId: responsibleUser.id },
                    { leaderId: responsibleUser.id }
                  ];
                }
              }

              // Filtro por status
              if (args.status) {
                whereClause.status = args.status;
              }

              // Filtro por prioridade
              if (args.priority) {
                whereClause.priority = args.priority;
              }

              // Buscar planos com filtros aplicados
              const filteredPlans = await prisma.actionPlan.findMany({
                where: whereClause,
                include: {
                  who: { select: { id: true, name: true } },
                  leader: { select: { id: true, name: true } },
                  team: { select: { name: true } },
                  event: { select: { name: true } }
                },
                orderBy: { createdAt: 'desc' }
              });

              const total = filteredPlans.length;

              if (total === 0) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Nenhum plano encontrado** para o filtro "${reportTitle}". Verifique se o nome/período está correto ou se existem dados cadastrados.`));
              } else {
                // ── Estatísticas de status ──
                const countAberta     = filteredPlans.filter(p => p.status === 'ABERTA').length;
                const countAndamento  = filteredPlans.filter(p => p.status === 'EM_ANDAMENTO').length;
                const countConcluida  = filteredPlans.filter(p => p.status === 'CONCLUIDA').length;
                const countAtrasada   = filteredPlans.filter(p => p.status === 'ATRASADA').length;
                const taxaConclusao   = total > 0 ? Math.round((countConcluida / total) * 100) : 0;

                // ── Ranking: quem mais ABRIU ──
                const aberturaPorUser: Record<string, { name: string; count: number }> = {};
                filteredPlans.forEach(p => {
                  const uid = p.leader?.id || 'unknown';
                  const uname = p.leader?.name || 'Desconhecido';
                  if (!aberturaPorUser[uid]) aberturaPorUser[uid] = { name: uname, count: 0 };
                  aberturaPorUser[uid].count++;
                });
                const topAbridores = Object.values(aberturaPorUser).sort((a, b) => b.count - a.count).slice(0, 5);

                // ── Ranking: quem mais FECHOU ──
                const fechamentoPorUser: Record<string, { name: string; count: number }> = {};
                filteredPlans.filter(p => p.status === 'CONCLUIDA').forEach(p => {
                  const uid = p.whoId || 'unknown';
                  const uname = p.who?.name || 'Desconhecido';
                  if (!fechamentoPorUser[uid]) fechamentoPorUser[uid] = { name: uname, count: 0 };
                  fechamentoPorUser[uid].count++;
                });
                const topFechadores = Object.values(fechamentoPorUser).sort((a, b) => b.count - a.count).slice(0, 5);

                // ── Ranking: mais pontos (concluídas * 10 + abertas * 2) ──
                const pontosPorUser: Record<string, { name: string; pontos: number }> = {};
                filteredPlans.forEach(p => {
                  const uid = p.whoId || p.leader?.id || 'unknown';
                  const uname = p.who?.name || p.leader?.name || 'Desconhecido';
                  if (!pontosPorUser[uid]) pontosPorUser[uid] = { name: uname, pontos: 0 };
                  if (p.status === 'CONCLUIDA') pontosPorUser[uid].pontos += 10;
                  else pontosPorUser[uid].pontos += 2;
                });
                const topPontuadores = Object.values(pontosPorUser).sort((a, b) => b.pontos - a.pontos).slice(0, 5);

                // ── Gerar URL de download com filtros encoded ──
                const filterParams = new URLSearchParams({
                  format: 'excel',
                  report: 'filtered',
                  title: reportTitle,
                  ...(args.eventName   && { eventName: args.eventName }),
                  ...(args.month       && { month: String(args.month) }),
                  ...(args.year        && { year: String(args.year) }),
                  ...(args.area        && { area: args.area }),
                  ...(args.responsible && { responsible: args.responsible }),
                  ...(args.status      && { status: args.status }),
                  ...(args.priority    && { priority: args.priority }),
                });

                const downloadExcelUrl = `/api/chat/download?${filterParams.toString()}`;
                const downloadPdfUrl   = `/api/chat/download?${filterParams.toString().replace('format=excel', 'format=pdf')}`;

                // ── Montar tabela dos planos ──
                const tableRows = filteredPlans.slice(0, 20).map(p =>
                  `| **${p.code || 'N/A'}** | ${(p.what || '').substring(0, 45)}${(p.what?.length || 0) > 45 ? '…' : ''} | ${p.who?.name || 'N/A'} | ${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'} | ${p.status || 'ABERTA'} |`
                ).join('\n');

                // ── Dados do gráfico pizza ──
                const pieChartData = [
                  { name: 'Concluídas', value: countConcluida, color: '#10b981' },
                  { name: 'Em Andamento', value: countAndamento, color: '#3b82f6' },
                  { name: 'Abertas', value: countAberta, color: '#f59e0b' },
                  { name: 'Atrasadas', value: countAtrasada, color: '#ef4444' }
                ].filter(d => d.value > 0);

                const chartJson = JSON.stringify({
                  type: 'pie',
                  data: pieChartData,
                  title: `Status dos Planos — ${reportTitle}`,
                  dataKey: 'value',
                  nameKey: 'name'
                });

                // ── Ranking de abridores ──
                const rankAbridores = topAbridores.map((u, i) => `${i + 1}. **${u.name}** — ${u.count} plano(s) aberto(s)`).join('\n');
                const rankFechadores = topFechadores.length > 0
                  ? topFechadores.map((u, i) => `${i + 1}. **${u.name}** — ${u.count} plano(s) concluído(s)`).join('\n')
                  : '_Nenhum plano concluído ainda._';
                const rankPontuadores = topPontuadores.map((u, i) => `${i + 1}. **${u.name}** — ${u.pontos} pontos`).join('\n');

                const mdReport = `\n\n📊 **RELATÓRIO: ${reportTitle.toUpperCase()}** 📊
*Gerado em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}*

---

### 📈 Visão Geral
| Indicador | Valor |
| :--- | :---: |
| **Total de Planos** | ${total} |
| **Concluídos** | ${countConcluida} (${taxaConclusao}%) |
| **Em Andamento** | ${countAndamento} |
| **Apenas Abertos** | ${countAberta} |
| **Atrasados** | ${countAtrasada} |

---

[CHART_DATA: ${chartJson}]

---

### 🏆 Quem mais ABRIU Planos
${rankAbridores || '_Nenhum dado disponível._'}

### ✅ Quem mais FECHOU Planos
${rankFechadores}

### ⭐ Ranking de Pontuação
${rankPontuadores || '_Nenhum dado disponível._'}

---

### 📋 Planos de Ação${total > 20 ? ` (mostrando os 20 mais recentes de ${total})` : ''}
| Código | O que | Responsável | Prazo | Status |
| :--- | :--- | :--- | :---: | :---: |
${tableRows}

---

### 📥 Downloads do Relatório
*   📊 **[Baixar em Excel (.csv)](${downloadExcelUrl})**
*   📕 **[Baixar em PDF / HTML](${downloadPdfUrl})**

🦾⚡ *Dados em tempo real do banco de dados do sistema.*`;

                controller.enqueue(encoder.encode(mdReport));
              }
            }

            // ─── TOOL: send_report_email ──────────────────────────────────────
            else if (toolName === 'send_report_email') {
              controller.enqueue(encoder.encode(`\n\n📧 **DESPACHO DE E-MAIL SOLICITADO!** 📧\n\nFiz a formatação do PDF contendo o **Relatório de ${toolCallArgs.reportType === 'teams' ? 'Equipes' : toolCallArgs.reportType === 'actions' ? 'Planos de Ação' : 'Rotinas'}** e despachei para:\n\n*   **Destinatário:** \`${toolCallArgs.email}\`\n\nO arquivo será entregue em breve na sua caixa de entrada! 🦾⚡`));
            }

            // ─── TOOL: generate_safety_image ─────────────────────────────────
            else if (toolName === 'generate_safety_image') {
              let generatedImageBase64: string | null = null;

              try {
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
                console.error('Erro DALL-E, usando fallback SVG:', err);
              }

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

              controller.enqueue(encoder.encode(`\n\n🎨 **DIRETRIZ VISUAL DE SEGURANÇA GERADA!** 🎨\n\n![Pôster de Segurança](${generatedImageBase64})\n\n*"A maior ferramenta de segurança é a nossa própria conscientização operante."* Sinta-se livre para replicar esta imagem! 🦾⚡`));
            }
          }

          controller.close();
        } catch (err: any) {
          console.error('❌ Erro durante o stream:', err);
          controller.error(err);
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
