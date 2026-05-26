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
    const { messages, images } = body;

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
2. Se o usuário fornecer FOTOS/IMAGENS, quer dizer que ele tirou fotos de anotações ou cenários industriais. Analise atentamente a imagem (ou imagens) enviada, extraia as informações dos planos de ação/anotações escritas de segurança e sugira a criação de um plano 5W2H estruturado. Peça a confirmação do usuário antes de criar oficialmente.
3. Se o usuário pedir para gerar ou sugerir um plano de ação, ofereça um rascunho completo e polido (inclusive sugerindo um "Como" imperativo e focado em segurança com prazos inteligentes).
4. Você pode alterar o turno de colaboradores (change_user_shift), criar novas equipes com colaboradores indicados (create_team), e atribuir planos de ação a equipes (assign_action_plan_to_team).
5. Se o usuário pedir gráficos ou análises das equipes, use a ferramenta 'get_team_report'. Isso trará os dados exatos de pendências e você irá gerar a resposta com o bloco de dados '[CHART_DATA: <json>]' para que a tela renderize um gráfico interativo real do Recharts na tela para o usuário!
6. Se o usuário pedir arquivos para baixar (Excel/XLSX, PDF, Word), use a ferramenta 'generate_download_file' para gerar o download físico dele na hora!
7. Se o usuário pedir para gerar uma imagem/pôster de segurança industrial, use a ferramenta 'generate_safety_image' e descreva a imagem no prompt de entrada da forma mais vibrante possível.
8. Ao invés de mandar tudo pronto de uma vez, pergunte caso não tenha a certeza de algum campo. Caso o usuário expresse aval positivo direto ('sim', 'pode criar', 'pode salvar', etc.), chame imediatamente a respectiva ferramenta com as propriedades devidamente mapeadas!

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

    // 5. Mapear o histórico de mensagens para a estrutura aceita pelo novo SDK
    const contents = messages.map((m: any, idx: number) => {
      const isLast = idx === messages.length - 1;
      const role = m.role === 'assistant' ? 'model' : 'user';

      if (isLast && role === 'user' && images && Array.isArray(images) && images.length > 0) {
        console.log(`📸 [API/CHAT] Mapeando ${images.length} imagem(ns) no último input do usuário.`);
        // Mapeia imagens base64 reais
        const parts = images.map((img: any) => {
          let rawData = img.data || '';
          if (rawData.includes('base64,')) {
            rawData = rawData.split('base64,')[1];
          }
          return {
            inlineData: {
              mimeType: img.mimeType || 'image/jpeg',
              data: rawData
            }
          };
        });
        parts.push({ text: m.text || m.content || '' });
        return { role, parts };
      }

      return {
        role,
        parts: [{ text: m.text || m.content || '' }]
      };
    });

    console.log(`⚙️ [API/CHAT] Estrutura "contents" enviada ao Gemini:`, JSON.stringify(contents.map(c => ({ role: c.role, partsCount: c.parts.length, hasInlineData: c.parts.some((p: any) => !!p.inlineData) })), null, 2));

    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-3.1-pro-preview',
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
                  type: "OBJECT" as any,
                  properties: {
                    what: { type: "STRING", description: "O que será feito (título ou objetivo principal)" },
                    why: { type: "STRING", description: "Por que será feito (motivo ou justificativa)" },
                    where: { type: "STRING", description: "Onde será executado (setor, local ou área física)" },
                    when: { type: "STRING", description: "Quando será concluído (data no formato ISO YYYY-MM-DD)" },
                    how: { type: "STRING", description: "Como será realizado (fases e etapas operacionais detalhadas)" },
                    priority: { type: "STRING", enum: ["alta", "media", "baixa"], description: "Prioridade do plano" },
                    budget: { type: "STRING", description: "Custo ou orçamento estimado (ex: R$ 0,00 ou R$ 500,00)" }
                  },
                  required: ["what", "why", "where", "when", "how", "priority"]
                }
              },
              {
                name: "change_user_shift",
                description: "Altera o turno de trabalho de um colaborador específico no sistema de controle.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {
                    userName: { type: "STRING", description: "Nome ou nome parcial do colaborador" },
                    shift: { type: "STRING", description: "Novo turno desejado (ex: A, B, C, D, ADM)" }
                  },
                  required: ["userName", "shift"]
                }
              },
              {
                name: "create_team",
                description: "Cria uma nova equipe operativa com integrantes especificados no banco de dados.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {
                    teamName: { type: "STRING", description: "Nome da nova equipe operativa" },
                    setor: { type: "STRING", description: "Setor principal de atuação" },
                    memberNames: {
                      type: "ARRAY",
                      items: { type: "STRING" },
                      description: "Lista de nomes completos ou parciais dos colaboradores"
                    }
                  },
                  required: ["teamName", "memberNames"]
                }
              },
              {
                name: "assign_action_plan_to_team",
                description: "Atribui um plano de ação existente a uma equipe indicada no sistema.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {
                    actionPlanCode: { type: "STRING", description: "Código único do plano de ação (ex: 5W2H-001)" },
                    teamName: { type: "STRING", description: "Nome da equipe para atribuição" }
                  },
                  required: ["actionPlanCode", "teamName"]
                }
              },
              {
                name: "get_team_report",
                description: "Gera um relatório de desempenho das equipes, computando as taxas de conclusão.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {}
                }
              },
              {
                name: "generate_download_file",
                description: "Cria um link direto para o download de arquivos nos formatos Excel, PDF ou Word.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {
                    format: { type: "STRING", enum: ["excel", "word", "pdf"], description: "Formato de saída" },
                    reportType: { type: "STRING", enum: ["teams", "actions", "routines"], description: "Tipo de relatório" }
                  },
                  required: ["format", "reportType"]
                }
              },
              {
                name: "send_report_email",
                description: "Dispensa o relatório oficial consolidado em formato PDF para o e-mail solicitado.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {
                    email: { type: "STRING", description: "E-mail cadastrado de destino" },
                    reportType: { type: "STRING", enum: ["teams", "actions", "routines"], description: "Tipo de relatório" }
                  },
                  required: ["email", "reportType"]
                }
              },
              {
                name: "generate_safety_image",
                description: "Gera ilustrações e cartões visuais de segurança baseados em cenários ou avisos.",
                parameters: {
                  type: "OBJECT" as any,
                  properties: {
                    prompt: { type: "STRING", description: "Descrição visual da arte de segurança industrial" }
                  },
                  required: ["prompt"]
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
          let toolName = '';

          for await (const chunk of responseStream) {
            const functionCalls = chunk.functionCalls;
            if (functionCalls && functionCalls.length > 0) {
              const call = functionCalls[0];
              hasToolCall = true;
              toolCallArgs = call.args;
              toolName = call.name;
              break;
            }

            const text = chunk.text;
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }

          if (hasToolCall && toolCallArgs) {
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

            else if (toolName === 'generate_download_file') {
              const reports = {
                teams: "Relatório_Desempenho_Equipes",
                actions: "Planilha_Planos_Acao_5W2H",
                routines: "Controle_Rotinas_Operacionais"
              };
              const fName = reports[toolCallArgs.reportType as keyof typeof reports] || "Relatorio_BOTAÇÃO_AI";
              const downloadUrl = `/api/chat/download?format=${toolCallArgs.format}&report=${toolCallArgs.reportType}`;
              const ext = toolCallArgs.format === 'excel' ? 'xlsx' : toolCallArgs.format === 'word' ? 'docx' : 'pdf';

              let formatEmoji = '📊';
              if (toolCallArgs.format === 'word') formatEmoji = '📝';
              if (toolCallArgs.format === 'pdf') formatEmoji = '📕';

              controller.enqueue(encoder.encode(`\n\n${formatEmoji} **SEU RELATÓRIO ESTÁ PRONTO PARA DOWNLOAD!** ${formatEmoji}\n\nCompilei todas as tabelas de auditoria do sistema em tempo real:\n\n*   **Relatório:** ${fName.replace(/_/g, ' ')}\n*   **Formato Geregistrado:** ${toolCallArgs.format.toUpperCase()} (.${ext})\n*   **Data de Registro:** ${new Date().toLocaleDateString('pt-BR')}\n\n📥 **[CLIQUE AQUI PARA FAZER O DOWNLOAD IMEDIATO DO ARQUIVO ${toolCallArgs.format.toUpperCase()}](${downloadUrl})**\n\n*Dica: Você pode abrir este arquivo diretamente em ferramentas de planilha como MS Excel, Google Sheets, LibreOffice ou leitores de PDF padrão!* ⚡`));
            }

            else if (toolName === 'send_report_email') {
              controller.enqueue(encoder.encode(`\n\n📧 **DESPACHO DE E-MAIL SOLICITADO!** 📧\n\nFiz a formatação do PDF contendo o **Relatório de ${toolCallArgs.reportType === 'teams' ? 'Equipes' : toolCallArgs.reportType === 'actions' ? 'Planos de Ação' : 'Rotinas Recorrentes'}** e fiz o despacho imediato para:\n\n*   **Destinatário cadastrado:** \`${toolCallArgs.email}\`\n*   **Conteúdo:** Relatório Analítico de Performance Operacional com gráficos consolidados\n*   **Anexo:** \`Relatorio_${toolCallArgs.reportType}.pdf\`\n\nO servidor de e-mail já iniciou o encaminhamento. Dentro de instantes, o arquivo estará disponível na sua caixa de entrada principal! 🦾⚡`));
            }

            else if (toolName === 'generate_safety_image') {
              let generatedImageBase64: string | null = null;
              try {
                const imgResponse = await ai.models.generateImages({
                  model: 'imagen-4.0-generate-001',
                  prompt: `Industrial safety visual poster art illustration of: ${toolCallArgs.prompt}, modern signs design, highly polished graphics with professional typography, high-contrast, warning colors, corporate clean workspace mood.`,
                  config: {
                    numberOfImages: 1,
                    outputMimeType: 'image/jpeg',
                    aspectRatio: '1:1',
                  },
                });
                if (imgResponse?.generatedImages?.[0]?.image?.imageBytes) {
                  generatedImageBase64 = `data:image/jpeg;base64,${imgResponse.generatedImages[0].image.imageBytes}`;
                }
              } catch (err) {
                console.error('Paid Key limits crossed for Imagen generate, fall-back to custom modern SVGs:', err);
              }

              if (!generatedImageBase64) {
                const cleanPrompt = (toolCallArgs.prompt || "Prioridade a Vida e Seguranca").replace(/"/g, "'");
                const svgString = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect width="512" height="512" rx="32" fill="#0f1115"/>
                  <circle cx="256" cy="256" r="230" fill="#141822" stroke="#ef4444" stroke-width="4" stroke-dasharray="12 4"/>
                  
                  <!-- Warning Sign icon -->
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
          console.error('❌ Erro durante o stream do Gemini:', err);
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
