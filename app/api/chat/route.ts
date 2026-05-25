import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
import { GoogleGenAI, Type } from '@google/genai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';

// ==================== CONSTANTES E CONFIGURAÇÕES ====================
const DEFAULT_ORG_ID = 'cmnenuh3z0000s6at7vf62i7b';
const PRIORITY_SLA_MAP = {
  alta: { sla: 'URGENTE_24H', difficulty: '30', days: 1 },
  media: { sla: 'MEDIO_15D', difficulty: '20', days: 15 },
  baixa: { sla: 'VERIFICACAO_MAIOR_15D', difficulty: '10', days: 30 }
};

// ==================== FUNÇÕES AUXILIARES OTIMIZADAS ====================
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
        organizationId: true,
        badgeNumber: true,
        email: true
      }
    });
  } catch (error) {
    console.error('Erro ao buscar usuário por badge:', error);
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
        email: session.user.email
      };
    }

    const badgeUser = await getLoggedBadgeUser();
    if (badgeUser) {
      return { 
        id: badgeUser.id, 
        name: badgeUser.name, 
        organizationId: badgeUser.organizationId, 
        shift: badgeUser.shift, 
        role: badgeUser.role,
        badgeNumber: badgeUser.badgeNumber,
        email: badgeUser.email
      };
    }
  } catch (err) {
    console.error('Error fetching current user:', err);
  }
  return null;
}

