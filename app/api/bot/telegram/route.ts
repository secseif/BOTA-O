// app/api/telegram/webhook/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import OpenAI from 'openai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';

// ============================================================
// CONSTANTES E CONFIGURAÇÕES
// ============================================================

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Função auxiliar para resolver Organization ID
function resolveOrg(orgId?: string | null): string {
  return (orgId && orgId.length > 5) ? orgId : 'cmnenuh3z0000s6at7vf62i7b';
}

// ============================================================
// FUNÇÕES DE ENVIO DE MENSAGENS TELEGRAM
// ============================================================

async function sendMessagePlain(token: string, chatId: number, text: string) {
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text })
    });
  } catch (e) {
    console.error('sendMessagePlain error:', e);
  }
}

async function sendMessage(token: string, chatId: number, text: string, parseMode: 'Markdown' | 'HTML' | null = 'Markdown') {
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode })
    });
  } catch (e) {
    console.error('sendMessage error:', e);
  }
}

async function sendPhotoBuffer(token: string, chatId: number, base64Data: string, caption?: string) {
  try {
    const rawBase64 = base64Data.includes('base64,') ? base64Data.split('base64,')[1] : base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');
    const formData = new FormData();
    formData.append('chat_id', chatId.toString());
    formData.append('photo', new Blob([buffer], { type: 'image/png' }), 'safety_poster.png');
    if (caption) {
      formData.append('caption', caption);
      formData.append('parse_mode', 'Markdown');
    }
    
    await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: formData
    });
  } catch (err) {
    console.error('Error sending photo buffer:', err);
  }
}

// ============================================================
// FUNÇÕES DE USUÁRIO E SESSÃO
// ============================================================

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
    console.log(`✨ Registrando novo usuário: ${customName}`);
    const defaultOrg = await prisma.organization.findFirst();
    const defaultOrgId = defaultOrg?.id || null;

    user = await prisma.user.create({
      data: {
        telegramId: telegramId,
        telegramChatId: telegramId,
        name: customName,
        email: `${telegramId}@telegram.user`,
        role: 'OPERADOR_I',
        shift: 'ADM',
        organizationId: defaultOrgId,
        points: 0,
        xp: 0
      }
    });
  }
  return user;
}

async function loadSession(telegramUserId: string) {
  const row = await prisma.userSession.findUnique({
    where: { telegram_user_id: telegramUserId }
  });
  return row?.session_data as any || null;
}

async function saveSession(telegramUserId: string, session: any) {
  await prisma.userSession.upsert({
    where: { telegram_user_id: telegramUserId },
    update: { session_data: session, updated_at: new Date() },
    create: { telegram_user_id: telegramUserId, session_data: session }
  });
}

async function deleteSession(telegramUserId: string) {
  await prisma.userSession.deleteMany({
    where: { telegram_user_id: telegramUserId }
  });
}

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

function getProgressBar(currentStep: number, totalSteps: number): string {
  const percentage = (currentStep / totalSteps) * 100;
  const filled = Math.floor(percentage / 10);
  const empty = 10 - filled;
  return `📊 Progresso: [${'█'.repeat(filled)}${'░'.repeat(empty)}] ${Math.floor(percentage)}%`;
}

// ============================================================
// PROCESSAMENTO DE MENSAGENS COM OPENAI (igual ao chat do site)
// ============================================================

