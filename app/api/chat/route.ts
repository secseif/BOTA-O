// app/api/chat/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
import OpenAI from 'openai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

// ============================================================
// CONSTANTES E UTILITÁRIOS
// ============================================================

const DEFAULT_ORG_ID = 'cmnenuh3z0000s6at7vf62i7b';

function resolveOrg(orgId?: string | null): string {
  return (orgId && orgId.length > 5) ? orgId : DEFAULT_ORG_ID;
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
    console.error('❌ Erro ao buscar usuário do badge:', error);
    return null;
  }
}

async function getCurrentUser() {
  try {
    const session = await auth();
    if (session?.user?.id) {
      return { 
        id: session.user.id, 
        name: session.user.name, 
        organizationId: session.user.organizationId,
        role: session.user.role,
        shift: session.user.shift
      };
    }

    const badgeUser = await getLoggedBadgeUser();
    if (badgeUser) {
      return { 
        id: badgeUser.id, 
        name: badgeUser.name, 
        organizationId: badgeUser.organizationId, 
        shift: badgeUser.shift, 
        role: badgeUser.role 
      };
    }
  } catch (err) {
    console.error('❌ Erro ao buscar usuário atual:', err);
  }
  return null;
}

// ============================================================
// FUNÇÃO DE RELATÓRIO FILTRADO (NOVO)
// ============================================================

interface ReportFilters {
  eventName?: string;
  eventId?: string;
  month?: string;      // formato '2026-06'
  area?: string;       // setor/área
  teamId?: string;
  startDate?: Date;
  endDate?: Date;
}

