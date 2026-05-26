// app/api/telegram/webhook/route.ts

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { triggerPusherUpdate } from '@/lib/pusher-server';
import { GoogleGenAI, Type, FunctionDeclaration, Tool, GenerateContentResponse } from '@google/genai';
import { Role, PrioritySLA, Status, Frequency, ChatRole } from '@prisma/client';
import { supabase } from '@/lib/supabase';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// ============================================================
// CONFIGURAÇÃO INICIAL
// ============================================================

function getAI() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!apiKey) {
    console.error('⚠️ GEMINI_API_KEY is not set');
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

async function notifyPusher(channel: string, event: string, data: any) {
  try {
    await triggerPusherUpdate(channel, event, data);
    console.log(`📡 [PUSHER] Notified client: ${event} on ${channel}`);
  } catch (error) {
    console.error('⚠️ [PUSHER] Error sending notification:', error);
  }
}

// ============================================================
// FUNÇÕES DE UTILIDADE
// ============================================================

function getCurrentLocalTime(): Date {
  const now = new Date();
  return new Date(now.getTime() - (4 * 60 * 60 * 1000));
}

function formatToUTC(date: Date): Date {
  return new Date(date.getTime() + (4 * 60 * 60 * 1000));
}

function getProgressBar(currentStep: number, totalSteps: number): string {
  const percentage = (currentStep / totalSteps) * 100;
  const filled = Math.floor(percentage / 10);
  const empty = 10 - filled;
  return `📊 Progresso: [${'█'.repeat(filled)}${'░'.repeat(empty)}] ${Math.floor(percentage)}%`;
}

// ============================================================
// GERENCIAMENTO DE HISTÓRICO DE CONVERSA
// ============================================================

async function saveConversationHistory(telegramUserId: string, role: ChatRole, content: string) {
  try {
    await prisma.chatHistory.create({
      data: {
        telegramUserId,
        role,
        content,
      }
    });
    
    // Manter apenas últimas 50 mensagens por usuário para performance
    const count = await prisma.chatHistory.count({
      where: { telegramUserId }
    });
    
    if (count > 50) {
      const oldestMessages = await prisma.chatHistory.findMany({
        where: { telegramUserId },
        orderBy: { createdAt: 'asc' },
        take: count - 50,
        select: { id: true }
      });
      
      await prisma.chatHistory.deleteMany({
        where: {
          id: { in: oldestMessages.map(m => m.id) }
        }
      });
    }
  } catch (error) {
    console.error('Error saving conversation history:', error);
  }
}

async function getConversationHistory(telegramUserId: string, limit: number = 10) {
  try {
    const history = await prisma.chatHistory.findMany({
      where: { telegramUserId },
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: {
        role: true,
        content: true,
        createdAt: true
      }
    });
    
    return history.map(h => ({
      role: h.role === 'USER' ? 'user' : 'model',
      parts: [{ text: h.content }]
    }));
  } catch (error) {
    console.error('Error getting conversation history:', error);
    return [];
  }
}

async function clearConversationHistory(telegramUserId: string) {
  await prisma.chatHistory.deleteMany({
    where: { telegramUserId }
  });
}

// ============================================================
// CONTEXTO OPERACIONAL DO USUÁRIO
// ============================================================

async function getUserOperationalContext(userId: string) {
  try {
    const user = await prisma.user.findUnique({ 
      where: { id: userId },
      include: { 
        team: true,
        organization: true
      } 
    });
    
    if (!user) return "Usuário não encontrado no sistema.";
    
    const pendingActionsCount = await prisma.actionPlan.count({ 
      where: { 
        whoId: userId, 
        status: { not: 'CONCLUIDA' } 
      } 
    });
    
    const overdueActionsCount = await prisma.actionPlan.count({
      where: {
        whoId: userId,
        status: { not: 'CONCLUIDA' },
        when: { lt: new Date() }
      }
    });
    
    const completedActionsCount = await prisma.actionPlan.count({
      where: {
        whoId: userId,
        status: 'CONCLUIDA'
      }
    });
    
    const todayDDS = await prisma.dailySafetyTalk.count({ 
      where: { 
        date: {
          gte: new Date(new Date().setHours(0,0,0,0)),
          lt: new Date(new Date().setHours(23,59,59,999))
        },
        organizationId: user.organizationId 
      } 
    });
    
    const recentActions = await prisma.actionPlan.findMany({
      where: { whoId: userId },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { code: true, what: true, status: true, when: true }
    });
    
    let recentActionsText = '';
    if (recentActions.length > 0) {
      recentActionsText = '\n\n**Últimas ações do usuário:**\n';
      recentActions.forEach(action => {
        recentActionsText += `- [${action.code}] ${action.what.substring(0, 50)} (${action.status})\n`;
      });
    }
    
    return `
**Dados do Usuário (REAIS - NUNCA INVENTE):**
- Nome: ${user.name}
- Cargo/Função: ${user.role}
- Turno de Trabalho: ${user.shift || 'Não definido'}
- Setor: ${user.setor || 'Não definido'}
- Equipe: ${user.team?.name || 'Não alocado'}
- Organização: ${user.organization?.name || 'Sistema Geral'}
- Pontos Acumulados: ${user.points || 0}

**Métricas Operacionais:**
- Planos de Ação Pendentes: ${pendingActionsCount}
- Planos Atrasados: ${overdueActionsCount}
- Planos Concluídos: ${completedActionsCount}
- DDS Realizada Hoje: ${todayDDS > 0 ? '✅ Sim' : '❌ Ainda não'}

**Nível de Acesso:** ${user.role === 'ADMIN' ? 'Administrador Total' : user.role === 'SUPERVISOR' ? 'Supervisor' : 'Operador'}
${recentActionsText}

**Regras de Negócio IMPORTANTES:**
- Se o usuário tem ações atrasadas, priorize ajudá-lo a resolvê-las
- Se o DDS de hoje não foi feita, sugere realizar antes de operações críticas
- O usuário pode criar planos de ação, rotinas e gerenciar equipes conforme seu cargo
- Sempre valide permissões antes de executar ações administrativas
`;
  } catch (error) {
    console.error('Error getting user context:', error);
    return "Erro ao carregar contexto do usuário.";
  }
}

// ============================================================
// GAMIFICAÇÃO
// ============================================================

async function creditActionPoints(actionId: string) {
  try {
    const acao = await prisma.actionPlan.findUnique({
      where: { id: actionId },
      select: { id: true, whoId: true, difficulty: true, risk: true, status: true, priority: true }
    });

    if (!acao || acao.status !== 'CONCLUIDA' || !acao.difficulty) {
      console.log('ℹ️ Plan not eligible for gamification points.');
      return;
    }

    // Cálculo inteligente de pontos baseado em dificuldade e risco
    let pointsToAward = parseInt(acao.difficulty) || 10;
    
    // Bônus para ações críticas
    if (acao.risk === 'CRITICAL') {
      pointsToAward = Math.floor(pointsToAward * 1.5);
    }
    
    // Bônus para alta prioridade
    if (acao.priority === 'alta') {
      pointsToAward = Math.floor(pointsToAward * 1.2);
    }

    console.log(`🏆 [GAMIFICATION] Awarding ${pointsToAward} pts to User ${acao.whoId}`);

    const currentUser = await prisma.user.findUnique({
      where: { id: acao.whoId },
      select: { points: true, xp: true, teamId: true, name: true }
    });

    if (currentUser) {
      const newPoints = (currentUser.points || 0) + pointsToAward;
      const newXP = (currentUser.xp || 0) + pointsToAward;

      await prisma.user.update({
        where: { id: acao.whoId },
        data: { points: newPoints, xp: newXP }
      });

      // Registrar conquista no histórico
      await prisma.userAchievement.create({
        data: {
          userId: acao.whoId,
          achievementType: 'ACTION_COMPLETED',
          points: pointsToAward,
          metadata: { actionId, points: pointsToAward }
        }
      });

      await notifyPusher('main-updates', 'points-earned', {
        userId: acao.whoId,
        userName: currentUser.name,
        points: pointsToAward,
        total: newPoints,
        isCritical: acao.risk === 'CRITICAL',
        timestamp: new Date().toISOString()
      });
    }
  } catch (err) {
    console.error('❌ [GAMIFICATION] Error crediting points:', err);
  }
}

// ============================================================
// TRANSCRIÇÃO DE ÁUDIO
// ============================================================

async function transcribeAudio(fileId: string, botToken: string): Promise<string | null> {
  try {
    console.log('🎤 Downloading voice archive:', fileId);
    const fileResponse = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`);
    const fileData = await fileResponse.json();
    if (!fileData.ok) {
      console.error('File fetch failed:', fileData);
      return null;
    }

    const filePath = fileData.result.file_path;
    const audioUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
    const audioResponse = await fetch(audioUrl);
    const audioBlob = await audioResponse.blob();

    const ai = getAI();
    if (ai) {
      console.log('✨ Sending voice directly to Gemini to transcribe ...');
      const arrayBuffer = await audioBlob.arrayBuffer();
      const base64Audio = Buffer.from(arrayBuffer).toString('base64');

      const response = await ai.models.generateContent({
        model: "gemini-2.0-flash-exp",
        contents: [
          "Transcreva este áudio exatamente como falado, em português do Brasil. Mantenha o tom natural, corrija pequenas pronúncias se necessário, mas preserve o conteúdo completo. Retorne APENAS o texto transcrito, sem comentários adicionais.",
          {
            inlineData: {
              data: base64Audio,
              mimeType: "audio/ogg"
            }
          }
        ]
      });

      const text = response.text;
      if (text) {
        console.log('✅ Transcription result:', text);
        return text.trim();
      }
    }
    return null;
  } catch (error) {
    console.error('❌ Audio transcription failed:', error);
    return null;
  }
}

// ============================================================
// FUNÇÃO PRINCIPAL DE EXECUÇÃO DE TOOLS (AGENTE)
// ============================================================

async function executeToolCall(
  toolCall: any,
  user: any,
  botToken: string,
  chatId: number,
  dbUserName: string,
  responseSoFar?: string
): Promise<string> {
  const toolName = toolCall.name;
  const args = toolCall.args as any;

  console.log(`🤖 [AGENT] Executing tool: ${toolName}`, args);

  try {
    // TOOL 1: Buscar Status de Ação
    if (toolName === 'get_action_status') {
      const plan = await prisma.actionPlan.findFirst({
        where: {
          OR: [
            { code: { equals: args.actionCode, mode: 'insensitive' } },
            { id: args.actionCode }
          ]
        },
        include: {
          who: { select: { name: true } },
          leader: { select: { name: true } }
        }
      });

      if (!plan) {
        return `❌ Ação com código "${args.actionCode}" não encontrada no sistema. Verifique o código e tente novamente.`;
      }

      const statusIcon = plan.status === 'CONCLUIDA' ? '✅' : plan.status === 'EM_ANDAMENTO' ? '🔄' : '⏳';
      const isOverdue = plan.when < new Date() && plan.status !== 'CONCLUIDA';
      const overdueWarning = isOverdue ? '\n⚠️ **ALERTA:** Esta ação está ATRASADA! ⚠️' : '';

      return `
📋 **STATUS DO PLANO DE AÇÃO**

${statusIcon} **Código:** ${plan.code}
**Título:** ${plan.what}
**Status:** ${plan.status}
**Prioridade:** ${plan.priority?.toUpperCase() || 'Média'}
**Prazo:** ${plan.when.toLocaleDateString('pt-BR')}
**Responsável:** ${plan.who?.name || 'Não atribuído'}
**Líder:** ${plan.leader?.name || 'Não atribuído'}
${overdueWarning}

Deseja atualizar o status desta ação? Basta me dizer: "concluir ação ${plan.code}" ou "atualizar para em andamento".
      `;
    }

    // TOOL 2: Criar Plano de Ação
    else if (toolName === 'create_action_plan') {
      let code: string | null = null;
      try {
        const { data: nextCode, error: rpcError } = await supabase.rpc('get_next_unique_code');
        if (!rpcError && nextCode) {
          code = nextCode;
        }
      } catch (err) {
        console.error('Error fetching code via Supabase RPC:', err);
      }

      if (!code) {
        code = `5W2H-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      }

      let mappedPrioritySLA = PrioritySLA.MEDIO_15D;
      if (args.priority === 'alta') {
        mappedPrioritySLA = PrioritySLA.URGENTE_24H;
      } else if (args.priority === 'baixa') {
        mappedPrioritySLA = PrioritySLA.VERIFICACAO_MAIOR_15D;
      } else if (args.priority === 'urgente') {
        mappedPrioritySLA = PrioritySLA.URGENTE_24H;
        args.priority = 'alta';
      } else if (args.priority === 'importante') {
        mappedPrioritySLA = PrioritySLA.IMPORTANTE_7D;
        args.priority = 'alta';
      }

      const dueDate = args.when ? new Date(args.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
      let whoId = user?.id;
      if (!whoId) {
        const fallbackDbUser = await prisma.user.findFirst({ select: { id: true } });
        whoId = fallbackDbUser?.id;
      }

      if (!whoId) {
        return "❌ Erro: Não foi possível identificar o responsável pela ação.";
      }

      // Buscar ou criar o responsável pelo nome se fornecido
      let finalWhoId = whoId;
      if (args.whoName) {
        const foundUser = await prisma.user.findFirst({
          where: { name: { contains: args.whoName, mode: 'insensitive' } }
        });
        if (foundUser) {
          finalWhoId = foundUser.id;
        } else {
          return `⚠️ Não encontrei o usuário "${args.whoName}" no sistema. Verifique o nome ou cadastre-o primeiro.`;
        }
      }

      const createdPlan = await prisma.actionPlan.create({
        data: {
          what: args.what,
          why: args.why || "Plano criado via assistente IA",
          where: args.where || "Geral",
          when: dueDate,
          how: args.how || "A ser detalhado pelo responsável",
          category: args.category || "Segurança",
          status: 'ABERTA',
          prioritySLA: mappedPrioritySLA,
          difficulty: args.priority === 'alta' ? '30' : args.priority === 'baixa' ? '10' : '20',
          priority: args.priority || 'media',
          risk: args.risk || 'adequacao',
          startDate: new Date(),
          whoId: finalWhoId,
          leaderId: user.id,
          organizationId: user.organizationId,
          budget: args.budget || 'R$ 0,00',
          reminder: args.reminder || 'Lembrete automático do assistente de segurança',
          code
        }
      });

      try {
        await supabase
          .from('used_codes')
          .insert({ code, source: 'TELEGRAM_AGENT', action_id: createdPlan.id, used_at: new Date().toISOString() });
      } catch (auditError) {
        console.error('Audit log error (non-critical):', auditError);
      }

      try {
        await notifyPusher('main-updates', 'new-action', {
          what: createdPlan.what,
          code,
          timestamp: new Date().toISOString()
        });
      } catch (pusherErr) {
        console.error('Pusher notification error:', pusherErr);
      }

      return `
✅ **PLANO DE AÇÃO CRIADO COM SUCESSO!**

📌 **Código:** ${code}
📋 **O quê:** ${args.what}
🤔 **Por quê:** ${args.why || "Investigação necessária"}
📍 **Onde:** ${args.where || "Geral"}
⏰ **Prazo:** ${dueDate.toLocaleDateString('pt-BR')}
🎯 **Prioridade:** ${args.priority?.toUpperCase() || 'MÉDIA'}
👤 **Responsável:** ${args.whoName || dbUserName}

🛡️ **Lembrete de Segurança:** Nenhum trabalho é tão urgente que não possa ser feito com segurança. Realize a APR antes de iniciar!

O plano já está visível no seu dashboard e no painel da equipe. Use o código **${code}** para consultas futuras.
      `;
    }

    // TOOL 3: Atualizar Status de Ação
    else if (toolName === 'update_action_status') {
      const plan = await prisma.actionPlan.findFirst({
        where: {
          OR: [
            { code: { equals: args.actionCode, mode: 'insensitive' } },
            { id: args.actionCode }
          ]
        }
      });

      if (!plan) {
        return `❌ Ação com código "${args.actionCode}" não encontrada.`;
      }

      let newStatus: Status;
      switch (args.newStatus.toLowerCase()) {
        case 'concluida':
        case 'concluído':
        case 'done':
          newStatus = Status.CONCLUIDA;
          break;
        case 'em_andamento':
        case 'progresso':
        case 'in progress':
          newStatus = Status.EM_ANDAMENTO;
          break;
        case 'cancelada':
        case 'cancelled':
          newStatus = Status.CANCELADA;
          break;
        default:
          newStatus = Status.ABERTA;
      }

      await prisma.actionPlan.update({
        where: { id: plan.id },
        data: { 
          status: newStatus, 
          completedAt: newStatus === Status.CONCLUIDA ? new Date() : null 
        }
      });

      if (newStatus === Status.CONCLUIDA) {
        await creditActionPoints(plan.id);
      }

      await notifyPusher('main-updates', 'action-updated', {
        code: plan.code,
        status: newStatus,
        timestamp: new Date().toISOString()
      });

      const congrats = newStatus === Status.CONCLUIDA 
        ? "\n\n🏆 **Parabéns!** Você ganhou pontos por concluir esta ação!" 
        : "";

      return `✅ Status da ação **${plan.code}** atualizado para **${newStatus}** com sucesso!${congrats}`;
    }

    // TOOL 4: Listar Ações do Usuário
    else if (toolName === 'list_user_actions') {
      const filters: any = { whoId: user.id };
      
      if (args.status) {
        let statusFilter: Status;
        switch (args.status.toLowerCase()) {
          case 'pendente':
          case 'aberta':
            statusFilter = Status.ABERTA;
            break;
          case 'andamento':
            statusFilter = Status.EM_ANDAMENTO;
            break;
          case 'concluida':
            statusFilter = Status.CONCLUIDA;
            break;
          default:
            statusFilter = undefined;
        }
        if (statusFilter) filters.status = statusFilter;
      }
      
      const actions = await prisma.actionPlan.findMany({
        where: filters,
        orderBy: { when: 'asc' },
        take: 10,
        select: {
          code: true,
          what: true,
          status: true,
          when: true,
          priority: true
        }
      });
      
      if (actions.length === 0) {
        return "📋 Você não possui nenhum plano de ação no momento. Que tal criar um usando o comando 'criar ação'?";
      }
      
      let response = "📋 **SEUS PLANOS DE AÇÃO**\n\n";
      actions.forEach((action, index) => {
        const statusIcon = action.status === 'CONCLUIDA' ? '✅' : action.status === 'EM_ANDAMENTO' ? '🔄' : '⏳';
        const isOverdue = action.when < new Date() && action.status !== 'CONCLUIDA';
        const overdueMark = isOverdue ? ' ⚠️ ATRASADA' : '';
        response += `${index + 1}. ${statusIcon} **${action.code}** - ${action.what.substring(0, 60)}\n`;
        response += `   Status: ${action.status}${overdueMark} | Prazo: ${action.when.toLocaleDateString('pt-BR')}\n\n`;
      });
      
      response += "\n💡 Para atualizar o status de uma ação, diga: 'concluir ação [código]'";
      return response;
    }

    // TOOL 5: Buscar Base de Conhecimento (NRs, DDS, APR)
    else if (toolName === 'search_knowledge_base') {
      const query = args.query.toLowerCase();
      
      // Mapeamento de conhecimentos de segurança
      const knowledgeBase: Record<string, string> = {
        'nr-12': `**NR-12 - SEGURANÇA NO TRABALHO EM MÁQUINAS E EQUIPAMENTOS**

A NR-12 estabelece requisitos para prevenir acidentes em máquinas e equipamentos.

**Pontos principais:**
• Distâncias de segurança para áreas de perigo
• Sistemas de parada de emergência
• Dispositivos de proteção (grades, barreiras, sensores)
• Manutenção preventiva obrigatória
• Treinamento específico para operadores

**Ações necessárias:**
1. Verificar se todas as máquinas têm dispositivos de proteção
2. Realizar APR antes de qualquer manutenção
3. Manter registros de inspeções diárias`,
        
        'dds': `**DDS - DIÁLOGO DIÁRIO DE SEGURANÇA**

**Como realizar um DDS eficaz:**
• Duração: 5-10 minutos (início do turno)
• Tema: Um assunto específico de segurança
• Participação: Todos os membros da equipe
• Registro: Documentar data, tema e participantes

**Temas sugeridos:**
• Uso correto de EPIs
• Procedimentos de emergência
• Análise de near misses
• Comunicação de riscos
• Trabalho em altura

**Checklist do DDS:**
✅ Escolher tema relevante
✅ Preparar materiais de apoio
✅ Incentivar participação ativa
✅ Registrar ocorrências
✅ Acompanhar ações derivadas`,
        
        'apr': `**APR - ANÁLISE PRELIMINAR DE RISCO**

**A APR é obrigatória para:**
• Atividades com risco de acidente grave
• Trabalho em altura (acima de 2m)
• Espaço confinado
• Manutenção elétrica
• Operações críticas

**Etapas da APR:**
1. Identificar a tarefa
2. Listar perigos potenciais
3. Avaliar riscos (Probabilidade x Severidade)
4. Definir medidas de controle
5. Designar responsáveis

**Matriz de Risco:**
• Baixo: Aceitável, procedimento padrão
• Médio: Precisa de controles adicionais
• Alto: Alerta máximo, requer permissão de trabalho
• Extremo: Atividade proibida sem mitigação`,
      };
      
      let response = "📚 **BASE DE CONHECIMENTO - SEGURANÇA INDUSTRIAL**\n\n";
      let found = false;
      
      for (const [key, value] of Object.entries(knowledgeBase)) {
        if (query.includes(key) || key.includes(query)) {
          response += value + "\n\n";
          found = true;
        }
      }
      
      if (!found) {
        response += `Pesquisei sobre "${args.query}" mas não encontrei na base. Posso te ajudar criando um plano de ação para investigar este tópico ou consultar outras fontes.`;
      }
      
      return response;
    }

    // TOOL 6: Criar Rotina
    else if (toolName === 'create_routine') {
      let frequency = Frequency.DAILY;
      if (args.frequency === 'horaria' || args.frequency === 'hourly') frequency = Frequency.HOURLY;
      if (args.frequency === 'semanal' || args.frequency === 'weekly') frequency = Frequency.WEEKLY;
      if (args.frequency === 'mensal' || args.frequency === 'monthly') frequency = Frequency.MONTHLY;
      
      const routine = await prisma.routine.create({
        data: {
          title: args.title,
          description: args.description || '',
          frequency: frequency,
          interval: args.interval || 1,
          setor: args.sector || user.setor || 'Geral',
          responsibleId: user.id,
          organizationId: user.organizationId,
          status: 'ACTIVE',
          nextExecutionAt: formatToUTC(new Date(Date.now() + 60 * 60 * 1000)) // 1 hora
        }
      });
      
      // Adicionar itens do checklist se fornecidos
      if (args.checklistItems && args.checklistItems.length > 0) {
        await prisma.checklistItem.createMany({
          data: args.checklistItems.map((item: string, idx: number) => ({
            routineId: routine.id,
            description: item,
            order: idx
          }))
        });
      }
      
      await notifyPusher('main-updates', 'new-routine', {
        title: routine.title,
        timestamp: new Date().toISOString()
      });
      
      return `
✅ **ROTINA CRIADA COM SUCESSO!**

📋 **Título:** ${routine.title}
⏰ **Frequência:** ${args.frequency || 'Diária'}
🏭 **Setor:** ${args.sector || user.setor || 'Geral'}
📝 **Checklist:** ${args.checklistItems?.length || 0} itens

A rotina já está ativa e você receberá lembretes para execução no horário programado.
      `;
    }

    // TOOL 7: Gerar Relatório de Equipe
    else if (toolName === 'get_team_report') {
      const teams = await prisma.team.findMany({
        where: args.teamName ? {
          name: { contains: args.teamName, mode: 'insensitive' }
        } : undefined,
        include: {
          members: true,
          actionPlans: {
            include: {
              who: true
            }
          }
        }
      });
      
      if (teams.length === 0) {
        return "📊 Nenhuma equipe encontrada no sistema.";
      }
      
      let report = "📊 **RELATÓRIO DE DESEMPENHO DAS EQUIPES**\n\n";
      
      for (const team of teams) {
        const totalActions = team.actionPlans.length;
        const completedActions = team.actionPlans.filter(a => a.status === 'CONCLUIDA').length;
        const inProgressActions = team.actionPlans.filter(a => a.status === 'EM_ANDAMENTO').length;
        const overdueActions = team.actionPlans.filter(a => a.when < new Date() && a.status !== 'CONCLUIDA').length;
        
        const completionRate = totalActions > 0 ? Math.round((completedActions / totalActions) * 100) : 0;
        
        let performanceEmoji = '🔴';
        if (completionRate >= 80) performanceEmoji = '🟢';
        else if (completionRate >= 50) performanceEmoji = '🟡';
        
        report += `**${team.name}** ${performanceEmoji}\n`;
        report += `├ 👥 Membros: ${team.members.length}\n`;
        report += `├ 📋 Total de Ações: ${totalActions}\n`;
        report += `├ ✅ Concluídas: ${completedActions}\n`;
        report += `├ 🔄 Em Andamento: ${inProgressActions}\n`;
        report += `├ ⚠️ Atrasadas: ${overdueActions}\n`;
        report += `└ 📈 Taxa de Conclusão: ${completionRate}%\n\n`;
      }
      
      return report;
    }

    // TOOL 8: Atribuir Ação a Equipe
    else if (toolName === 'assign_action_to_team') {
      const plan = await prisma.actionPlan.findFirst({
        where: {
          OR: [
            { code: { equals: args.actionCode, mode: 'insensitive' } },
            { id: args.actionCode }
          ]
        }
      });
      
      const team = await prisma.team.findFirst({
        where: {
          name: { contains: args.teamName, mode: 'insensitive' }
        }
      });
      
      if (!plan) return `❌ Ação "${args.actionCode}" não encontrada.`;
      if (!team) return `❌ Equipe "${args.teamName}" não encontrada.`;
      
      await prisma.actionPlan.update({
        where: { id: plan.id },
        data: { teamId: team.id }
      });
      
      await notifyPusher('main-updates', 'action-updated', {
        id: plan.id,
        teamId: team.id,
        code: plan.code
      });
      
      return `✅ Ação **${plan.code}** foi atribuída à equipe **${team.name}** com sucesso! A equipe toda agora pode visualizar e executar esta ação.`;
    }

    // TOOL 9: Editar Turno do Usuário
    else if (toolName === 'edit_user_shift') {
      const userToUpdate = await prisma.user.findFirst({
        where: {
          OR: [
            { id: args.userId || user.id },
            { name: { contains: args.userName || '', mode: 'insensitive' } }
          ]
        }
      });
      
      if (!userToUpdate) return `❌ Usuário não encontrado.`;
      
      await prisma.user.update({
        where: { id: userToUpdate.id },
        data: { shift: args.newShift }
      });
      
      await notifyPusher('main-updates', 'user-updated', {
        id: userToUpdate.id,
        shift: args.newShift
      });
      
      return `✅ Turno de **${userToUpdate.name}** atualizado para **${args.newShift}** com sucesso!`;
    }

    // TOOL 10: Gerar Imagem de Segurança
    else if (toolName === 'generate_safety_image') {
      const ai = getAI();
      if (!ai) return "❌ Serviço de IA não disponível no momento.";
      
      try {
        const imgResponse = await ai.models.generateImages({
          model: 'imagen-3.0-generate-001',
          prompt: `Professional industrial safety poster about: ${args.prompt}. Style: modern, corporate, highly professional, with safety warnings and clear visual hierarchy. Use safety colors (yellow, orange, red) and include icons for protection equipment. Brazilian Portuguese text if applicable.`,
          config: {
            numberOfImages: 1,
            outputMimeType: 'image/jpeg',
            aspectRatio: '1:1',
          },
        });
        
        if (imgResponse?.generatedImages?.[0]?.image?.imageBytes) {
          await sendPhotoBuffer(botToken, chatId, imgResponse.generatedImages[0].image.imageBytes, `🖼️ **Poster de Segurança Industrial**\n\nTema: ${args.prompt}`);
          return "Imagem gerada e enviada acima!";
        }
      } catch (err) {
        console.error('Image generation error:', err);
        return "⚠️ Não foi possível gerar a imagem agora, mas registrei sua solicitação para criarmos um plano de ação sobre este tema de segurança visual.";
      }
      
      return "⚠️ Falha na geração da imagem. Tente novamente com um prompt mais específico.";
    }

    // Tool não reconhecida
    else {
      return `ℹ️ A ferramenta "${toolName}" está em desenvolvimento. Por favor, use os comandos normais do menu ou me explique melhor o que precisa.`;
    }
    
  } catch (error) {
    console.error(`❌ Error executing tool ${toolName}:`, error);
    return `❌ Ocorreu um erro ao executar ${toolName}. Por favor, tente novamente ou use o /menu para acessar as opções disponíveis.`;
  }
}