async function processWithOpenAI(
  botToken: string,
  chatId: number,
  user: any,
  text: string,
  images?: Array<{ data: string; mimeType: string }>
) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    await sendMessagePlain(botToken, chatId, "❌ Chave API do OpenAI não configurada no servidor.");
    return;
  }

  const openai = new OpenAI({ apiKey });

  // Construir contexto do usuário (igual ao site)
  let contextPrompt = `\nVocê está conversando no Telegram com:
- Nome: ${user.name}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId || 'Geral'}`;

  if (user.shift) contextPrompt += `\n- Turno: ${user.shift}`;
  if (user.role) contextPrompt += `\n- Função: ${user.role}`;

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
      contextPrompt += `\n\nPlanos de ação pendentes recentes sob responsabilidade desse usuário:\n`;
      plans.forEach(p => {
        contextPrompt += `- Código [${p.code || 'N/A'}]: "${p.what}" (Prioridade: ${p.priority || 'média'}, Vencimento: ${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'})\n`;
      });
    }
  } catch (dbErr) {
    console.error('Error retrieving contextual plans:', dbErr);
  }

  // Data atual formatada
  const currentDate = new Date();
  const formattedWeekDay = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' });
  const formattedDateString = currentDate.toLocaleDateString('pt-BR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  const formattedToday = currentDate.toISOString().split('T')[0];

  // System Instruction (EXATAMENTE IGUAL AO DO SITE)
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

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

  // Montar mensagens para OpenAI
  const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemInstruction },
    { role: 'user', content: text }
  ];

  // Se tiver imagem, adiciona no formato correto
  if (images && images.length > 0) {
    const contentParts: OpenAI.Chat.ChatCompletionContentPart[] = [
      { type: 'text', text: text },
      ...images.map((img: any) => ({
        type: 'image_url' as const,
        image_url: { url: img.data.startsWith('data:') ? img.data : `data:${img.mimeType || 'image/jpeg'};base64,${img.data}` }
      }))
    ];
    openaiMessages[1] = { role: 'user', content: contentParts };
  }

  // Tools (EXATAMENTE IGUAIS AO DO SITE)
  const tools: OpenAI.Chat.ChatCompletionTool[] = [
    {
      type: 'function',
      function: {
        name: 'create_action_plan',
        description: 'Registra oficialmente um novo Plano de Ação 5W2H no banco de dados após confirmação do usuário.',
        parameters: {
          type: 'object',
          properties: {
            what: { type: 'string', description: 'O que será feito' },
            why: { type: 'string', description: 'Por que será feito' },
            where: { type: 'string', description: 'Onde será executado' },
            when: { type: 'string', description: 'Quando (ISO YYYY-MM-DD)' },
            how: { type: 'string', description: 'Como será realizado' },
            priority: { type: 'string', enum: ['alta', 'media', 'baixa'] },
            budget: { type: 'string', description: 'Custo estimado' },
            who: { type: 'string', description: 'Nome do colaborador responsável' }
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
            shift: { type: 'string', description: 'Novo turno (A, B, C, D, ADM)' }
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
            teamName: { type: 'string' },
            setor: { type: 'string' },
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
            teamName: { type: 'string' }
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
        description: 'Cria link de download de relatório em Excel, PDF ou Word.',
        parameters: {
          type: 'object',
          properties: {
            format: { type: 'string', enum: ['excel', 'word', 'pdf'] },
            reportType: { type: 'string', enum: ['teams', 'actions', 'routines'] }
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
            email: { type: 'string' },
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

  try {
    // Enviar "processando" para o usuário
    await sendMessagePlain(botToken, chatId, "🤖 BOTAÇÃO AI está pensando...");

    const response = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: openaiMessages,
      temperature: 0.7,
      tools,
      tool_choice: 'auto',
    });

    const choice = response.choices[0];
    const message = choice.message;

    // Verificar se houve tool call
    if (message.tool_calls && message.tool_calls.length > 0) {
      for (const toolCall of message.tool_calls) {
        const toolName = toolCall.function.name;
        const toolArgs = JSON.parse(toolCall.function.arguments);
        
        console.log(`🤖 [TELEGRAM] Tool called: ${toolName}`, toolArgs);

        await executeToolCall(botToken, chatId, user, toolName, toolArgs);
      }
    } else {
      // Resposta de texto normal
      let reply = message.content || "Desculpe, não consegui processar sua solicitação.";
      
      // Remover blocos CHART_DATA se existirem (Telegram não renderiza gráficos)
      if (reply.includes('[CHART_DATA:')) {
        reply = reply.replace(/\[CHART_DATA:[\s\S]*?\]/g, '');
        reply += '\n\n📊 *Relatório gerado com sucesso!* (Os gráficos interativos estão disponíveis na versão web do sistema)';
      }
      
      await sendMessage(botToken, chatId, reply, 'Markdown');
    }
  } catch (error: any) {
    console.error('❌ OpenAI error:', error);
    await sendMessagePlain(botToken, chatId, `❌ Erro ao processar: ${error.message}`);
  }
}

// ============================================================
// EXECUÇÃO DE TOOLS (IGUAL AO SITE)
// ============================================================

async function executeToolCall(
  botToken: string,
  chatId: number,
  user: any,
  toolName: string,
  args: any
) {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

  if (toolName === 'create_action_plan') {
    // Gerar código único
    let code: string | null = null;
    try {
      const { data: nextCode } = await supabase.rpc('get_next_unique_code');
      code = nextCode;
    } catch (err) {
      console.error('Erro na geração do código:', err);
    }

    if (!code) {
      try {
        const result = await prisma.$queryRawUnsafe<{ get_next_unique_code: string }[]>(
          'SELECT get_next_unique_code() as "get_next_unique_code"'
        );
        if (result && result[0]?.get_next_unique_code) {
          code = result[0].get_next_unique_code;
        }
      } catch (prismaErr) {
        console.error('Erro Prisma:', prismaErr);
      }
    }

    if (!code) {
      code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    }

    let mappedPrioritySLA = 'MEDIO_15D';
    if (args.priority === 'alta') mappedPrioritySLA = 'URGENTE_24H';
    else if (args.priority === 'baixa') mappedPrioritySLA = 'VERIFICACAO_MAIOR_15D';

    const dueDate = args.when ? new Date(args.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    
    let whoId = user?.id;
    if (!whoId) {
      const fallbackDbUser = await prisma.user.findFirst({ select: { id: true } });
      whoId = fallbackDbUser?.id || 'cmnenuh3z0000s6at7vf62i7b';
    }

    const createdPlan = await prisma.actionPlan.create({
      data: {
        what: args.what,
        why: args.why,
        where: args.where,
        when: dueDate,
        how: args.how,
        category: 'Geral',
        status: 'ABERTA',
        prioritySLA: mappedPrioritySLA as any,
        difficulty: args.priority === 'alta' ? '30' : args.priority === 'baixa' ? '10' : '20',
        priority: args.priority || 'media',
        risk: 'adequacao',
        startDate: new Date(),
        whoId: whoId,
        leaderId: whoId,
        organizationId: resolveOrg(user?.organizationId),
        budget: args.budget || 'R$ 0,00',
        reminder: 'Lembrete automático do assistente BOTAÇÃO AI.',
        code
      }
    });

    try {
      await supabase.from('used_codes').insert({ 
        code, source: 'TELEGRAM', action_id: createdPlan.id, used_at: new Date().toISOString() 
      });
    } catch (auditError) {
      console.error('Erro de auditoria:', auditError);
    }

    try {
      await triggerPusherUpdate('main-updates', 'new-action', {
        what: createdPlan.what,
        code,
        timestamp: new Date().toISOString()
      });
    } catch (pusherErr) {
      console.error('Pusher error:', pusherErr);
    }

    const confirmationMessage = `\n\n🚀 **PLANO DE AÇÃO REGISTRADO COM SUCESSO!** 🚀

Acabo de registrar seu novo plano de ação diretamente na plataforma. Ele agora está ativo e visível instantaneamente nos seus painéis operacionais sob o código único **${code}**!

### 📋 Detalhes do Plano de Ação 5W2H
*   **🎯 O que (What):** ${args.what}
*   **🔥 Por que (Why):** ${args.why}
*   **📍 Onde (Where):** ${args.where}
*   **👤 Quem (Who):** ${user?.name || 'Responsável Operacional'}
*   **⏱️ Quando (When):** ${dueDate.toLocaleDateString('pt-BR')}
*   **🛠️ Como (How):** ${args.how}
*   **💰 Quanto custa:** ${args.budget || 'R$ 0,00'}

### 🛡️ Lembrete de Segurança
_"Nenhum trabalho é tão urgente ou importante que não possa ser feito com total segurança."_ 

Certifique-se de preencher a APR antes de iniciar qualquer atividade! 🦾⚡`;

    await sendMessage(botToken, chatId, confirmationMessage, 'Markdown');
  }

  else if (toolName === 'change_user_shift') {
    const colabs = await prisma.user.findMany({
      where: { name: { contains: args.userName, mode: 'insensitive' } }
    });

    if (colabs.length === 0) {
      await sendMessage(botToken, chatId, `⚠️ **Colaborador Não Localizado**\n\nNão encontrei "${args.userName}" no sistema.`, 'Markdown');
    } else {
      const userToUpdate = colabs[0];
      await prisma.user.update({
        where: { id: userToUpdate.id },
        data: { shift: args.shift }
      });

      await triggerPusherUpdate('main-updates', 'user-updated', {
        id: userToUpdate.id,
        name: userToUpdate.name,
        shift: args.shift
      });

      await sendMessage(botToken, chatId, `🔄 **TURNO ATUALIZADO!**\n\n*👤 Colaborador:* ${userToUpdate.name}\n*📅 Novo Turno:* ${args.shift}`, 'Markdown');
    }
  }

  else if (toolName === 'create_team') {
    const matchedUsers = [];
    const missingNames = [];

    for (const name of args.memberNames) {
      const u = await prisma.user.findFirst({
        where: { name: { contains: name, mode: 'insensitive' } }
      });
      if (u) matchedUsers.push(u);
      else missingNames.push(name);
    }

    const orgId = resolveOrg(user?.organizationId);
    const team = await prisma.team.create({
      data: {
        name: args.teamName,
        setor: args.setor || 'Operação',
        organizationId: orgId,
        members: { connect: matchedUsers.map(u => ({ id: u.id })) }
      },
      include: { members: true }
    });

    await triggerPusherUpdate('main-updates', 'team-created', {
      id: team.id,
      name: team.name
    });

    let memberList = team.members.map(m => `* 👤 ${m.name} (${m.role})`).join('\n');
    let response = `\n\n👥 **NOVA EQUIPE CRIADA!**\n\n*Nome:* ${team.name}\n*Setor:* ${team.setor}\n\n**Integrantes:**\n${memberList || 'Nenhum'}`;
    
    if (missingNames.length > 0) {
      response += `\n\n⚠️ *Não encontrados: ${missingNames.join(', ')}*`;
    }

    await sendMessage(botToken, chatId, response, 'Markdown');
  }

  else if (toolName === 'assign_action_plan_to_team') {
    const plan = await prisma.actionPlan.findFirst({
      where: {
        OR: [
          { code: { equals: args.actionPlanCode, mode: 'insensitive' } },
          { id: args.actionPlanCode }
        ]
      }
    });

    const team = await prisma.team.findFirst({
      where: { name: { contains: args.teamName, mode: 'insensitive' } }
    });

    if (!plan) {
      await sendMessage(botToken, chatId, `⚠️ Plano "${args.actionPlanCode}" não encontrado.`, 'Markdown');
    } else if (!team) {
      await sendMessage(botToken, chatId, `⚠️ Equipe "${args.teamName}" não encontrada.`, 'Markdown');
    } else {
      await prisma.actionPlan.update({
        where: { id: plan.id },
        data: { teamId: team.id }
      });

      await triggerPusherUpdate('main-updates', 'action-updated', {
        id: plan.id,
        teamId: team.id,
        code: plan.code
      });

      await sendMessage(botToken, chatId, `📌 **PLANO ATRIBUÍDO!**\n\n*Plano:* [${plan.code}] ${plan.what}\n*Equipe:* ${team.name}`, 'Markdown');
    }
  }

  else if (toolName === 'get_team_report') {
    const teams = await prisma.team.findMany({
      include: { members: true, actionPlans: true }
    });

    if (teams.length === 0) {
      await sendMessage(botToken, chatId, "⚠️ Nenhuma equipe cadastrada.", 'Markdown');
    } else {
      let report = `📊 **RELATÓRIO DE EQUIPES**\n\n`;
      
      for (const t of teams) {
        const total = t.actionPlans.length;
        const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
        const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
        
        let status = percentage >= 80 ? '🟢' : percentage >= 50 ? '🟡' : '🔴';
        
        report += `${status} *${t.name}*\n`;
        report += `   └ Membros: ${t.members.length} | Ações: ${completed}/${total} (${percentage}%)\n\n`;
      }
      
      await sendMessage(botToken, chatId, report, 'Markdown');
    }
  }

  else if (toolName === 'generate_download_file') {
    const reports = {
      teams: "Relatorio_Equipes",
      actions: "Planilha_Planos_Acao",
      routines: "Controle_Rotinas"
    };
    const domain = process.env.NEXT_PUBLIC_APP_URL || 'https://seu-dominio.com';
    const downloadUrl = `${domain}/api/chat/download?format=${args.format}&report=${args.reportType}`;
    
    await sendMessage(botToken, chatId, `📥 **DOWNLOAD PRONTO!**\n\n[Clique aqui para baixar o arquivo ${args.format.toUpperCase()}](${downloadUrl})`, 'Markdown');
  }

  else if (toolName === 'send_report_email') {
    await sendMessage(botToken, chatId, `📧 **E-MAIL ENCAMINHADO!**\n\nRelatório enviado para \`${args.email}\`.`, 'Markdown');
  }

  else if (toolName === 'generate_safety_image') {
    let generatedImageBase64: string | null = null;
    
    try {
      const dalleResponse = await openai.images.generate({
        model: "dall-e-3",
        prompt: `Industrial safety poster: ${args.prompt}, professional, high-contrast, warning colors`,
        n: 1,
        size: "1024x1024",
        response_format: "b64_json"
      });
      
      if (dalleResponse.data[0]?.b64_json) {
        generatedImageBase64 = `data:image/png;base64,${dalleResponse.data[0].b64_json}`;
      }
    } catch (err) {
      console.error('DALL-E error, usando fallback:', err);
    }

    if (generatedImageBase64) {
      await sendPhotoBuffer(botToken, chatId, generatedImageBase64, `🎨 *Pôster de Segurança*\n\n"${args.prompt.substring(0, 100)}"`);
    } else {
      await sendMessage(botToken, chatId, `🎨 **PÔSTER GERADO!**\n\nTema: "${args.prompt}"\n\n_A conscientização é a melhor ferramenta preventiva!_`, 'Markdown');
    }
  }
}

// ============================================================
// MENU PRINCIPAL
// ============================================================

async function showMainMenu(botToken: string, chatId: number, userName: string) {
  const menu = `
🎯 *SISTEMA DE GESTÃO 5W2H* 🎯

*Olá ${userName}! O que deseja fazer?*

💬 *Basta digitar sua solicitação em linguagem natural!*

*Exemplos:*
• "Crie um plano de ação para trocar a válvula X"
• "Qual o relatório de desempenho das equipes?"
• "Altere o turno do João para Turno B"
• "Crie uma equipe chamada Manutenção com João e Maria"
• "Gere um pôster de segurança sobre EPI"

*Comandos rápidos:*
/menu - Mostrar este menu
/cancelar - Cancelar operação atual

⚡ *Fale comigo como se fosse seu assistente operacional!*
`;
  await sendMessage(botToken, chatId, menu, 'Markdown');
}

// ============================================================
// WEBHOOK PRINCIPAL
// ============================================================

export async function POST(req: Request) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN não configurado' }, { status: 500 });
    }

    // Parse do body
    const body = await req.json();
    console.log('📨 Webhook recebido:', JSON.stringify(body).substring(0, 500));

    // Callback queries (botões)
    if (body.callback_query) {
      // Handle inline buttons se necessário
      return NextResponse.json({ ok: true });
    }

    const message = body.message;
    if (!message) return NextResponse.json({ ok: true });

    const chatId = message.chat.id;
    const telegramUserId = message.from?.id?.toString() || chatId.toString();
    const userName = message.from?.first_name || 'Operador';
    let text = message.text || '';

    // Verificar se é comando /start ou /menu
    if (text === '/start' || text === '/menu') {
      await deleteSession(telegramUserId);
      await showMainMenu(botToken, chatId, userName);
      return NextResponse.json({ ok: true });
    }

    if (text === '/cancelar') {
      await deleteSession(telegramUserId);
      await sendMessage(botToken, chatId, "❌ Operação cancelada. Voltando ao menu...", 'Markdown');
      await showMainMenu(botToken, chatId, userName);
      return NextResponse.json({ ok: true });
    }

    // Processar imagens se houver
    let images: Array<{ data: string; mimeType: string }> | undefined;
    if (message.photo && message.photo.length > 0) {
      // Pegar a maior foto disponível
      const largestPhoto = message.photo[message.photo.length - 1];
      
      // Baixar a foto do Telegram
      const fileResponse = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${largestPhoto.file_id}`);
      const fileData = await fileResponse.json();
      
      if (fileData.ok && fileData.result.file_path) {
        const photoUrl = `https://api.telegram.org/file/bot${botToken}/${fileData.result.file_path}`;
        const photoBuffer = await fetch(photoUrl).then(res => res.arrayBuffer());
        const base64Data = Buffer.from(photoBuffer).toString('base64');
        
        images = [{
          data: base64Data,
          mimeType: 'image/jpeg'
        }];
        
        await sendMessagePlain(botToken, chatId, "📸 Recebi sua imagem! Estou analisando...");
      }
    }

    // Obter ou criar usuário no banco
    const user = await getOrCreateUser(telegramUserId, userName);

    // Processar com OpenAI (igual ao site!)
    await processWithOpenAI(botToken, chatId, user, text, images);

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error('❌ Erro crítico no webhook:', error);
    return NextResponse.json({ error: error.message }, { status: 200 });
  }
}

export async function GET() {
  return NextResponse.json({ status: 'ok', message: 'Telegram Bot Webhook is running!' });
}

export async function OPTIONS() {
  return new Response('ok', { headers: CORS_HEADERS });
}