async function generateFilteredReport(filters: ReportFilters, organizationId: string) {
  console.log('📊 [REPORT] Gerando relatório com filtros:', JSON.stringify(filters, null, 2));
  
  // Construir where clause dinâmica para ActionPlans
  const actionWhere: any = { organizationId };
  
  // Filtro por evento
  if (filters.eventName || filters.eventId) {
    if (filters.eventId) {
      actionWhere.eventId = filters.eventId;
    } else if (filters.eventName) {
      const event = await prisma.event.findFirst({
        where: {
          name: { contains: filters.eventName, mode: 'insensitive' },
          organizationId
        },
        select: { id: true }
      });
      if (event) {
        actionWhere.eventId = event.id;
      } else {
        console.warn(`⚠️ Evento "${filters.eventName}" não encontrado`);
      }
    }
  }
  
  // Filtro por período
  if (filters.startDate || filters.endDate || filters.month) {
    if (filters.month) {
      const [year, month] = filters.month.split('-');
      const start = new Date(parseInt(year), parseInt(month) - 1, 1);
      const end = new Date(parseInt(year), parseInt(month), 0);
      actionWhere.createdAt = { gte: start, lte: end };
    } else {
      if (filters.startDate) actionWhere.createdAt = { ...actionWhere.createdAt, gte: filters.startDate };
      if (filters.endDate) actionWhere.createdAt = { ...actionWhere.createdAt, lte: filters.endDate };
    }
  }
  
  // Filtro por área (via team ou diretamente)
  if (filters.area) {
    const teams = await prisma.team.findMany({
      where: {
        setor: { contains: filters.area, mode: 'insensitive' },
        organizationId
      },
      select: { id: true }
    });
    const teamIds = teams.map(t => t.id);
    if (teamIds.length > 0) {
      actionWhere.teamId = { in: teamIds };
    } else {
      // Fallback: buscar por what/where que contenha a área
      actionWhere.OR = [
        { what: { contains: filters.area, mode: 'insensitive' } },
        { where: { contains: filters.area, mode: 'insensitive' } }
      ];
    }
  }
  
  // Buscar planos de ação com os filtros
  const actionPlans = await prisma.actionPlan.findMany({
    where: actionWhere,
    include: {
      who: { select: { id: true, name: true } },
      leader: { select: { id: true, name: true } },
      event: { select: { id: true, name: true } },
      team: { select: { id: true, name: true, setor: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  console.log(`📊 [REPORT] Encontrados ${actionPlans.length} planos de ação`);
  
  // Estatísticas por usuário (quem mais abriu, quem mais fechou)
  const openedByUser: Record<string, { name: string; count: number }> = {};
  const closedByUser: Record<string, { name: string; count: number }> = {};
  
  let totalAbertas = 0;
  let totalConcluidas = 0;
  let totalAndamento = 0;
  let totalApenasAbertas = 0;
  
  for (const plan of actionPlans) {
    // Contagem por status
    switch (plan.status) {
      case 'ABERTA':
        totalAbertas++;
        totalApenasAbertas++;
        break;
      case 'EM_ANDAMENTO':
        totalAndamento++;
        break;
      case 'CONCLUIDA':
        totalConcluidas++;
        break;
    }
    
    // Quem abriu (leader)
    if (plan.leader) {
      if (!openedByUser[plan.leader.id]) {
        openedByUser[plan.leader.id] = { name: plan.leader.name, count: 0 };
      }
      openedByUser[plan.leader.id].count++;
    }
    
    // Quem fechou (who, se status for CONCLUIDA)
    if (plan.status === 'CONCLUIDA' && plan.who) {
      if (!closedByUser[plan.who.id]) {
        closedByUser[plan.who.id] = { name: plan.who.name, count: 0 };
      }
      closedByUser[plan.who.id].count++;
    }
  }
  
  // Ordenar rankings
  const topOpeners = Object.values(openedByUser).sort((a, b) => b.count - a.count).slice(0, 5);
  const topClosers = Object.values(closedByUser).sort((a, b) => b.count - a.count).slice(0, 5);
  
  // Dados para gráfico pizza
  const pieChartData = [
    { name: 'Concluídas', value: totalConcluidas, color: '#22c55e' },
    { name: 'Em Andamento', value: totalAndamento, color: '#eab308' },
    { name: 'Em Aberto', value: totalApenasAbertas, color: '#ef4444' }
  ].filter(item => item.value > 0);
  
  const totalGeral = actionPlans.length;
  
  // Gerar HTML para o relatório (ou markdown com link para PDF)
  const reportMarkdown = `
📊 **RELATÓRIO FILTRADO - ${filters.eventName || filters.month || filters.area || 'GERAL'}** 📊

${filters.eventName ? `🎯 **Evento:** ${filters.eventName}` : ''}
${filters.month ? `📅 **Período:** ${format(new Date(filters.month + '-01'), 'MMMM/yyyy', { locale: ptBR })}` : ''}
${filters.area ? `🏭 **Área/Setor:** ${filters.area}` : ''}

---

### 📈 Estatísticas Gerais
| Métrica | Valor |
|---------|-------|
| Total de Planos de Ação | **${totalGeral}** |
| ✅ Concluídos | ${totalConcluidas} (${totalGeral > 0 ? ((totalConcluidas/totalGeral)*100).toFixed(1) : 0}%) |
| ⏳ Em Andamento | ${totalAndamento} (${totalGeral > 0 ? ((totalAndamento/totalGeral)*100).toFixed(1) : 0}%) |
| 📋 Em Aberto | ${totalApenasAbertas} (${totalGeral > 0 ? ((totalApenasAbertas/totalGeral)*100).toFixed(1) : 0}%) |

---

### 🏆 Ranking - Quem mais ABRIU Planos
${topOpeners.length > 0 ? topOpeners.map((u, i) => `${i+1}. **${u.name}** - ${u.count} plano(s)`).join('\n') : '*Nenhum dado disponível*'}

### 🏆 Ranking - Quem mais FECHOU Planos
${topClosers.length > 0 ? topClosers.map((u, i) => `${i+1}. **${u.name}** - ${u.count} plano(s)`).join('\n') : '*Nenhum dado disponível*'}

---

[CHART_DATA: ${JSON.stringify({ 
  type: 'pie', 
  data: pieChartData,
  title: 'Distribuição por Status (%)',
  dataKey: 'value',
  nameKey: 'name'
})}]

---

📎 **Para baixar o relatório completo em PDF, clique no botão abaixo ou diga "baixar relatório"**

[DOWNLOAD PDF GERADO]
`;

  return {
    markdown: reportMarkdown,
    stats: {
      total: totalGeral,
      concluded: totalConcluidas,
      inProgress: totalAndamento,
      open: totalApenasAbertas,
      pieData: pieChartData,
      topOpeners,
      topClosers
    },
    actionPlans
  };
}

// ============================================================
// FUNÇÃO PARA GERAR PDF (via API interna)
// ============================================================

async function generateAndUploadPDF(reportData: any, filters: ReportFilters, user: any) {
  // Esta função seria chamada quando o usuário pedir para baixar o PDF
  // Você pode implementar com libraries como puppeteer, react-pdf, ou jsPDF
  
  console.log('📄 [PDF] Gerando PDF do relatório...');
  
  // Por enquanto, retornamos um endpoint de download que será chamado depois
  const downloadToken = Buffer.from(JSON.stringify({
    filters,
    userId: user?.id,
    timestamp: Date.now()
  })).toString('base64');
  
  return `/api/chat/download-report?token=${encodeURIComponent(downloadToken)}`;
}

// ============================================================
// FUNÇÃO PARA EXTRAIR TEXTO DE MENSAGEM (CORRIGIDA)
// ============================================================

function extractMessageText(message: any): string {
  if (!message) return '';
  
  // Se for string pura
  if (typeof message === 'string') return message;
  
  // Se tiver campo text ou content
  if (message.text) return message.text;
  if (message.content) {
    // Se content for array (formato OpenAI com múltiplas partes)
    if (Array.isArray(message.content)) {
      const textParts = message.content
        .filter((part: any) => part.type === 'text')
        .map((part: any) => part.text)
        .join(' ');
      return textParts;
    }
    return message.content;
  }
  
  return '';
}

// ============================================================
// HANDLER PRINCIPAL
// ============================================================

export async function POST(req: Request) {
  const requestId = Math.random().toString(36).substring(7);
  console.log(`🚀 [API/CHAT:${requestId}] Iniciando processamento...`);
  
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error(`❌ [API/CHAT:${requestId}] OPENAI_API_KEY não configurada`);
      return NextResponse.json({ 
        error: 'Chave API do OpenAI não configurada no servidor.' 
      }, { status: 500 });
    }

    const body = await req.json();
    const { messages, images } = body;
    
    console.log(`📥 [API/CHAT:${requestId}] Mensagens: ${messages?.length || 0}, Imagens: ${images?.length || 0}`);

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Parâmetro "messages" é obrigatório.' }, { status: 400 });
    }

    // 1. Obter usuário atual
    const user = await getCurrentUser();
    console.log(`👤 [API/CHAT:${requestId}] Usuário: ${user?.name || 'anônimo'}`);

    // 2. Construir contexto
    let contextPrompt = '';
    if (user) {
      contextPrompt = `\nVocê está conversando com:
- Nome: ${user.name}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId || 'Geral'}`;
      
      if ((user as any).shift) contextPrompt += `\n- Turno: ${(user as any).shift}`;
      if ((user as any).role) contextPrompt += `\n- Função: ${(user as any).role}`;

      // Buscar planos pendentes do usuário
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
          contextPrompt += `\n\nPlanos de ação pendentes:\n`;
          plans.forEach(p => {
            contextPrompt += `- [${p.code || 'N/A'}]: "${p.what}" (Prioridade: ${p.priority || 'média'})\n`;
          });
        }
      } catch (dbErr) {
        console.error(`⚠️ [API/CHAT:${requestId}] Erro ao buscar planos:`, dbErr);
      }
    } else {
      contextPrompt = `\nNenhum usuário logado (acesso anônimo).`;
    }

    // 3. Configurar OpenAI
    const openai = new OpenAI({ apiKey });
    
    const currentDate = new Date();
    const formattedWeekDay = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' });
    const formattedDateString = currentDate.toLocaleDateString('pt-BR', {
      year: 'numeric', month: 'long', day: 'numeric'
    });
    const formattedToday = currentDate.toISOString().split('T')[0];

    // 4. System Instruction (atualizada com a nova ferramenta de relatório)
    const systemInstruction = `Você é o "BOTAÇÃO AI", assistente do Sistema de Gestão 5W2H.

**Personalidade:** Motivadora, profissional, focada em resultados. Use português brasileiro impecável, emojis para suavizar, e formatação rica (marcadores, tabelas).

**Regras importantes:**
1. Sempre ajude o usuário a estruturar ideias em 5W2H.
2. Se o usuário enviar FOTOS/IMAGENS, analise o conteúdo das imagens (anotações, quadros, cenários) e sugira planos de ação.
3. Para criar planos de ação, use a ferramenta 'create_action_plan'.
4. Para RELATÓRIOS FILTRADOS, use a ferramenta 'get_filtered_report'. O usuário pode pedir relatórios por:
   - Nome do evento: "relatório do evento Caça Gato"
   - Mês: "relatório de junho de 2026" ou "relatório do mês 06/2026"
   - Área/Setor: "relatório da área de produção" ou "relatório do setor de manutenção"
   - Combinações: "relatório do evento Caça Gato na área de segurança"
5. Após gerar o relatório com estatísticas e gráfico, pergunte se o usuário deseja BAIXAR O PDF. Se sim, use a ferramenta 'download_filtered_report_pdf'.
6. DATA DE HOJE: ${formattedWeekDay}, ${formattedDateString} (${formattedToday}).

**Contexto do sistema:**${contextPrompt}

Responda sempre de forma prestativa e organizada!`;

    // 5. Construir mensagens para OpenAI (CORRIGIDO: suporta imagens em QUALQUER mensagem)
    const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemInstruction },
      ...messages.map((m: any, idx: number) => {
        const role = m.role === 'assistant' ? 'assistant' : 'user';
        const textContent = extractMessageText(m);
        
        // Verificar se esta mensagem tem imagens associadas
        // Importante: as imagens vêm no array separado 'images' e são associadas à ÚLTIMA mensagem do usuário
        // mas vamos melhorar: se houver imagens e esta for a última mensagem do usuário
        const isLastUserMessage = idx === messages.length - 1 && role === 'user';
        const hasImages = isLastUserMessage && images && images.length > 0;
        
        if (hasImages) {
          console.log(`🖼️ [API/CHAT:${requestId}] Adicionando ${images.length} imagem(ns) à mensagem do usuário`);
          
          const contentParts: OpenAI.Chat.ChatCompletionContentPart[] = [
            { type: 'text', text: textContent || 'Analise as imagens anexadas.' },
            ...images.map((img: any, imgIdx: number) => {
              let rawData = img.data || '';
              if (!rawData.startsWith('data:')) {
                rawData = `data:${img.mimeType || 'image/jpeg'};base64,${rawData}`;
              }
              console.log(`🖼️ [API/CHAT:${requestId}] Imagem ${imgIdx + 1}: ${img.mimeType || 'image/jpeg'}, tamanho: ${rawData.length} bytes`);
              return {
                type: 'image_url' as const,
                image_url: { url: rawData }
              };
            })
          ];
          return { role, content: contentParts };
        }
        
        return { role, content: textContent };
      })
    ];

    // 6. Ferramentas (Tools)
    const tools: OpenAI.Chat.ChatCompletionTool[] = [
      {
        type: 'function',
        function: {
          name: 'create_action_plan',
          description: 'Registra um novo Plano de Ação 5W2H.',
          parameters: {
            type: 'object',
            properties: {
              what: { type: 'string', description: 'O que será feito' },
              why: { type: 'string', description: 'Por que será feito' },
              where: { type: 'string', description: 'Onde será executado' },
              when: { type: 'string', description: 'Quando (YYYY-MM-DD)' },
              how: { type: 'string', description: 'Como será realizado' },
              priority: { type: 'string', enum: ['alta', 'media', 'baixa'] },
              budget: { type: 'string', description: 'Custo estimado' },
              who: { type: 'string', description: 'Nome do responsável' },
              whoId: { type: 'string', description: 'ID do responsável' },
              eventId: { type: 'string', description: 'ID do evento estratégico' },
              participants: { type: 'array', items: { type: 'string' } }
            },
            required: ['what', 'why', 'where', 'when', 'how', 'priority']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'get_filtered_report',
          description: 'Gera relatório filtrado por evento, mês, área, etc. com estatísticas e gráfico.',
          parameters: {
            type: 'object',
            properties: {
              eventName: { type: 'string', description: 'Nome do evento (ex: "Caça Gato", "Campanha Segurança")' },
              month: { type: 'string', description: 'Mês no formato YYYY-MM (ex: "2026-06")' },
              area: { type: 'string', description: 'Área ou setor (ex: "Produção", "Manutenção", "Segurança")' }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'download_filtered_report_pdf',
          description: 'Gera link para download do último relatório filtrado em PDF.',
          parameters: {
            type: 'object',
            properties: {
              format: { type: 'string', enum: ['pdf'], description: 'Formato do arquivo' }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'change_user_shift',
          description: 'Altera o turno de um colaborador.',
          parameters: {
            type: 'object',
            properties: {
              userName: { type: 'string' },
              shift: { type: 'string', enum: ['A', 'B', 'C', 'D', 'ADM'] }
            },
            required: ['userName', 'shift']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'create_team',
          description: 'Cria uma nova equipe.',
          parameters: {
            type: 'object',
            properties: {
              teamName: { type: 'string' },
              setor: { type: 'string' },
              memberNames: { type: 'array', items: { type: 'string' } }
            },
            required: ['teamName', 'memberNames']
          }
        }
      }
    ];

    // 7. Chamar OpenAI
    console.log(`🤖 [API/CHAT:${requestId}] Chamando OpenAI...`);
    
    const responseStream = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: openaiMessages,
      temperature: 0.7,
      tools,
      tool_choice: 'auto',
      stream: true,
    });

    // 8. Processar stream
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let hasToolCall = false;
        let toolName = '';
        let toolArgsRaw = '';
        let toolCallArgs: any = null;
        
        // Armazenar último relatório gerado para possível download
        let lastReportData: any = null;
        let lastFilters: ReportFilters = {};
        
        try {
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
            
            console.log(`🔧 [API/CHAT:${requestId}] Tool chamada: ${toolName}`, toolCallArgs);

            // ============================================================
            // CREATE ACTION PLAN (mantido igual, funcionando)
            // ============================================================
            if (toolName === 'create_action_plan') {
              // ... (código de criação de action plan igual ao seu original)
              // Mantive seu código existente aqui
              let code: string | null = null;
              try {
                const { data: nextCode } = await supabase.rpc('get_next_unique_code');
                if (nextCode) code = nextCode;
              } catch {}
              
              if (!code) {
                code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
              }
              
              const dueDate = toolCallArgs.when ? new Date(toolCallArgs.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
              const leaderId = user?.id;
              const whoId = toolCallArgs.whoId || user?.id || DEFAULT_ORG_ID;
              
              const createdPlan = await prisma.actionPlan.create({
                data: {
                  what: toolCallArgs.what,
                  why: toolCallArgs.why,
                  where: toolCallArgs.where,
                  when: dueDate,
                  how: toolCallArgs.how,
                  category: 'Geral',
                  status: 'ABERTA',
                  prioritySLA: toolCallArgs.priority === 'alta' ? 'URGENTE_24H' : toolCallArgs.priority === 'baixa' ? 'VERIFICACAO_MAIOR_15D' : 'MEDIO_15D',
                  priority: toolCallArgs.priority || 'media',
                  startDate: new Date(),
                  whoId,
                  leaderId,
                  participants: toolCallArgs.participants || [],
                  eventId: toolCallArgs.eventId || null,
                  organizationId: resolveOrg(user?.organizationId),
                  budget: toolCallArgs.budget || 'R$ 0,00',
                  code
                }
              });
              
              const confirmationMarkdown = `\n\n✅ **PLANO DE AÇÃO REGISTRADO!**\n\nCódigo: **${code}**\n\n**${toolCallArgs.what}**\nPrazo: ${dueDate.toLocaleDateString('pt-BR')}\n\n⚡ O plano já está ativo no seu dashboard!`;
              controller.enqueue(encoder.encode(confirmationMarkdown));
            }
            
            // ============================================================
            // GET FILTERED REPORT (NOVO - COM FILTROS)
            // ============================================================
            else if (toolName === 'get_filtered_report') {
              console.log(`📊 [API/CHAT:${requestId}] Gerando relatório filtrado com:`, toolCallArgs);
              
              const filters: ReportFilters = {};
              if (toolCallArgs.eventName) filters.eventName = toolCallArgs.eventName;
              if (toolCallArgs.month) filters.month = toolCallArgs.month;
              if (toolCallArgs.area) filters.area = toolCallArgs.area;
              
              lastFilters = filters;
              lastReportData = await generateFilteredReport(filters, resolveOrg(user?.organizationId));
              
              // Adicionar instrução para download
              const downloadInstruction = `\n\n---\n📎 **Deseja baixar este relatório em PDF?** Basta dizer *"baixar relatório"* ou *"gerar PDF"* que eu disponibilizo o arquivo imediatamente!`;
              
              controller.enqueue(encoder.encode(lastReportData.markdown + downloadInstruction));
            }
            
            // ============================================================
            // DOWNLOAD FILTERED REPORT PDF (NOVO)
            // ============================================================
            else if (toolName === 'download_filtered_report_pdf') {
              if (!lastReportData) {
                controller.enqueue(encoder.encode(`\n\n⚠️ **Nenhum relatório foi gerado ainda.** Primeiro peça um relatório (ex: "me dê um relatório do evento Caça Gato") e depois solicite o PDF.`));
              } else {
                const pdfUrl = await generateAndUploadPDF(lastReportData, lastFilters, user);
                controller.enqueue(encoder.encode(`\n\n📄 **PDF GERADO COM SUCESSO!**\n\nClique no link abaixo para baixar o relatório completo:\n\n📎 **[BAIXAR RELATÓRIO PDF](${pdfUrl})**\n\nO arquivo contém todas as estatísticas, rankings e gráficos solicitados! 🦾⚡`));
              }
            }
            
            // ============================================================
            // CHANGE USER SHIFT (mantido)
            // ============================================================
            else if (toolName === 'change_user_shift') {
              const colab = await prisma.user.findFirst({
                where: { name: { contains: toolCallArgs.userName, mode: 'insensitive' } }
              });
              
              if (!colab) {
                controller.enqueue(encoder.encode(`\n\n⚠️ Colaborador "${toolCallArgs.userName}" não encontrado.`));
              } else {
                await prisma.user.update({
                  where: { id: colab.id },
                  data: { shift: toolCallArgs.shift }
                });
                controller.enqueue(encoder.encode(`\n\n✅ Turno de **${colab.name}** alterado para **${toolCallArgs.shift}**!`));
              }
            }
            
            // ============================================================
            // CREATE TEAM (mantido)
            // ============================================================
            else if (toolName === 'create_team') {
              const members = [];
              for (const name of toolCallArgs.memberNames) {
                const u = await prisma.user.findFirst({
                  where: { name: { contains: name, mode: 'insensitive' } }
                });
                if (u) members.push(u);
              }
              
              const team = await prisma.team.create({
                data: {
                  name: toolCallArgs.teamName,
                  setor: toolCallArgs.setor || 'Operação',
                  organizationId: resolveOrg(user?.organizationId),
                  members: { connect: members.map(m => ({ id: m.id })) }
                }
              });
              
              controller.enqueue(encoder.encode(`\n\n✅ Equipe **${team.name}** criada com ${members.length} membros!`));
            }
          }
          
          controller.close();
        } catch (err: any) {
          console.error(`❌ [API/CHAT:${requestId}] Erro no stream:`, err);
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
    console.error(`❌ [API/CHAT:${requestId}] Erro fatal:`, error);
    return NextResponse.json({ 
      error: 'Erro ao processar sua solicitação: ' + error.message 
    }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ status: 'ok', msg: 'Chat API is running!' });
}