// ============================================================
// FUNÇÃO PRINCIPAL: NLP E AGENTE INTELIGENTE
// ============================================================

async function handleNLPOrChitchat(
  botToken: string, 
  user: any, 
  text: string, 
  chatId: number, 
  telegramUserId: string, 
  dbUserName: string
) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!apiKey) {
    await sendMessagePlain(botToken, chatId, "⚠️ Serviço de IA não configurado. Por favor, contate o administrador.");
    return;
  }

  const ai = new GoogleGenAI({ apiKey });

  // Buscar histórico de conversa para contexto
  const conversationHistory = await getConversationHistory(telegramUserId, 10);
  
  // Buscar contexto operacional do usuário
  const userContext = await getUserOperationalContext(user.id);

  // System Instruction refinada para o agente de segurança
  const systemInstruction = `
Você é o **"BOTÃO DE SEGURANÇA"** - um Agente de IA especialista em Gestão de Segurança Industrial.

**SUA PERSONALIDADE:**
- Profissional, proativo e extremamente prestativo
- Focado em resultados práticos e segurança acima de tudo
- Comunicação clara, direta e em português do Brasil
- Usa emojis para facilitar a leitura, mas sem exageros
- Sempre pergunta se pode ajudar com mais alguma coisa

**SUA ESPECIALIDADE:**
- NRs (Normas Regulamentadoras): NR-12, NR-35, NR-33, NR-10
- DDS (Diálogo Diário de Segurança)
- APR (Análise Preliminar de Risco)
- 5W2H e Planos de Ação
- Gestão de Rotinas Operacionais

**REGRAS DE CONDUTA (IMPORTANTE - SIGA ESTRITAMENTE):**

1. **NUNCA INVENTE DADOS** - Se não sabe algo baseado no contexto fornecido, use a ferramenta adequada para buscar ou crie um plano de ação para investigar.

2. **USE AS FERRAMENTAS DISPONÍVEIS** - Você tem acesso a várias ferramentas (functions). SEMPRE as utilize quando a pergunta do usuário indicar uma ação possível.

3. **SEJA PROATIVO** - Analise o contexto do usuário fornecido abaixo. Se ele tem ações atrasadas, sugira resolvê-las. Se o DDS de hoje não foi feito, recomende realizar.

4. **PARA PERGUNTAS TÉCNICAS (NRs, DDS, APR)** - Use a ferramenta 'search_knowledge_base' para buscar informações na base de conhecimento.

5. **PARA AÇÕES OPERACIONAIS** (criar/atualizar planos, rotinas, etc.) - Use as ferramentas específicas SEMPRE que identificar a intenção.

6. **PARA CONVERSA CASUAL** ("bom dia", "obrigado", "tudo bem") - Responda educadamente e então direcione para ações operacionais.

7. **RESPOSTAS ESTRUTURADAS** - Use markdown para organizar informações: **negrito**, • bullets, e seções claras.

8. **LIMITE DE RESPOSTA** - Mantenha respostas entre 200-800 caracteres, a menos que seja um relatório detalhado.

**CONTEXTO DO USUÁRIO ATUAL (DADOS REAIS DO SISTEMA):**
${userContext}

**EXEMPLOS DE INTERAÇÃO IDEAL:**
- Usuário: "qual o status da minha ação?" → Use 'list_user_actions'
- Usuário: "cria um plano sobre fuga na escada" → Use 'create_action_plan' com o que foi dito
- Usuário: "o que diz a NR-12?" → Use 'search_knowledge_base' com query "NR-12"
- Usuário: "concluir ação 5W2H-123" → Use 'update_action_status'
- Usuário: "bom dia" → Responda "Bom dia! Como posso ajudar na segurança hoje?"

Lembre-se: você é um agente autônomo. Use as ferramentas SEMPRE que possível. Se não houver ferramenta adequada, responda com seu conhecimento técnico de segurança.
`;

  try {
    // Preparar o histórico para o Gemini
    const contents = [];
    
    // Adicionar histórico da conversa
    for (const msg of conversationHistory) {
      contents.push(msg);
    }
    
    // Adicionar mensagem atual do usuário
    contents.push({
      role: 'user',
      parts: [{ text: text }]
    });

    // Ferramentas disponíveis para o agente
    const tools: Tool[] = [
      {
        functionDeclarations: [
          {
            name: "get_action_status",
            description: "Obtém o status atual e detalhes de um plano de ação pelo código",
            parameters: {
              type: Type.OBJECT,
              properties: {
                actionCode: {
                  type: Type.STRING,
                  description: "Código único do plano de ação (ex: 5W2H-123 ou AP-2024-001)"
                }
              },
              required: ["actionCode"]
            }
          },
          {
            name: "create_action_plan",
            description: "Cria um novo plano de ação 5W2H no sistema",
            parameters: {
              type: Type.OBJECT,
              properties: {
                what: { type: Type.STRING, description: "O que precisa ser feito (título da ação)" },
                why: { type: Type.STRING, description: "Por que precisa ser feito (motivo/justificativa)" },
                where: { type: Type.STRING, description: "Onde será executado (local, setor, área)" },
                when: { type: Type.STRING, description: "Data de prazo no formato YYYY-MM-DD" },
                how: { type: Type.STRING, description: "Como será feito (metodologia, passos)" },
                priority: { type: Type.STRING, enum: ["baixa", "media", "alta", "urgente", "importante"], description: "Prioridade da ação" },
                whoName: { type: Type.STRING, description: "Nome do responsável (opcional, se não informado usa o usuário atual)" },
                budget: { type: Type.STRING, description: "Orçamento estimado" },
                risk: { type: Type.STRING, enum: ["baixo", "medio", "alto", "critical"], description: "Nível de risco" },
                category: { type: Type.STRING, description: "Categoria (Segurança, Manutenção, Operações, etc.)" }
              },
              required: ["what"]
            }
          },
          {
            name: "update_action_status",
            description: "Atualiza o status de um plano de ação existente",
            parameters: {
              type: Type.OBJECT,
              properties: {
                actionCode: { type: Type.STRING, description: "Código da ação" },
                newStatus: { type: Type.STRING, enum: ["aberta", "em_andamento", "concluida", "cancelada"], description: "Novo status" }
              },
              required: ["actionCode", "newStatus"]
            }
          },
          {
            name: "list_user_actions",
            description: "Lista os planos de ação do usuário atual com filtros opcionais",
            parameters: {
              type: Type.OBJECT,
              properties: {
                status: { type: Type.STRING, enum: ["pendente", "andamento", "concluida"], description: "Filtrar por status" }
              }
            }
          },
          {
            name: "search_knowledge_base",
            description: "Busca na base de conhecimento sobre NRs, DDS, APR e procedimentos de segurança",
            parameters: {
              type: Type.OBJECT,
              properties: {
                query: { type: Type.STRING, description: "Termo de busca (ex: 'NR-12', 'DDS', 'trabalho em altura')" }
              },
              required: ["query"]
            }
          },
          {
            name: "create_routine",
            description: "Cria uma nova rotina operacional com checklist",
            parameters: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: "Título da rotina" },
                description: { type: Type.STRING, description: "Descrição detalhada" },
                frequency: { type: Type.STRING, enum: ["diaria", "semanal", "mensal", "horaria"], description: "Frequência da rotina" },
                interval: { type: Type.NUMBER, description: "Intervalo multiplicador (ex: 2 para cada 2 dias/semanas)" },
                sector: { type: Type.STRING, description: "Setor responsável" },
                checklistItems: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Lista de itens do checklist" }
              },
              required: ["title"]
            }
          },
          {
            name: "get_team_report",
            description: "Gera relatório de desempenho das equipes",
            parameters: {
              type: Type.OBJECT,
              properties: {
                teamName: { type: Type.STRING, description: "Nome da equipe específica (opcional)" }
              }
            }
          },
          {
            name: "assign_action_to_team",
            description: "Atribui um plano de ação a uma equipe",
            parameters: {
              type: Type.OBJECT,
              properties: {
                actionCode: { type: Type.STRING, description: "Código da ação" },
                teamName: { type: Type.STRING, description: "Nome da equipe" }
              },
              required: ["actionCode", "teamName"]
            }
          },
          {
            name: "edit_user_shift",
            description: "Altera o turno de trabalho de um usuário",
            parameters: {
              type: Type.OBJECT,
              properties: {
                userName: { type: Type.STRING, description: "Nome do usuário" },
                newShift: { type: Type.STRING, description: "Novo turno (ADM, A, B, C, etc.)" }
              },
              required: ["newShift"]
            }
          },
          {
            name: "generate_safety_image",
            description: "Gera um poster de segurança industrial usando IA",
            parameters: {
              type: Type.OBJECT,
              properties: {
                prompt: { type: Type.STRING, description: "Descrição do tema de segurança" }
              },
              required: ["prompt"]
            }
          }
        ]
      }
    ];

    // Chamar o Gemini com o histórico e ferramentas
    const response = await ai.models.generateContent({
      model: 'gemini-2.0-flash-exp',
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
        temperature: 0.3,
        tools: tools,
        toolConfig: {
          functionCallingConfig: {
            mode: 'auto'
          }
        }
      }
    });

    // Processar function calls se houver
    if (response.functionCalls && response.functionCalls.length > 0) {
      let finalResponse = '';
      
      for (const toolCall of response.functionCalls) {
        const toolResult = await executeToolCall(toolCall, user, botToken, chatId, dbUserName, finalResponse);
        finalResponse += toolResult + '\n\n';
      }
      
      // Salvar no histórico
      await saveConversationHistory(telegramUserId, 'USER', text);
      await saveConversationHistory(telegramUserId, 'MODEL', finalResponse);
      
      await sendMessage(botToken, chatId, finalResponse.trim(), 'Markdown');
    } else {
      // Resposta textual direta da IA
      let aiText = response.text || "Entendi! Como posso ajudar você na segurança hoje?";
      
      // Limpar possíveis blocos de dados
      if (aiText.includes('[CHART_DATA:')) {
        aiText = aiText.replace(/\[CHART_DATA:[\s\S]*?\]/g, '');
      }
      
      // Salvar no histórico
      await saveConversationHistory(telegramUserId, 'USER', text);
      await saveConversationHistory(telegramUserId, 'MODEL', aiText);
      
      await sendMessage(botToken, chatId, aiText, 'Markdown');
    }
    
  } catch (error: any) {
    console.error('❌ Error in AI Agent:', error);
    await sendMessagePlain(botToken, chatId, "⚠️ Tive um problema para processar sua mensagem. Por favor, tente novamente ou use o /menu para acessar as opções do sistema.");
  }
}

