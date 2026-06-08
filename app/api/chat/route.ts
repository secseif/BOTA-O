// app/api/chat/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
import OpenAI from 'openai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';

// ============================================================
// CONSTANTES
// ============================================================

const DEFAULT_ORG_ID = 'cmnenuh3z0000s6at7vf62i7b';

function resolveOrg(orgId?: string | null): string {
  return (orgId && orgId.length > 5) ? orgId : DEFAULT_ORG_ID;
}

// ============================================================
// FUNÇÕES DE USUÁRIO
// ============================================================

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
    console.error('❌ Erro badge user:', error);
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
        role: (session.user as any).role,
        shift: (session.user as any).shift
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
    console.error('❌ Erro current user:', err);
  }
  return null;
}

// ============================================================
// FUNÇÃO DE RELATÓRIO FILTRADO (SIMPLIFICADA E ROBUSTA)
// ============================================================

async function generateFilteredReport(filters: {
  eventName?: string;
  month?: string;
  area?: string;
}, organizationId: string) {
  
  console.log('📊 Gerando relatório com filtros:', JSON.stringify(filters, null, 2));
  
  // Buscar todos os planos (vamos filtrar em memória para evitar SQL complexo)
  const allPlans = await prisma.actionPlan.findMany({
    where: { organizationId },
    include: {
      who: { select: { id: true, name: true } },
      leader: { select: { id: true, name: true } },
      event: { select: { id: true, name: true, title: true } },
      team: { select: { id: true, name: true, setor: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  console.log(`📊 Total de planos na base: ${allPlans.length}`);
  
  // Aplicar filtros em memória
  let filteredPlans = [...allPlans];
  
  // Filtro por evento
  if (filters.eventName) {
    const searchEvent = filters.eventName.toLowerCase();
    filteredPlans = filteredPlans.filter(p => 
      p.event?.name?.toLowerCase().includes(searchEvent) ||
      p.event?.title?.toLowerCase().includes(searchEvent)
    );
    console.log(`📊 Após filtro de evento "${filters.eventName}": ${filteredPlans.length} planos`);
  }
  
  // Filtro por mês
  if (filters.month) {
    const [year, month] = filters.month.split('-').map(Number);
    filteredPlans = filteredPlans.filter(p => {
      if (!p.createdAt) return false;
      return p.createdAt.getFullYear() === year && p.createdAt.getMonth() + 1 === month;
    });
    console.log(`📊 Após filtro de mês "${filters.month}": ${filteredPlans.length} planos`);
  }
  
  // Filtro por área
  if (filters.area) {
    const searchArea = filters.area.toLowerCase();
    filteredPlans = filteredPlans.filter(p =>
      p.team?.setor?.toLowerCase().includes(searchArea) ||
      p.where?.toLowerCase().includes(searchArea) ||
      p.what?.toLowerCase().includes(searchArea)
    );
    console.log(`📊 Após filtro de área "${filters.area}": ${filteredPlans.length} planos`);
  }
  
  // Estatísticas
  const stats = {
    total: filteredPlans.length,
    abertas: filteredPlans.filter(p => p.status === 'ABERTA').length,
    andamento: filteredPlans.filter(p => p.status === 'EM_ANDAMENTO').length,
    concluidas: filteredPlans.filter(p => p.status === 'CONCLUIDA').length,
  };
  
  // Ranking de quem mais abriu
  const openedBy: Record<string, { name: string; count: number }> = {};
  filteredPlans.forEach(p => {
    if (p.leader) {
      if (!openedBy[p.leader.id]) openedBy[p.leader.id] = { name: p.leader.name, count: 0 };
      openedBy[p.leader.id].count++;
    }
  });
  
  // Ranking de quem mais fechou
  const closedBy: Record<string, { name: string; count: number }> = {};
  filteredPlans.forEach(p => {
    if (p.status === 'CONCLUIDA' && p.who) {
      if (!closedBy[p.who.id]) closedBy[p.who.id] = { name: p.who.name, count: 0 };
      closedBy[p.who.id].count++;
    }
  });
  
  const topOpeners = Object.values(openedBy).sort((a, b) => b.count - a.count).slice(0, 5);
  const topClosers = Object.values(closedBy).sort((a, b) => b.count - a.count).slice(0, 5);
  
  // Dados para gráfico pizza
  const pieData = [
    { name: 'Concluídas', value: stats.concluidas, color: '#22c55e' },
    { name: 'Em Andamento', value: stats.andamento, color: '#eab308' },
    { name: 'Em Aberto', value: stats.abertas, color: '#ef4444' }
  ].filter(d => d.value > 0);
  
  // Construir resposta markdown
  const filterDesc = [];
  if (filters.eventName) filterDesc.push(`🎯 Evento: **${filters.eventName}**`);
  if (filters.month) {
    const [year, month] = filters.month.split('-');
    const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 
                        'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    filterDesc.push(`📅 Mês: **${monthNames[parseInt(month)-1]} de ${year}**`);
  }
  if (filters.area) filterDesc.push(`🏭 Área: **${filters.area}**`);
  
  const filterText = filterDesc.length > 0 ? filterDesc.join(' • ') : '**GERAL**';
  
  const markdown = `
📊 **RELATÓRIO - ${filterText}** 📊

---

### 📈 ESTATÍSTICAS GERAIS
| Métrica | Valor |
|---------|-------|
| Total de Planos | **${stats.total}** |
| ✅ Concluídos | ${stats.concluidas} (${stats.total > 0 ? ((stats.concluidas/stats.total)*100).toFixed(1) : 0}%) |
| ⏳ Em Andamento | ${stats.andamento} (${stats.total > 0 ? ((stats.andamento/stats.total)*100).toFixed(1) : 0}%) |
| 📋 Em Aberto | ${stats.abertas} (${stats.total > 0 ? ((stats.abertas/stats.total)*100).toFixed(1) : 0}%) |

---

### 🏆 RANKING - QUEM MAIS ABRIU PLANOS
${topOpeners.length > 0 ? topOpeners.map((u, i) => `${i+1}. **${u.name}** - ${u.count} plano(s)`).join('\n') : '*Nenhum dado disponível*'}

### 🏆 RANKING - QUEM MAIS FECHOU PLANOS
${topClosers.length > 0 ? topClosers.map((u, i) => `${i+1}. **${u.name}** - ${u.count} plano(s)`).join('\n') : '*Nenhum dado disponível*'}

---

[CHART_DATA: ${JSON.stringify({ 
  type: 'pie', 
  data: pieData,
  title: 'Distribuição por Status'
})}]

---

📎 **Para baixar este relatório em PDF**, diga: *"baixar relatório"* ou clique no botão de download.

🤖 Gerado pelo BOTAÇÃO AI
`;
  
  return { markdown, stats, pieData, topOpeners, topClosers, plans: filteredPlans };
}

// ============================================================
// HANDLER PRINCIPAL
// ============================================================

export async function POST(req: Request) {
  const requestId = Math.random().toString(36).substring(7);
  console.log(`🚀 [CHAT:${requestId}] Iniciando...`);
  
  try {
    // 1. Verificar API Key
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error(`❌ [CHAT:${requestId}] API Key não configurada`);
      return NextResponse.json({ 
        error: 'Chave API do OpenAI não configurada no servidor.' 
      }, { status: 500 });
    }

    // 2. Parse do body
    const body = await req.json();
    const { messages, images } = body;
    
    console.log(`📥 [CHAT:${requestId}] Messages: ${messages?.length || 0}, Images: ${images?.length || 0}`);
    
    if (images && images.length > 0) {
      console.log(`🖼️ [CHAT:${requestId}] Imagens recebidas:`, images.map((img: any, i: number) => ({
        index: i,
        mimeType: img.mimeType || 'unknown',
        dataLength: img.data?.length || 0
      })));
    }

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Parâmetro "messages" é obrigatório.' }, { status: 400 });
    }

    // 3. Obter usuário
    const user = await getCurrentUser();
    console.log(`👤 [CHAT:${requestId}] Usuário: ${user?.name || 'anônimo'}`);

    // 4. Construir contexto
    let contextPrompt = '';
    if (user) {
      contextPrompt = `\nUsuário atual:
- Nome: ${user.name}
- ID: ${user.id}
- Organização: ${user.organizationId || 'Geral'}`;
      if ((user as any).shift) contextPrompt += `\n- Turno: ${(user as any).shift}`;
      if ((user as any).role) contextPrompt += `\n- Função: ${(user as any).role}`;
    } else {
      contextPrompt = '\nNenhum usuário logado (acesso anônimo).';
    }

    // 5. Configurar OpenAI
    const openai = new OpenAI({ apiKey });
    
    const currentDate = new Date();
    const formattedDate = currentDate.toLocaleDateString('pt-BR', { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });

    // 6. System Instruction
    const systemInstruction = `Você é o "BOTAÇÃO AI", assistente do Sistema de Gestão 5W2H.

**REGRAS IMPORTANTES:**
1. Sempre responda em português brasileiro, com emojis e formatação amigável.
2. Quando o usuário enviar IMAGENS, analise o conteúdo e sugira planos de ação.
3. Para RELATÓRIOS FILTRADOS, use a ferramenta 'get_filtered_report'.
   Exemplos: "relatório do evento Caça Gato", "relatório de junho de 2026", "relatório da área de produção"
4. Após gerar o relatório, pergunte se o usuário quer baixar o PDF.
5. DATA ATUAL: ${formattedDate}

**Contexto:**${contextPrompt}

Responda de forma prestativa, profissional e motivadora!`;

    // 7. Construir mensagens (CORRIGIDO para imagens)
    const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemInstruction },
      ...messages.map((m: any, idx: number) => {
        const role = m.role === 'assistant' ? 'assistant' : 'user';
        
        // Extrair texto da mensagem
        let textContent = '';
        if (typeof m === 'string') textContent = m;
        else if (m.text) textContent = m.text;
        else if (m.content) {
          if (typeof m.content === 'string') textContent = m.content;
          else if (Array.isArray(m.content)) {
            textContent = m.content
              .filter((part: any) => part.type === 'text')
              .map((part: any) => part.text)
              .join(' ');
          }
        }
        
        // Verificar se esta é a última mensagem do usuário COM imagens
        const isLastUserMessage = idx === messages.length - 1 && role === 'user';
        const hasImages = isLastUserMessage && images && images.length > 0;
        
        if (hasImages) {
          console.log(`🖼️ [CHAT:${requestId}] Adicionando ${images.length} imagens à mensagem`);
          
          const contentParts: OpenAI.Chat.ChatCompletionContentPart[] = [
            { type: 'text', text: textContent || 'Analise as imagens anexadas.' },
            ...images.map((img: any) => {
              let rawData = img.data || '';
              // Garantir que o data URL está correto
              if (!rawData.startsWith('data:')) {
                const mimeType = img.mimeType || 'image/jpeg';
                rawData = `data:${mimeType};base64,${rawData}`;
              }
              return {
                type: 'image_url' as const,
                image_url: { url: rawData }
              };
            })
          ];
          return { role, content: contentParts };
        }
        
        return { role, content: textContent || '' };
      })
    ];

    // 8. Tools
    const tools: OpenAI.Chat.ChatCompletionTool[] = [
      {
        type: 'function',
        function: {
          name: 'get_filtered_report',
          description: 'Gera relatório filtrado por evento, mês ou área.',
          parameters: {
            type: 'object',
            properties: {
              eventName: { type: 'string', description: 'Nome do evento (ex: "Caça Gato")' },
              month: { type: 'string', description: 'Mês no formato YYYY-MM (ex: "2026-06")' },
              area: { type: 'string', description: 'Área ou setor (ex: "Produção", "Manutenção")' }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'create_action_plan',
          description: 'Cria um novo plano de ação 5W2H.',
          parameters: {
            type: 'object',
            properties: {
              what: { type: 'string' },
              why: { type: 'string' },
              where: { type: 'string' },
              when: { type: 'string' },
              how: { type: 'string' },
              priority: { type: 'string', enum: ['alta', 'media', 'baixa'] }
            },
            required: ['what', 'why', 'where', 'when', 'how']
          }
        }
      }
    ];

    // 9. Chamar OpenAI com streaming
    console.log(`🤖 [CHAT:${requestId}] Chamando OpenAI...`);
    
    const responseStream = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: openaiMessages,
      temperature: 0.7,
      tools,
      tool_choice: 'auto',
      stream: true,
    });

    // 10. Processar stream
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let hasToolCall = false;
        let toolName = '';
        let toolArgsRaw = '';
        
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

          // Processar tool call após o stream
          if (hasToolCall && toolArgsRaw) {
            let toolCallArgs = {};
            try {
              toolCallArgs = JSON.parse(toolArgsRaw);
            } catch (e) {
              console.error('Erro parsing tool args:', e);
              toolCallArgs = {};
            }
            
            console.log(`🔧 [CHAT:${requestId}] Tool chamada: ${toolName}`, toolCallArgs);
            
            if (toolName === 'get_filtered_report') {
              const report = await generateFilteredReport(
                {
                  eventName: (toolCallArgs as any).eventName,
                  month: (toolCallArgs as any).month,
                  area: (toolCallArgs as any).area
                },
                resolveOrg(user?.organizationId)
              );
              
              controller.enqueue(encoder.encode(report.markdown));
            }
            
            else if (toolName === 'create_action_plan') {
              const args = toolCallArgs as any;
              const code = `PLN-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
              
              const newPlan = await prisma.actionPlan.create({
                data: {
                  code,
                  what: args.what,
                  why: args.why,
                  where: args.where,
                  when: new Date(args.when),
                  how: args.how,
                  priority: args.priority || 'media',
                  status: 'ABERTA',
                  organizationId: resolveOrg(user?.organizationId),
                  leaderId: user?.id || DEFAULT_ORG_ID,
                  whoId: user?.id || DEFAULT_ORG_ID
                }
              });
              
              controller.enqueue(encoder.encode(`\n\n✅ **PLANO DE AÇÃO CRIADO!**\n\nCódigo: **${code}**\nO que: ${args.what}\nPrazo: ${new Date(args.when).toLocaleDateString('pt-BR')}\n\nO plano já está disponível no seu dashboard! 🚀`));
            }
          }
          
          controller.close();
        } catch (err: any) {
          console.error(`❌ [CHAT:${requestId}] Erro no stream:`, err);
          controller.enqueue(encoder.encode(`\n\n❌ Desculpe, ocorreu um erro: ${err.message}`));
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
    console.error(`❌ [CHAT:${requestId}] Erro fatal:`, error);
    return NextResponse.json({ 
      error: 'Erro ao processar sua solicitação: ' + error.message 
    }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ status: 'ok', msg: 'Chat API is running!' });
}