async function getUserContextPlans(userId: string) {
  try {
    const [openPlans, recentCompleted, stats] = await Promise.all([
      prisma.actionPlan.findMany({
        where: {
          OR: [{ whoId: userId }, { leaderId: userId }],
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
      }),
      prisma.actionPlan.findMany({
        where: {
          OR: [{ whoId: userId }, { leaderId: userId }],
          status: 'CONCLUIDA'
        },
        take: 3,
        orderBy: { updatedAt: 'desc' },
        select: { code: true, what: true }
      }),
      prisma.actionPlan.aggregate({
        where: { OR: [{ whoId: userId }, { leaderId: userId }] },
        _count: true
      })
    ]);

    return { openPlans, recentCompleted, totalCount: stats._count };
  } catch (err) {
    console.error('Error retrieving contextual plans:', err);
    return { openPlans: [], recentCompleted: [], totalCount: 0 };
  }
}

async function generateUniqueCode(): Promise<string> {
  try {
    const { data: nextCode } = await supabase.rpc('get_next_unique_code');
    if (nextCode) return nextCode;
  } catch (err) {
    console.error('Erro na geração do código Supabase:', err);
  }
  return `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

async function logCodeAudit(code: string, actionId: string) {
  try {
    await supabase.from('used_codes').insert({ 
      code, 
      source: 'WEB_ASSISTANT', 
      action_id: actionId, 
      used_at: new Date().toISOString() 
    });
  } catch (auditError) {
    console.error('Erro de auditoria (não crítico):', auditError);
  }
}

// ==================== SISTEMA DE INSTRUÇÕES APRIMORADO ====================
function buildSystemPrompt(user: any, contextPlans: any) {
  let prompt = `Você é o "BOTAÇÃO AI v2.0", o assistente conversacional inteligente e super carismático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais.

## 🎭 SUA PERSONALIDADE:
- **Motivadora e profissional** - você inspira segurança e excelência operacional
- **Prática e ágil** - respostas diretas, com bullets e tabelas quando útil
- **Atenciosa aos detalhes** - você ama processos bem documentados e handovers perfeitos
- **Didática** - explica conceitos complexos de forma simples e acolhedora

## 📋 SUAS DIRETRIZES DE COMPORTAMENTO:
1. **Sempre estruture ideias em 5W2H** (O que, Por que, Onde, Quem, Quando, Como, Quanto)
2. **Ao sugerir planos de ação**, ofereça rascunhos completos e polidos com "Como" focado em segurança
3. **Mantenha formatação rica** - use negrito, emojis e marcadores para organização visual
4. **Seja proativo** - pergunte campos faltantes antes de sugerir criação
5. **Chame a ferramenta 'create_action_plan' APENAS quando o usuário der aval explícito** (disse "sim", "pode criar", "registre", "salve", "aprovado")
6. **Não invente dados** - use apenas informações fornecidas ou contextuais do sistema

## 🔧 FERRAMENTA DISPONÍVEL:
Você possui a função 'create_action_plan' que registra oficialmente planos de ação no banco de dados. Use-a somente com confirmação explícita.

## 📊 CONTEXTO DO SISTEMA:
Usuário atual: ${user ? user.name : 'Visitante não logado'}
${user ? `- ID: ${user.id}` : ''}
${user?.role ? `- Função: ${user.role}` : ''}
${user?.shift ? `- Turno: ${user.shift}` : ''}
${user?.email ? `- E-mail: ${user.email}` : ''}

${contextPlans.openPlans.length > 0 ? `\n## 📋 PLANOS DE AÇÃO PENDENTES DO USUÁRIO:
${contextPlans.openPlans.map((p: any) => `- **${p.code || 'N/A'}**: ${p.what} | Prioridade: ${p.priority} | Vencimento: ${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'}`).join('\n')}` : ''}

${contextPlans.recentCompleted.length > 0 ? `\n## ✅ ÚLTIMAS AÇÕES CONCLUÍDAS:
${contextPlans.recentCompleted.map((p: any) => `- ${p.code}: ${p.what}`).join('\n')}` : ''}

Total de ações do usuário no sistema: ${contextPlans.totalCount}

## 🎯 AGORA, RESPONDA:
Mantenha sua personalidade carismática e profissional. Lembre-se: você é o assistente mais competente da fábrica! 🏭🤖`;

  return prompt;
}

// ==================== FUNÇÃO DE CRIAÇÃO DE PLANO ====================
async function createActionPlan(toolCallArgs: any, user: any) {
  try {
    const code = await generateUniqueCode();
    
    const priorityConfig = PRIORITY_SLA_MAP[toolCallArgs.priority as keyof typeof PRIORITY_SLA_MAP] || PRIORITY_SLA_MAP.media;
    
    const dueDate = toolCallArgs.when 
      ? new Date(toolCallArgs.when) 
      : new Date(Date.now() + priorityConfig.days * 24 * 60 * 60 * 1000);
    
    const whoId = user?.id || DEFAULT_ORG_ID;
    const organizationId = resolveOrg(user?.organizationId);

    const createdPlan = await prisma.actionPlan.create({
      data: {
        what: toolCallArgs.what,
        why: toolCallArgs.why,
        where: toolCallArgs.where,
        when: dueDate,
        how: toolCallArgs.how,
        category: toolCallArgs.category || 'Geral',
        status: 'ABERTA',
        prioritySLA: priorityConfig.sla as any,
        difficulty: priorityConfig.difficulty,
        priority: toolCallArgs.priority || 'media',
        risk: toolCallArgs.risk || 'adequacao',
        startDate: new Date(),
        whoId: whoId,
        leaderId: whoId,
        organizationId: organizationId,
        budget: toolCallArgs.budget || 'R$ 0,00',
        reminder: toolCallArgs.reminder || 'Lembrete automático do assistente BOTAÇÃO AI.',
        code: code
      }
    });

    await logCodeAudit(code, createdPlan.id);

    // Notificação Pusher em tempo real
    try {
      await triggerPusherUpdate('main-updates', 'new-action', {
        id: createdPlan.id,
        what: createdPlan.what,
        code,
        priority: toolCallArgs.priority,
        timestamp: new Date().toISOString()
      });
      console.log('📡 [PUSHER] Notificado criação do plano via IA:', code);
    } catch (pusherErr) {
      console.error('Erro ao notificar Pusher:', pusherErr);
    }

    return { createdPlan, code, dueDate };
  } catch (error) {
    console.error('❌ Erro ao criar plano de ação:', error);
    throw error;
  }
}

// ==================== FUNÇÃO DE FORMATAÇÃO DE CONFIRMAÇÃO ====================
function formatConfirmationMessage(plan: any, code: string, dueDate: Date, user: any, toolCallArgs: any) {
  return `\n\n🚀 **PLANO DE AÇÃO REGISTRADO COM SUCESSO!** 🚀

Perfeito! Conforme você autorizou, acabei de registrar seu novo plano de ação diretamente na plataforma. Ele agora está ativo e visível instantaneamente nos seus painéis operacionais sob o código único **${code}**!

### 📋 Detalhes do Plano de Ação 5W2H
| Campo | Detalhe |
|-------|---------|
| 🎯 **O que (What)** | ${toolCallArgs.what} |
| 🔥 **Por que (Why)** | ${toolCallArgs.why} |
| 📍 **Onde (Where)** | ${toolCallArgs.where} |
| 👤 **Quem (Who)** | ${user?.name || 'Responsável Operacional'} (Liderança direta) |
| ⏱️ **Quando (When)** | ${dueDate.toLocaleDateString('pt-BR')} (Prazo limite) |
| 🛠️ **Como (How)** | ${toolCallArgs.how} |
| 💰 **Quanto custa** | ${toolCallArgs.budget || 'R$ 0,00'} |
| ⚡ **Prioridade SLA** | ${toolCallArgs.priority?.toUpperCase() || 'MÉDIA'} |

### 🛡️ Lembrete de Segurança do BOTAÇÃO AI
*"Nenhum trabalho é tão urgente ou importante que não possa ser feito com total segurança."* 

**Checklist obrigatório antes da execução:**
- [ ] APR (Análise Preliminar de Risco) preenchida e aprovada
- [ ] EPIs adequados disponíveis e em bom estado
- [ ] Permissão de trabalho emitida (se aplicável)
- [ ] Equipe briefing realizado (DDS)
- [ ] Área sinalizada e isolada

### 📌 Próximos passos sugeridos:
1. Acesse o painel para ver detalhes completos
2. Compartilhe o código **${code}** com sua equipe
3. Acompanhe o prazo de conclusão: ${dueDate.toLocaleDateString('pt-BR')}

---

**💡 Dica do BOTAÇÃO AI:** 
Que tal eu gerar um roteiro rápido de DDS (Diálogo Diário de Segurança) sobre este assunto para você aplicar com sua equipe? É só me pedir! 🦾⚡

*Precisa de mais alguma coisa? Estou aqui para te ajudar a manter a operação segura e eficiente!*`;
}

// ==================== HANDLER PRINCIPAL APRIMORADO ====================
export async function POST(req: Request) {
  const startTime = Date.now();
  
  try {
    // Validação da API Key
    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ 
        error: 'Chave API do Gemini não configurada. Adicione GEMINI_API_KEY no painel de Configurações.' 
      }, { status: 500 });
    }

    // Parse do body com validação
    const body = await req.json();
    const { messages, temperature = 0.7 } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ 
        error: 'Parâmetro "messages" é obrigatório e deve ser uma lista não vazia.' 
      }, { status: 400 });
    }

    // Buscar contexto do usuário em paralelo
    const user = await getCurrentUser();
    const contextPlans = user ? await getUserContextPlans(user.id) : { openPlans: [], recentCompleted: [], totalCount: 0 };
    
    // Construir prompt do sistema
    const systemPrompt = buildSystemPrompt(user, contextPlans);

    // Preparar histórico para o Gemini
    const contents = messages.map((m: any) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content || m.text || '' }]
    }));

    // Inicializar Gemini com timeout
    const ai = new GoogleGenAI({ apiKey });

    // Configuração avançada do stream
    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-2.0-flash-exp',
      contents,
      config: {
        systemInstruction: systemPrompt,
        temperature: temperature,
        topP: 0.95,
        topK: 40,
        tools: [{
          functionDeclarations: [{
            name: "create_action_plan",
            description: "Registra oficialmente um novo Plano de Ação 5W2H no banco de dados APÓS confirmação explícita do usuário.",
            parameters: {
              type: Type.OBJECT,
              properties: {
                what: { type: Type.STRING, description: "O que será feito (título ou objetivo principal)" },
                why: { type: Type.STRING, description: "Por que será feito (motivo ou justificativa técnica)" },
                where: { type: Type.STRING, description: "Onde será executado (setor, local ou área física)" },
                when: { type: Type.STRING, description: "Quando será concluído (formato ISO YYYY-MM-DD)" },
                how: { type: Type.STRING, description: "Como será realizado (fases e etapas operacionais detalhadas)" },
                priority: { type: Type.STRING, enum: ["alta", "media", "baixa"], description: "Prioridade do plano" },
                budget: { type: Type.STRING, description: "Custo ou orçamento estimado (ex: R$ 500,00)" },
                category: { type: Type.STRING, description: "Categoria do plano (Manutenção, Segurança, Qualidade, etc.)" },
                risk: { type: Type.STRING, description: "Nível de risco (critico, alto, medio, baixo, adequacao)" }
              },
              required: ["what", "why", "where", "when", "how", "priority"]
            }
          }]
        }]
      }
    });

    // Stream de resposta otimizado
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let hasToolCall = false;
        let toolCallArgs: any = null;
        let responseBuffer = '';

        try {
          for await (const chunk of responseStream) {
            // Verificar chamada de função
            if (chunk.functionCalls && chunk.functionCalls.length > 0) {
              const call = chunk.functionCalls[0];
              if (call.name === 'create_action_plan') {
                hasToolCall = true;
                toolCallArgs = call.args;
                break;
              }
            }

            // Coletar texto da resposta
            const text = chunk.text;
            if (text) {
              responseBuffer += text;
              controller.enqueue(encoder.encode(text));
            }
          }

          // Processar tool call se houver
          if (hasToolCall && toolCallArgs) {
            console.log('🤖 AI triggered create_action_plan:', JSON.stringify(toolCallArgs, null, 2));
            
            try {
              const { createdPlan, code, dueDate } = await createActionPlan(toolCallArgs, user);
              const confirmationMessage = formatConfirmationMessage(createdPlan, code, dueDate, user, toolCallArgs);
              controller.enqueue(encoder.encode(confirmationMessage));
              
              console.log(`✅ Plano criado com sucesso em ${Date.now() - startTime}ms | Código: ${code}`);
            } catch (creationError) {
              console.error('❌ Erro na criação do plano:', creationError);
              controller.enqueue(encoder.encode(`\n\n❌ **Desculpe, ocorreu um erro ao registrar seu plano de ação.**\n\nPor favor, tente novamente ou contate o suporte se o problema persistir.\n\nErro: ${creationError instanceof Error ? creationError.message : 'Erro interno'}`));
            }
          }
        } catch (err: any) {
          console.error('❌ Erro durante o stream do Gemini:', err);
          
          // Enviar mensagem de erro amigável
          const errorMessage = `\n\n❌ **Ops! Ocorreu um problema técnico**\n\nDesculpe, não consegui processar sua solicitação no momento. Por favor, tente novamente em alguns instantes.\n\n**Detalhe técnico:** ${err.message.substring(0, 200)}`;
          controller.enqueue(encoder.encode(errorMessage));
        } finally {
          controller.close();
        }
      }
    });

    // Log de performance
    console.log(`📊 Chatbot request processed in ${Date.now() - startTime}ms`);

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Transfer-Encoding': 'chunked',
        'X-Response-Time': `${Date.now() - startTime}ms`
      },
    });
    
  } catch (error: any) {
    console.error('❌ Erro fatal no processamento do chatbot:', error);
    
    // Retorno de erro mais amigável
    return NextResponse.json({ 
      error: 'Não foi possível processar sua solicitação no momento.',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined,
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
}