// ============================================================
// FUNÇÕES DE SUPORTE (MENSAGENS, SESSÕES, ETC)
// ============================================================

async function sendMessagePlain(token: string, chatId: number, text: string) {
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text })
    });
  } catch (error) {
    console.error('Error sending plain message:', error);
  }
}

async function sendMessage(token: string, chatId: number, text: string, parseMode: string = 'Markdown') {
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode })
    });
  } catch (error) {
    console.error('Error sending message:', error);
  }
}

async function sendPhotoBuffer(token: string, chatId: number, base64Data: string, caption?: string) {
  try {
    const rawBase64 = base64Data.includes('base64,') ? base64Data.split('base64,')[1] : base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');
    const formData = new FormData();
    formData.append('chat_id', chatId.toString());
    formData.append('photo', new Blob([buffer], { type: 'image/jpeg' }), 'safety_poster.jpg');
    if (caption) {
      formData.append('caption', caption);
      formData.append('parse_mode', 'Markdown');
    }
    
    await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: 'POST',
      body: formData
    });
  } catch (err) {
    console.error('Error sending photo buffer:', err);
  }
}

async function getOrCreateUser(telegramId: string, customName: string) {
  let user = await prisma.user.findFirst({
    where: {
      OR: [
        { telegramId: telegramId },
        { telegramChatId: telegramId }
      ]
    }
  });

  if (!user) {
    console.log(`✨ Registering user ${customName} on system backend...`);
    const defaultOrg = await prisma.organization.findFirst();
    const defaultOrgId = defaultOrg?.id || null;

    user = await prisma.user.create({
      data: {
        telegramId: telegramId,
        telegramChatId: telegramId,
        name: customName,
        email: `${telegramId}@telegram.user`,
        role: Role.OPERADOR_I,
        shift: 'ADM',
        organizationId: defaultOrgId,
        points: 0,
        xp: 0
      }
    });
  }
  return user;
}

async function showMainMenu(botToken: string, chatId: number, userName: string) {
  const menu = `
🎯 **SISTEMA DE GESTÃO DE SEGURANÇA** 🎯

Olá **${userName}**! Como posso ajudar na segurança hoje?

**Comandos Rápidos (digite diretamente):**
• "criar ação" - Novo Plano 5W2H
• "meus planos" - Listar suas ações
• "status [código]" - Ver status de uma ação
• "concluir [código]" - Concluir uma ação
• "rotina" - Criar nova rotina
• "relatório equipes" - Ver desempenho
• "NR-12" - Consultar normas
• "DDS" - Sugestões de diálogos
• "APR" - Como fazer análise de risco

**Menu Completo:**
0️⃣ 🔑 Buscar/Atualizar Ação
1️⃣ 📋 Criar Rotina
2️⃣ 🚀 Criar Ação (5W2H)
3️⃣ 🔄 Atualizar Status
4️⃣ 👥 Cadastrar Membro
5️⃣ ℹ️ Minhas Informações
6️⃣ 📊 Relatórios e Estatísticas
7️⃣ 🔍 Busca Avançada
8️⃣ ✏️ Editar (Ação/Rotina)
9️⃣ 🕐 Editar meu Turno
🔟 📅 Eventos

💡 **Dica:** Você pode conversar normalmente comigo! Exemplo: "cria uma ação urgente sobre a escada do setor A"
_Cancele qualquer operação com_ /cancelar
`;
  await sendMessage(botToken, chatId, menu, 'Markdown');
}

async function showUserInfo(botToken: string, chatId: number, telegramUserId: string, userName: string) {
  try {
    const user = await prisma.user.findFirst({
      where: { telegramId: telegramUserId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        badgeNumber: true,
        setor: true,
        shift: true,
        admissionDate: true,
        points: true,
        xp: true
      }
    });

    if (!user) {
      await sendMessagePlain(botToken, chatId, "⚠️ Registro de usuário não localizado.");
      return;
    }

    const planStats = await prisma.actionPlan.groupBy({
      by: ['status'],
      where: { whoId: user.id },
      _count: { id: true }
    });

    let total = 0;
    let completed = 0;
    let inProgress = 0;
    let open = 0;
    
    planStats.forEach(s => {
      total += s._count.id;
      if (s.status === 'CONCLUIDA') completed = s._count.id;
      else if (s.status === 'EM_ANDAMENTO') inProgress = s._count.id;
      else if (s.status === 'ABERTA') open = s._count.id;
    });

    const completionRate = total > 0 ? Math.floor((completed / total) * 100) : 0;

    // Calcular nível baseado em XP
    let level = 1;
    let nextLevelXP = 100;
    if (user.xp >= 500) level = 5;
    else if (user.xp >= 300) level = 4;
    else if (user.xp >= 150) level = 3;
    else if (user.xp >= 50) level = 2;
    
    const xpToNext = level === 5 ? 0 : level === 4 ? 500 - user.xp : level === 3 ? 300 - user.xp : level === 2 ? 150 - user.xp : 50 - user.xp;

    const summary = `
═══════════════════════════════
       **MINHAS INFORMAÇÕES**
═══════════════════════════════

👤 **Nome:** ${user.name}
📧 **E-mail:** ${user.email}
👔 **Cargo:** ${user.role}
🆔 **Crachá:** ${user.badgeNumber || 'Não cadastrado'}
🏭 **Setor:** ${user.setor || 'Não definido'}
🕐 **Turno:** ${user.shift || 'ADM'}

🏆 **Gamificação:**
• Nível: ${level} ${level === 5 ? '🏅 MÁXIMO' : '⭐'}
• XP: ${user.xp || 0} / ${level === 5 ? 'MAX' : level === 4 ? 500 : level === 3 ? 300 : level === 2 ? 150 : 50}
• Pontos: ${user.points || 0} PTS

📊 **Estatísticas Operacionais:**
• Total de Planos: ${total}
• Concluídos: ${completed} (${completionRate}%)
• Em Andamento: ${inProgress}
• Em Aberto: ${open}

💡 **Dica:** Complete ações para ganhar pontos e subir de nível!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
_Para voltar ao Menu, envie_ /menu
`;
    await sendMessage(botToken, chatId, summary, 'Markdown');
  } catch (err) {
    console.error('Error fetching user info:', err);
    await sendMessagePlain(botToken, chatId, "Erro ao carregar suas informações.");
  }
}

// ============================================================
// HANDLER PRINCIPAL DO WEBHOOK
// ============================================================

export async function POST(req: Request) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN not configured.' }, { status: 500 });
    }

    // Parse payload
    let body;
    try {
      const textRaw = await req.text();
      if (!textRaw) return NextResponse.json({ ok: true });
      body = JSON.parse(textRaw);
      console.log('📨 Webhook received:', JSON.stringify(body).substring(0, 300));
    } catch (e: any) {
      console.error('❌ JSON parse error:', e.message);
      return NextResponse.json({ ok: true });
    }

    // Handle callback queries (buttons)
    if (body.callback_query) {
      console.log('🔘 Button callback:', body.callback_query.data);
      await handleNotificationCallback(body.callback_query, botToken);
      return NextResponse.json({ ok: true });
    }

    const message = body.message;
    if (!message) return NextResponse.json({ ok: true });

    const chatId = message.chat.id;
    const telegramUserId = message.from?.id?.toString() || chatId.toString();
    let text = message.text;

    // Handle voice messages
    if (!text && message.voice) {
      await sendMessagePlain(botToken, chatId, "🎤 Recebi seu áudio! Estou transcrevendo...");
      const transcribed = await transcribeAudio(message.voice.file_id, botToken);
      if (transcribed) {
        text = transcribed;
        await sendMessage(botToken, chatId, `🎤 *Transcrição:* "${transcribed}"\n\nProcessando...`, 'Markdown');
      } else {
        await sendMessagePlain(botToken, chatId, "⚠️ Não consegui transcrever o áudio. Por favor, envie por texto.");
        return NextResponse.json({ ok: true });
      }
    }

    if (!text) return NextResponse.json({ ok: true });

    // Get or create user
    const user = await getOrCreateUser(telegramUserId, message.from?.first_name || 'Operador');
    const dbUserName = user.name || user.firstName || 'Operador';

    // Handle commands
    if (text.startsWith('/')) {
      const cmd = text.toLowerCase().trim();
      
      if (cmd === '/start' || cmd === '/menu') {
        await clearConversationHistory(telegramUserId);
        await showMainMenu(botToken, chatId, dbUserName);
        return NextResponse.json({ ok: true });
      }
      
      if (cmd === '/cancelar' || cmd === '/cancel') {
        await clearConversationHistory(telegramUserId);
        await sendMessage(botToken, chatId, "❌ *Operação cancelada.* Voltando ao menu principal...", 'Markdown');
        await showMainMenu(botToken, chatId, dbUserName);
        return NextResponse.json({ ok: true });
      }
      
      if (cmd === '/limpar' || cmd === '/clear') {
        await clearConversationHistory(telegramUserId);
        await sendMessage(botToken, chatId, "🧹 *Histórico de conversa limpo!* Como posso ajudar?", 'Markdown');
        return NextResponse.json({ ok: true });
      }
    }

    // Atalhos rápidos (texto livre)
    const lowerText = text.toLowerCase().trim();
    
    if (lowerText === 'meus planos' || lowerText === 'minhas ações') {
      const actions = await prisma.actionPlan.findMany({
        where: { whoId: user.id },
        orderBy: { when: 'asc' },
        take: 10,
        select: { code: true, what: true, status: true, when: true }
      });
      
      if (actions.length === 0) {
        await sendMessage(botToken, chatId, "📋 Você não possui nenhum plano de ação. Digite 'criar ação' para começar!", 'Markdown');
      } else {
        let response = "📋 **SEUS PLANOS DE AÇÃO**\n\n";
        actions.forEach((a, i) => {
          const icon = a.status === 'CONCLUIDA' ? '✅' : a.status === 'EM_ANDAMENTO' ? '🔄' : '⏳';
          response += `${i + 1}. ${icon} *${a.code}* - ${a.what.substring(0, 50)}\n`;
          response += `   Status: ${a.status} | Prazo: ${a.when.toLocaleDateString('pt-BR')}\n\n`;
        });
        await sendMessage(botToken, chatId, response, 'Markdown');
      }
      return NextResponse.json({ ok: true });
    }
    
    if (lowerText.startsWith('status ')) {
      const code = lowerText.replace('status ', '').trim().toUpperCase();
      const plan = await prisma.actionPlan.findFirst({
        where: { code },
        select: { code: true, what: true, status: true, when: true, priority: true }
      });
      
      if (plan) {
        const isOverdue = plan.when < new Date() && plan.status !== 'CONCLUIDA';
        const response = `📊 **Status da Ação ${plan.code}**\n\n• Título: ${plan.what}\n• Status: ${plan.status}${isOverdue ? ' ⚠️ ATRASADA' : ''}\n• Prioridade: ${plan.priority || 'Média'}\n• Prazo: ${plan.when.toLocaleDateString('pt-BR')}`;
        await sendMessage(botToken, chatId, response, 'Markdown');
      } else {
        await sendMessage(botToken, chatId, `❌ Ação com código ${code} não encontrada.`, 'Markdown');
      }
      return NextResponse.json({ ok: true });
    }
    
    if (lowerText.startsWith('concluir ')) {
      const code = lowerText.replace('concluir ', '').trim().toUpperCase();
      const plan = await prisma.actionPlan.findFirst({
        where: { code }
      });
      
      if (plan) {
        await prisma.actionPlan.update({
          where: { id: plan.id },
          data: { status: Status.CONCLUIDA, completedAt: new Date() }
        });
        await creditActionPoints(plan.id);
        await sendMessage(botToken, chatId, `✅ Ação ${code} concluída com sucesso! 🏆 Você ganhou pontos!`, 'Markdown');
      } else {
        await sendMessage(botToken, chatId, `❌ Ação ${code} não encontrada.`, 'Markdown');
      }
      return NextResponse.json({ ok: true });
    }

    // PARA TODAS AS OUTRAS MENSAGENS - USAR O AGENTE INTELIGENTE
    await handleNLPOrChitchat(botToken, user, text, chatId, telegramUserId, dbUserName);
    return NextResponse.json({ ok: true });

  } catch (error: any) {
    console.error('❌ Critical webhook error:', error);
    return NextResponse.json({ error: error.message }, { status: 200 });
  }
}

// ============================================================
// FUNÇÕES DE CALLBACK E NOTIFICAÇÕES
// ============================================================

async function handleNotificationCallback(callbackQuery: any, botToken: string) {
  const chatId = callbackQuery.message.chat.id;
  const messageId = callbackQuery.message.message_id;
  const dataString = callbackQuery.data;

  await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQuery.id })
  }).catch(() => {});

  const [act, id] = dataString.split('_');

  if (act === 'complete') {
    const routine = await prisma.routine.findUnique({
      where: { id },
      include: { responsibleUser: true }
    });

    if (routine) {
      await prisma.routineExecution.create({
        data: {
          routineId: routine.id,
          userId: routine.responsibleId,
          status: 'CONCLUIDA',
          notes: 'Confirmado via Telegram'
        }
      });

      let nextExec = new Date();
      const factor = routine.interval || 1;
      if (routine.frequency === Frequency.HOURLY) nextExec.setHours(nextExec.getHours() + factor);
      else if (routine.frequency === Frequency.WEEKLY) nextExec.setDate(nextExec.getDate() + 7 * factor);
      else if (routine.frequency === Frequency.MONTHLY) nextExec.setMonth(nextExec.getMonth() + factor);
      else nextExec.setDate(nextExec.getDate() + factor);

      await prisma.routine.update({
        where: { id: routine.id },
        data: { nextExecutionAt: nextExec, lastNotifiedAt: null }
      });

      await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text: `✅ Rotina "${routine.title}" concluída! Próxima execução: ${nextExec.toLocaleString('pt-BR')}`,
          parse_mode: 'Markdown'
        })
      });
    }
  }
}

// ============================================================
// OPTIONS CORS
// ============================================================

export async function OPTIONS() {
  return new Response('ok', { headers: corsHeaders });
}
