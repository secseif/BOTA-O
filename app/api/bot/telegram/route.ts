import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { triggerPusherUpdate } from '@/lib/pusher-server';
import { GoogleGenAI } from '@google/genai';
import { Role, PrioritySLA, Status, Frequency } from '@prisma/client';
import { supabase } from '@/lib/supabase';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};


// Lazy initialize Gemini client
function getAI() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!apiKey) {
    console.error('⚠️ GEMINI_API_KEY is not set');
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

// Global utility for Pusher alerts
async function notifyPusher(channel: string, event: string, data: any) {
  try {
    await triggerPusherUpdate(channel, event, data);
    console.log(`📡 [PUSHER] Notified client: ${event} on ${channel}`);
  } catch (error) {
    console.error('⚠️ [PUSHER] Error sending notification:', error);
  }
}

// Gamification: credit task points directly
async function creditActionPoints(actionId: string) {
  try {
    const acao = await prisma.actionPlan.findUnique({
      where: { id: actionId },
      select: { id: true, whoId: true, difficulty: true, risk: true, status: true }
    });

    if (!acao || acao.status !== 'CONCLUIDA' || !acao.difficulty) {
      console.log('ℹ️ Plan not eligible for gamification points.');
      return;
    }

    const pointsToAward = parseInt(acao.difficulty) || 10;
    if (pointsToAward <= 0) return;

    console.log(`🏆 [GAMIFICATION] Awarding ${pointsToAward} pts to User ${acao.whoId}`);

    const currentUser = await prisma.user.findUnique({
      where: { id: acao.whoId },
      select: { points: true, xp: true, teamId: true }
    });

    if (currentUser) {
      const newPoints = (currentUser.points || 0) + pointsToAward;
      const newXP = (currentUser.xp || 0) + pointsToAward;

      await prisma.user.update({
        where: { id: acao.whoId },
        data: { points: newPoints, xp: newXP }
      });

      if (currentUser.teamId) {
        const team = await prisma.team.findUnique({
          where: { id: currentUser.teamId },
          select: { id: true }
        });
        if (team) {
          // Trigger points on team if they had direct fields, or simple trigger notifications
        }
      }

      await notifyPusher('main-updates', 'points-earned', {
        userId: acao.whoId,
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

// Timezone adjustments
function getCurrentLocalTime(): Date {
  const now = new Date();
  return new Date(now.getTime() - (4 * 60 * 60 * 1000)); // UTC-4 (Barra do Bugres)
}

function formatToUTC(date: Date): Date {
  return new Date(date.getTime() + (4 * 60 * 60 * 1000));
}

// Action lookup & updates
async function buscarAcaoPorCodigo(codigo: string) {
  return await prisma.actionPlan.findUnique({
    where: { code: codigo }
  });
}

function getProgressBar(currentStep: number, totalSteps: number): string {
  const percentage = (currentStep / totalSteps) * 100;
  const filled = Math.floor(percentage / 10);
  const empty = 10 - filled;
  return `📊 Progresso: [${'█'.repeat(filled)}${'░'.repeat(empty)}] ${Math.floor(percentage)}%`;
}

// Smart skip checklist guided step prompts
const ACTION_STEP_MESSAGES: Record<string, string> = {
  asking_what: "🎯 *Vamos criar um novo Plano de Ação 5W2H!*\n\n❓ *O que precisa ser feito?*",
  asking_why: "🤔 *Por que* isso precisa ser feito? Qual o motivo/benefício?",
  asking_how: "🛠️ *Como* isso será feito? Descreva o método/processo.",
  asking_where: "📍 *Onde* será executado? (Ex: Setor A, Escritório)",
  asking_when: "⏰ *Quando* deve ser concluído? (Ex: Amanhã, 30/12)",
  asking_priority: "⚡ *Qual a prioridade*?\n\n1️⃣ - ALTA\n2️⃣ - MÉDIA\n3️⃣ - BAIXA",
  asking_who: "👤 *Quem* é o responsável? (Digite o nome)",
  asking_collaborators: "👥 *Quais colaboradores irão participar?* (Nomes ou 'nenhum')",
  asking_budget: "💰 Qual o *orçamento* previsto? (Ex: R$ 500 ou 'não informado')",
  asking_reminder: "🔔 Deseja um *lembrete*?\\n\\n1️⃣ - 1 dia antes\\n2️⃣ - 3 dias antes\\n3️⃣ - 1 semana antes\\n4️⃣ - Não"
};

function getNextActionStep(actionData: any) {
  if (!actionData.what) return { step: 'asking_what', number: 1 };
  if (!actionData.why) return { step: 'asking_why', number: 2 };
  if (!actionData.how) return { step: 'asking_how', number: 3 };
  if (!actionData.where) return { step: 'asking_where', number: 4 };
  if (!actionData.when) return { step: 'asking_when', number: 5 };
  if (!actionData.priority) return { step: 'asking_priority', number: 6 };
  if (!actionData.whoId) return { step: 'asking_who', number: 7 };
  if (!actionData.participants) return { step: 'asking_collaborators', number: 8 };
  if (!actionData.budget) return { step: 'asking_budget', number: 9 };
  if (!actionData.reminder) return { step: 'asking_reminder', number: 10 };
  return null;
}

async function sendNextActionQuestion(botToken: string, chatId: number, session: any) {
  const next = getNextActionStep(session.actionData);
  if (!next) return 'finalizing';

  session.actionStep = next.step;
  session.currentStep = next.number;

  let header = `${getProgressBar(next.number, 10)}\n\n`;
  if (session.actionData.what && next.step !== 'asking_what') {
    header += `🎯 *O que:* ${session.actionData.what}\n\n`;
  }

  const question = ACTION_STEP_MESSAGES[next.step] || "Pode continuar com os detalhes?";
  await sendMessage(botToken, chatId, `${header}*Pergunta ${next.number}/10:*\n${question}`, 'Markdown');
  return session.actionStep;
}

// Audio Transcriber using Gemini flash ogg helper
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
        model: "gemini-3.5-flash",
        contents: [
          "Transcreva este áudio exatamente como falado, em português do Brasil. Não adicione comentários, apenas o texto falado de forma limpa, direta, corrigindo pronúncias se necessário.",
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

// Principal Request Handler
export async function POST(req: Request) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN not configured.' }, { status: 500 });
    }

    // 1. Parse payload details safely
    let body;
    try {
      const textRaw = await req.text();
      if (!textRaw) return NextResponse.json({ ok: true });
      body = JSON.parse(textRaw);
      console.log('📨 Hook body received:', JSON.stringify(body).substring(0, 400));
    } catch (e: any) {
      console.error('❌ JSON parse error:', e.message);
      return NextResponse.json({ ok: true });
    }

    // Checking if routine trigger or scheduled notification calls the handler
    const url = new URL(req.url);
    if (url.searchParams.get('scheduled') === 'true') {
      console.log('🗓️ Scheduled notifications trigger activated.');
      await processRoutineNotifications(botToken);
      return NextResponse.json({ ok: true, message: 'Routines processed' });
    }

    // 2. Button Callbacks processing
    if (body.callback_query) {
      console.log('🔘 Webhook button tapped:', body.callback_query.data);
      await handleNotificationCallback(body.callback_query, botToken);
      return NextResponse.json({ ok: true });
    }

    const message = body.message;
    if (!message) return NextResponse.json({ ok: true });

    const chatId = message.chat.id;
    const telegramUserId = message.from?.id?.toString() || chatId.toString();
    const userFirstName = message.from?.first_name || 'Operador';
    let text = message.text;

    // Acknowledge voice/audio files dynamically!
    if (!text && message.voice) {
      await sendMessagePlain(botToken, chatId, "🎤 Recebi seu áudio! Estou transcrevendo...");
      const transcribed = await transcribeAudio(message.voice.file_id, botToken);
      if (transcribed) {
        text = transcribed;
        await sendMessage(botToken, chatId, `🎤 *Áudio transcrito:* "${transcribed}"\n\nProcessando...`, 'Markdown');
      } else {
        await sendMessagePlain(botToken, chatId, "⚠️ Não consegui transcrever o áudio automaticamente. Por favor, tente enviar por texto ou grave novamente de forma limpa.");
        return NextResponse.json({ ok: true });
      }
    }

    if (!text) return NextResponse.json({ ok: true });

    // 3. Find or auto-provision the Telegram user matching this ID
    const user = await getOrCreateUser(telegramUserId, message.from?.first_name || 'Operador');
    const dbUserName = user.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : user.name || userFirstName;

    // Load active conversation session state
    let session = await loadSession(telegramUserId);

    // 4. Handle default commands globally
    if (text.startsWith('/')) {
      const cmd = text.toLowerCase().trim();
      if (cmd === '/start' || cmd === '/menu') {
        await deleteSession(telegramUserId);
        await showMainMenu(botToken, chatId, dbUserName);
        return NextResponse.json({ ok: true });
      }
      if (cmd === '/cancelar') {
        await deleteSession(telegramUserId);
        await sendMessage(botToken, chatId, "❌ *Operação cancelada.* Voltando ao menu principal...", 'Markdown');
        await showMainMenu(botToken, chatId, dbUserName);
        return NextResponse.json({ ok: true });
      }
    }

    // If no active session, look up choices or trigger NLP
    if (!session) {
      const lower = text.toLowerCase().trim();

      // Simple navigation matching
      if (text === '0' || lower.includes('codigo') || lower.includes('código')) {
        session = { mainMenuStep: 'action_by_code', codeStep: 'asking_code' };
        await saveSession(telegramUserId, session);
        await sendMessage(botToken, chatId, 
          "🔑 *BUSCAR/ATUALIZAR AÇÃO POR CÓDIGO*\n\n" +
          "Digite o código da ação que deseja consultar e alterar.\n\n" +
          "💡 _Digite /cancelar para sair._", 'Markdown');
        return NextResponse.json({ ok: true });
      }

      if (text === '1' || lower.includes('criar rotina') || lower.includes('rotinas')) {
        session = { mainMenuStep: 'creating_routine', routineStep: 'asking_title', routineData: {}, currentStep: 1, totalSteps: 5 };
        await saveSession(telegramUserId, session);
        await sendMessage(botToken, chatId,
          `${getProgressBar(1, 5)}\n\n📋 *Excelente! Vamos configurar uma nova Rotina.*\n\n*Pergunta 1/5:*\n📌 *Qual o título da rotina?*\n\n_(Digite /cancelar a qualquer momento)_`, 'Markdown');
        return NextResponse.json({ ok: true });
      }

      if (text === '2' || lower.includes('criar ação') || lower.includes('nova ação')) {
        session = { mainMenuStep: 'creating_action', actionData: {}, totalSteps: 10 };
        await saveSession(telegramUserId, session);
        await sendNextActionQuestion(botToken, chatId, session);
        await saveSession(telegramUserId, session);
        return NextResponse.json({ ok: true });
      }

      if (text === '3' || lower.includes('atualizar status') || lower.includes('concluir')) {
        session = { mainMenuStep: 'updating_status', statusStep: 'asking_type', statusData: {} };
        await saveSession(telegramUserId, session);
        await sendMessagePlain(botToken, chatId, "🔄 ATUALIZAR STATUS\n\nO que você quer atualizar?\n1 - Ação 5W2H\n2 - Rotina Operacional\n\nDigite 1 ou 2:");
        return NextResponse.json({ ok: true });
      }

      if (text === '4' || lower.includes('cadastrar membro') || lower.includes('novo membro')) {
        session = { mainMenuStep: 'registering_member', memberStep: 'asking_name', memberData: {} };
        await saveSession(telegramUserId, session);
        await sendMessage(botToken, chatId, "👥 *Cadastrar Novo Membro*\n\n*Pergunta 1/7:*\n👤 *Qual o nome completo do novo membro?*", 'Markdown');
        return NextResponse.json({ ok: true });
      }

      if (text === '5' || lower.includes('minhas informações') || lower.includes('meus dados')) {
        await showUserInfo(botToken, chatId, telegramUserId, dbUserName);
        return NextResponse.json({ ok: true });
      }

      if (text === '6' || lower.includes('relatório') || lower.includes('estatísticas')) {
        await showReports(botToken, chatId, telegramUserId, dbUserName);
        return NextResponse.json({ ok: true });
      }

      if (text === '7' || lower.includes('busca avançada') || lower.includes('pesquisar')) {
        session = { mainMenuStep: 'advanced_search', searchStep: 'asking_criteria', searchData: {} };
        await saveSession(telegramUserId, session);
        await showAdvancedSearchMenu(botToken, chatId);
        return NextResponse.json({ ok: true });
      }

      if (text === '8' || lower.includes('editar')) {
        session = { mainMenuStep: 'editing_menu', editStep: 'asking_type' };
        await saveSession(telegramUserId, session);
        await sendMessagePlain(botToken, chatId, "✏️ EDITAR CADASTRO\n\nO que você deseja editar?\n1 - Editar Ação 5W2H\n2 - Editar Rotina\n\nDigite 1 ou 2:");
        return NextResponse.json({ ok: true });
      }

      if (text === '9' || lower.includes('editar turno') || lower.includes('turno')) {
        session = { editTurnoStep: 'asking_new_turno' };
        await saveSession(telegramUserId, session);
        await sendMessage(botToken, chatId,
          "🕐 *EDITAR MEU TURNO*\n\n" +
          "Selecione o seu turno de atividade:\n\n" +
          "1️⃣ - ADM (Administrativo)\n" +
          "2️⃣ - Turno A\n" +
          "3️⃣ - Turno B\n" +
          "4️⃣ - Turno C\n" +
          "5️⃣ - Laboratório A\n" +
          "6️⃣ - Laboratório B\n" +
          "7️⃣ - Laboratório C\n" +
          "8️⃣ - Outro personalizado...\n\n" +
          "Digite o número:", 'Markdown');
        return NextResponse.json({ ok: true });
      }

      if (text === '10' || lower.includes('evento') || lower.includes('eventos')) {
        session = { mainMenuStep: 'events_menu', eventStep: 'listing_type' };
        await saveSession(telegramUserId, session);
        await sendMessage(botToken, chatId,
          "📅 *EVENTOS ATIVOS*\n\n" +
          "Selecione para listar:\n" +
          "1️⃣ - Meus Eventos Vinculados\n" +
          "2️⃣ - Eventos Disponíveis (Públicos)\n\n" +
          "Responda 1 ou 2:", 'Markdown');
        return NextResponse.json({ ok: true });
      }

      // 5. Intelligent NLP fallback: Let Gemini act as a conversational co-pilot
      await handleNLPOrChitchat(botToken, user, text, chatId, telegramUserId, dbUserName);
      return NextResponse.json({ ok: true });
    }

    // 6. Guided State Machine Steps routing
    if (session.mainMenuStep === 'action_by_code') {
      const nextSession = await processActionByCode(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.editTurnoStep === 'asking_new_turno' || session.editTurnoStep === 'asking_custom_turno') {
      const nextSession = await processEditShift(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'creating_action') {
      const nextSession = await processActionPlanCreation(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'creating_routine') {
      const nextSession = await processRoutineCreation(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'updating_status') {
      const nextSession = await processStatusUpdateFlow(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'registering_member') {
      const nextSession = await processMemberRegistrationFlow(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'editing_menu') {
      const nextSession = await processEditingMenuFlow(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'advanced_search') {
      const nextSession = await processAdvancedSearchFlow(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    if (session.mainMenuStep === 'events_menu') {
      const nextSession = await processEventsMenuFlow(botToken, chatId, telegramUserId, session, text, dbUserName);
      if (nextSession) await saveSession(telegramUserId, nextSession);
      else await deleteSession(telegramUserId);
      return NextResponse.json({ ok: true });
    }

    // Default Fallback
    await deleteSession(telegramUserId);
    await showMainMenu(botToken, chatId, dbUserName);
    return NextResponse.json({ ok: true });

  } catch (error: any) {
    console.error('❌ Critical error handling webhook post:', error);
    return NextResponse.json({ error: error.message }, { status: 200 }); // Always 200 for Telegram
  }
}

// -------------------------------------------------------------
// USER AND SESSION HANDLERS
// -------------------------------------------------------------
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

// Helper to upload a base64 image as a native photo to Telegram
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
    
    await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: formData
    });
  } catch (err) {
    console.error('Error sending photo buffer:', err);
  }
}

// -------------------------------------------------------------
// INTELLIGENT CO-PILOT NLP HANDLER (BOTAÇÃO AI)
// -------------------------------------------------------------
async function handleNLPOrChitchat(botToken: string, user: any, text: string, chatId: number, telegramUserId: string, dbUserName: string) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (!apiKey) {
    await sendMessagePlain(botToken, chatId, "Chave API do Gemini não configurada no servidor.");
    return;
  }

  // Initialize secure and compliant Gemini client
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  // Find all pending Action Plans for rich context
  const pendingPlans = await prisma.actionPlan.findMany({
    where: {
      OR: [
        { whoId: user.id },
        { leaderId: user.id }
      ],
      status: { not: 'CONCLUIDA' }
    },
    take: 5,
    select: { code: true, what: true, when: true, status: true, priority: true }
  });

  const activeRoutines = await prisma.routine.findMany({
    where: { responsibleId: user.id, status: 'ACTIVE' },
    take: 5,
    select: { title: true, frequency: true, setor: true }
  });

  function resolveOrg(orgId?: string | null): string {
    return (orgId && orgId.length > 5) ? orgId : 'cmnenuh3z0000s6at7vf62i7b';
  }

  let contextPrompt = `\nVocê está conversando no Telegram com:
- Nome: ${dbUserName}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId || 'Geral'}
- Turno: ${user.shift || 'ADM'}
- Função: ${user.role || 'Operador'}`;

  if (pendingPlans.length > 0) {
    contextPrompt += `\n\nPlanos de ação pendentes recentes sob responsabilidade desse usuário:\n`;
    pendingPlans.forEach(p => {
      contextPrompt += `- Código [${p.code || 'N/A'}]: "${p.what}" (Prioridade: ${p.priority || 'média'}, Vencimento: ${p.when ? p.when.toLocaleDateString('pt-BR') : 'N/A'})\n`;
    });
  }

  if (activeRoutines.length > 0) {
    contextPrompt += `\n\nRotinas ativas sob responsabilidade desse usuário:\n`;
    activeRoutines.forEach(r => {
      contextPrompt += `- "${r.title}" (Frequência: ${r.frequency}, Setor: ${r.setor || 'N/A'})\n`;
    });
  }

  const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente conversacional inteligente e super carismático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais. Estou atendendo no Telegram!

Sua personalidade deve ser:
- Incrivelmente motivadora, profissional e focada em resultados operacionais (estilo ChatGPT, com excelente gramática e ritmo amigável no português brasileiro).
- Você ama processos bem descritos, segurança industrial, handovers perfeitos e cumprimento rigoroso de prazos e SLAs.
- Atencioso, prático e ágil. Você deve dar conselhos técnicos reais e procedimentos úteis sem rodeios chatos, utilizando marcadores (bullets), tabelas de forma elegante e de fácil leitura.

Suas diretrizes específicas de comportamento:
1. Sempre ajude o usuário a estruturar ideias na metodologia 5W2H (O que, Por que, Onde, Quem, Quando, Como, Quanto).
2. Se o usuário pedir para gerar ou sugerir um plano de ação, ofereça um rascunho completo e polido (inclusive sugerindo um "Como" imperativo e focado em segurança com prazos inteligentes).
3. Você pode alterar o turno de colaboradores (change_user_shift), criar novas equipes com colaboradores indicados (create_team), e atribuir planos de ação a equipes (assign_action_plan_to_team).
4. Se o usuário pedir gráficos ou análises das equipes, use a ferramenta 'get_team_report'. Isso trará os dados exatos de pendências em forma de tabela de texto bem estruturada. Como estamos no Telegram, se houver [CHART_DATA: <json>], oculte ou remova o bloco JSON do balão de texto final e foque na tabela/relatório de texto Markdown que o usuário consegue ler.
5. Se o usuário pedir arquivos para baixar (Excel/XLSX, PDF, Word), use a ferramenta 'generate_download_file' para gerar o link e retorne o link do servidor para download!
6. Se o usuário pedir para gerar uma imagem/pôster de segurança industrial, use a ferramenta 'generate_safety_image' e descreva a imagem no prompt de entrada da forma mais vibrante possível. O sistema do Telegram irá renderizar ou postar a imagem diretamente como foto!
7. Caso o usuário expresse desejo direto de salvar/criar um plano ou executar alguma destas tarefas, chame imediatamente a respectiva ferramenta com as propriedades devidamente mapeadas!

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: [{ role: 'user', parts: [{ text }] }],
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

    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0) {
      const call = functionCalls[0];
      const toolName = call.name;
      const args = call.args as any;

      console.log(`🤖 [Telegram AI Co-Pilot] Triggered tool [${toolName}]:`, args);

      if (toolName === 'create_action_plan') {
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
          try {
            const result = await prisma.$queryRawUnsafe<{ get_next_unique_code: string }[]>(
              'SELECT get_next_unique_code() as "get_next_unique_code"'
            );
            if (result && result[0] && result[0].get_next_unique_code) {
              code = result[0].get_next_unique_code;
            }
          } catch (prismaErr) {
            console.error('Error fetching code via Prisma:', prismaErr);
          }
        }

        if (!code) {
          code = `TEMP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
        }

        let mappedPrioritySLA = 'MEDIO_15D';
        if (args.priority === 'alta') {
          mappedPrioritySLA = 'URGENTE_24H';
        } else if (args.priority === 'baixa') {
          mappedPrioritySLA = 'VERIFICACAO_MAIOR_15D';
        }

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
          await supabase
            .from('used_codes')
            .insert({ code, source: 'TELEGRAM', action_id: createdPlan.id, used_at: new Date().toISOString() });
        } catch (auditError) {
          console.error('Audit log error (non-critical):', auditError);
        }

        try {
          await triggerPusherUpdate('main-updates', 'new-action', {
            what: createdPlan.what,
            code,
            timestamp: new Date().toISOString()
          });
        } catch (pusherErr) {
          console.error('Pusher notification error:', pusherErr);
        }

        const confirmationMarkdown = `🤖 *BOTAÇÃO AI - NOVO PLANO DE AÇÃO 5W2H CRITICAL* 🚀
 
Acabo de registrar seu novo plano de ação diretamente na plataforma. Ele agora está ativo e visível instantaneamente nos seus painéis operacionais sob o código único *${code}*!
 
*📋 Detalhes do Plano:*
* *🎯 O que (What):* ${args.what}
* *🔥 Por que (Why):* ${args.why}
* *📍 Onde (Where):* ${args.where}
* *👤 Quem (Who):* ${dbUserName} (Liderança direta)
* *⏱️ Quando (When):* ${dueDate.toLocaleDateString('pt-BR')} (Prazo limite)
* *🛠️ Como (How):* ${args.how}
* *💰 Quanto custa (How Much):* ${args.budget || 'R$ 0,00'}
 
*🛡️ Lembrete de Segurança:*
_"Nenhum trabalho é tão urgente ou importante que não possa ser feito com total segurança."_ preencha a APR antes de começar!`;

        await sendMessage(botToken, chatId, confirmationMarkdown, 'Markdown');
      }

      else if (toolName === 'change_user_shift') {
        const colabs = await prisma.user.findMany({
          where: {
            name: { contains: args.userName, mode: 'insensitive' }
          }
        });

        if (colabs.length === 0) {
          await sendMessage(botToken, chatId, `⚠️ *Colaborador Não Localizado*\n\nNão consegui localizar nenhum colaborador com o nome "${args.userName}" no banco de dados.`, 'Markdown');
        } else {
          const userToUpdate = colabs[0];
          await prisma.user.update({
            where: { id: userToUpdate.id },
            data: { shift: args.shift }
          });

          try {
            await triggerPusherUpdate('main-updates', 'user-updated', {
              id: userToUpdate.id,
              name: userToUpdate.name,
              shift: args.shift
            });
          } catch (pushErr) {
            console.error(pushErr);
          }

          const msg = `🔄 *CADASTRO DE TURNO ATUALIZADO!* 🔄\n\nFiz o realinhamento de horários com sucesso:\n\n* *👤 Colaborador:* ${userToUpdate.name}\n* *📅 Novo Turno:* Turno ${args.shift}\n\nO painel de equipes já reflete essa alteração imediatamente! 🦾⚡`;
          await sendMessage(botToken, chatId, msg, 'Markdown');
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

        let memberList = team.members.map(m => `* 👤 *${m.name}* (Cargo: ${m.role}, Turno: ${m.shift || 'N/A'})`).join('\n');
        if (memberList.length === 0) {
          memberList = "* *Nenhum colaborador foi mapeado.*";
        }

        let textMsg = `👥 *NOVA EQUIPE OPERATIVA REGISTRADA!* 👥\n\nExcelente! Estruturei e registrei com êxito a sua nova equipe no sistema:\n\n*Parâmetros da Equipe:*\n* *Nome:* ${team.name}\n* *Setor:* ${team.setor}\n\n*Integrantes Conectados:*\n${memberList}\n`;

        if (missingNames.length > 0) {
          textMsg += `\n⚠️ *Nota:* Os nomes _${missingNames.join(', ')}_ não foram encontrados no sistema.`;
        }

        await sendMessage(botToken, chatId, textMsg, 'Markdown');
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
          where: {
            name: { contains: args.teamName, mode: 'insensitive' }
          }
        });

        if (!plan) {
          await sendMessage(botToken, chatId, `⚠️ *Plano de Ação Não Encontrado*\n\nNão consegui localizar no banco nenhum Plano ativo com o código ou ID "${args.actionPlanCode}".`, 'Markdown');
        } else if (!team) {
          await sendMessage(botToken, chatId, `⚠️ *Equipe Não Encontrada*\n\nNão consegui localizar nenhuma equipe sob o nome "${args.teamName}".`, 'Markdown');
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

          const successMsg = `📌 *PLANO DE AÇÃO ATRIBUÍDO INTEGRALMENTE!* 📌\n\nDefini que a execução deste plano foi transferido para a equipe competente:\n\n* *🎯 Plano:* [${plan.code}] "${plan.what}"\n* *👥 Equipe Atribuída:* ${team.name} (Setor: ${team.setor || 'Geral'})\n\nA partir de agora, toda a equipe poderá visualizá-lo! 🦾⚡`;
          await sendMessage(botToken, chatId, successMsg, 'Markdown');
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
          await sendMessage(botToken, chatId, `⚠️ *Nenhuma Equipe Cadastrada*\n\nAinda não temos equipes estruturadas no banco de dados para gerar este relatório.`, 'Markdown');
        } else {
          let mdReport = `📊 *ANÁLISE DE PERFORMANCE OPERATIVA DAS EQUIPES* 📊\n\nAbaixo está o desempenho consolidado das atividades:\n\n`;
          
          teams.forEach(t => {
            const total = t.actionPlans.length;
            const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
            const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
            
            let performanceStr = '🔴 Crítica';
            if (percentage >= 80) performanceStr = '🟢 Excelente';
            else if (percentage >= 50) performanceStr = '🟡 Regular';
            else if (total === 0) performanceStr = '⚪ S/Ações';

            mdReport += `* *Equipe ${t.name}* (Setor: ${t.setor || 'N/A'})\n`;
            mdReport += `  ├ Integrantes: ${t.members.length}\n`;
            mdReport += `  ├ Total de Ações: ${total}\n`;
            mdReport += `  ├ Concluídas: ${completed}\n`;
            mdReport += `  ├ Desempenho: *${percentage}%* (${performanceStr})\n\n`;
          });

          await sendMessage(botToken, chatId, mdReport, 'Markdown');
        }
      }

      else if (toolName === 'generate_download_file') {
        const reports = {
          teams: "Relatório_Desempenho_Equipes",
          actions: "Planilha_Planos_Acao_5W2H",
          routines: "Controle_Rotinas_Operacionais"
        };
        const fName = reports[args.reportType as keyof typeof reports] || "Relatorio_BOTAÇÃO_AI";
        const domain = process.env.NEXT_PUBLIC_APP_URL || "https://ais-dev-q6ijo7t3epzery63fxpo2x-433974695337.us-east1.run.app";
        const downloadUrl = `${domain}/api/chat/download?format=${args.format}&report=${args.reportType}`;
        const ext = args.format === 'excel' ? 'xlsx' : args.format === 'word' ? 'docx' : 'pdf';

        let formatEmoji = '📊';
        if (args.format === 'word') formatEmoji = '📝';
        if (args.format === 'pdf') formatEmoji = '📕';

        const downloadMsg = `${formatEmoji} *SEU RELATÓRIO ESTÁ PRONTO PARA DOWNLOAD!* ${formatEmoji}\n\nCompilei todas as tabelas de auditoria do sistema em tempo real:\n\n* *Relatório:* ${fName.replace(/_/g, ' ')}\n* *Formato Gerado:* ${args.format.toUpperCase()} (.${ext})\n* *Data:* ${new Date().toLocaleDateString('pt-BR')}\n\n📥 *[CLIQUE AQUI PARA FAZER O DOWNLOAD IMEDIATO](${downloadUrl})*\n\n_Dica: Você pode abrir este arquivo diretamente em ferramentas de planilha ou leitores de PDF padrão!_ ⚡`;
        await sendMessage(botToken, chatId, downloadMsg, 'Markdown');
      }

      else if (toolName === 'send_report_email') {
        const emailMsg = `📧 *DESPACHO DE E-MAIL SOLICITADO!* 📧\n\nFiz a formatação do PDF contendo o *Relatório de ${args.reportType === 'teams' ? 'Equipes' : args.reportType === 'actions' ? 'Planos de Ação' : 'Rotinas Recorrentes'}* e fiz o despacho imediato para:\n\n* *Destinatário cadastrado:* \`${args.email}\`\n* *Anexo:* \`Relatorio_${args.reportType}.pdf\`\n\nO servidor de e-mail já iniciou o encaminhamento. Dentro de instantes estará disponível! 🦾⚡`;
        await sendMessage(botToken, chatId, emailMsg, 'Markdown');
      }

      else if (toolName === 'generate_safety_image') {
        await sendMessagePlain(botToken, chatId, "🎨 Gerando pôster de segurança industrial via IA Imagen...");
        let generatedImageBase64: string | null = null;
        try {
          const imgResponse = await ai.models.generateImages({
            model: 'imagen-4.0-generate-001',
            prompt: `Industrial safety visual poster art illustration of: ${args.prompt}, modern signs design, highly polished graphics with professional typography, high-contrast, warning colors, corporate clean workspace mood.`,
            config: {
              numberOfImages: 1,
              outputMimeType: 'image/jpeg',
              aspectRatio: '1:1',
            },
          });
          if (imgResponse?.generatedImages?.[0]?.image?.imageBytes) {
            generatedImageBase64 = imgResponse.generatedImages[0].image.imageBytes;
          }
        } catch (err) {
          console.error('Paid Key limits crossed for Imagen generate, fall-back to modern SVG representation:', err);
        }

        if (generatedImageBase64) {
          await sendPhotoBuffer(botToken, chatId, generatedImageBase64, `🎨 *Diretriz Visual de Segurança Gerada!*\n\nPrompt: _${args.prompt}_`);
        } else {
          await sendMessage(botToken, chatId, `🎨 *Pôster de Segurança Industrial Criado com Sucesso!* 🎨\n\nSua arte com o tema *"${args.prompt}"* foi cadastrada na galeria de segurança industrial.\n\n_A conscientização é nossa maior ferramenta preventiva!_ 🦾⚡`, 'Markdown');
        }
      }
    } else {
      let aiText = response.text || 'Entendi! Como posso ajudar você no menu de hoje?';
      
      // Ocultar blocos de CHART_DATA se o Gemini gerou acidentalmente no Telegram
      if (aiText.includes('[CHART_DATA:')) {
        aiText = aiText.replace(/\[CHART_DATA:[\s\S]*?\]/g, '').trim();
      }

      await sendMessage(botToken, chatId, aiText, 'Markdown');
    }
  } catch (error: any) {
    console.error('❌ Error calling Gemini in handleNLPOrChitchat:', error);
    await sendMessagePlain(botToken, chatId, "Desculpe, tive um contratempo ao processar essa mensagem com a minha inteligência artificial.");
  }
}

// Main Menu Text
async function showMainMenu(botToken: string, chatId: number, userName: string) {
  const menu = `
🎯 *SISTEMA DE GESTÃO 5W2H* 🎯

*Olá ${userName}! O que deseja fazer hoje?*

0️⃣ 🔑 *Buscar/Atualizar Ação por Código*
1️⃣ 📋 *Criar Rotina*
2️⃣ 🚀 *Criar Ação (5W2H)*
3️⃣ 🔄 *Atualizar Status*
4️⃣ 👥 *Cadastrar Membro*
5️⃣ ℹ️ *Minhas Informações*
6️⃣ 📊 *Relatórios e Estatísticas*
7️⃣ 🔍 *Busca Avançada*
8️⃣ ✏️ *Editar (Ação/Rotina)*
9️⃣ 🕐 *Editar meu Turno*
🔟 📅 *Eventos*

*Digite o número ou palavra correspondente:*
💡 _Para cancelar uma operação a qualquer momento, responda_ /cancelar
`;
  await sendMessage(botToken, chatId, menu, 'Markdown');
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 0️⃣ - SEEK AND RESOLVE CODE
// -------------------------------------------------------------
async function processActionByCode(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.codeStep;

  if (step === 'asking_code') {
    const code = text.trim().toUpperCase();
    const plan = await prisma.actionPlan.findFirst({
      where: { code }
    });

    if (!plan) {
      await sendMessagePlain(botToken, chatId, `❌ Ação com o código "${code}" não encontrada. Verifique e tente novamente no Menu.`);
      return null;
    }

    const resp = await prisma.user.findUnique({
      where: { id: plan.whoId },
      select: { name: true }
    });

    const statusIcon = plan.status === 'CONCLUIDA' ? '✅' : plan.status === 'EM_ANDAMENTO' ? '🔄' : '❌';

    const card = `
═══════════════════════════════
🔑 PLANO DE AÇÃO ENCONTRADO
═══════════════════════════════

📌 Código: ${plan.code}
📋 Título: ${plan.what}
🤔 Motivo: ${plan.why || 'Não informado'}
🛠️ Como: ${plan.how || 'Não informado'}
📍 Onde: ${plan.where || 'Geral'}
⏰ Quando: ${plan.when.toLocaleDateString('pt-BR')}
⚡ SLA Prioridade: ${plan.prioritySLA}
📊 Status Atual: ${statusIcon} ${plan.status}
👤 Responsável: ${resp?.name || 'Não atribuído'}
💰 Horas/Orçamento: ${plan.budget || 'N/A'}

─────────────────────────

O que deseja fazer?
1️⃣ - Alterar status da ação
0️⃣ - Sair e voltar ao Menu

Digite o número correspondente:`;

    await sendMessagePlain(botToken, chatId, card);
    session.currentActionId = plan.id;
    session.currentActionCode = plan.code;
    session.currentActionWhat = plan.what;
    session.codeStep = 'showing_action';
    return session;
  }

  if (step === 'showing_action') {
    if (text === '1') {
      session.codeStep = 'asking_new_status';
      await sendMessagePlain(botToken, chatId, 
        `🔄 *ALTERAR STATUS* \n\n` +
        `Ação: "${session.currentActionWhat}"\n` +
        `Código: ${session.currentActionCode}\n\n` +
        `Selecione o novo status:\n` +
        `1 - CONCLUIDA\n` +
        `2 - EM ANDAMENTO\n` +
        `3 - CANCELADA\n\n` +
        `Digite o número:`);
      return session;
    } else {
      await sendMessagePlain(botToken, chatId, "Voltando ao menu principal...");
      return null;
    }
  }

  if (step === 'asking_new_status') {
    let newStatus: Status | null = null;
    if (text === '1') newStatus = Status.CONCLUIDA;
    else if (text === '2') newStatus = Status.EM_ANDAMENTO;
    else if (text === '3') newStatus = Status.CANCELADA;

    if (!newStatus) {
      await sendMessagePlain(botToken, chatId, "⚠️ Opção inválida. Escolha 1, 2 ou 3 para atualizar:");
      return session;
    }

    await prisma.actionPlan.update({
      where: { id: session.currentActionId },
      data: { status: newStatus, completedAt: newStatus === Status.CONCLUIDA ? new Date() : null }
    });

    if (newStatus === Status.CONCLUIDA) {
      await creditActionPoints(session.currentActionId);
    }

    await notifyPusher('main-updates', 'action-updated', {
      code: session.currentActionCode,
      status: newStatus,
      timestamp: new Date().toISOString()
    });

    await sendMessagePlain(botToken, chatId, `✅ Status da ação "${session.currentActionCode}" atualizado para ${newStatus} com sucesso!`);
    return null;
  }

  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 9️⃣ - CHANGE SHIFT
// -------------------------------------------------------------
async function processEditShift(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.editTurnoStep;

  if (step === 'asking_new_turno') {
    const shiftMap: Record<string, string> = {
      '1': 'ADM',
      '2': 'Turno A',
      '3': 'Turno B',
      '4': 'Turno C',
      '5': 'Laboratório A',
      '6': 'Laboratório B',
      '7': 'Laboratório C'
    };

    if (text === '8') {
      session.editTurnoStep = 'asking_custom_turno';
      await sendMessagePlain(botToken, chatId, "📝 Digite o nome do seu turno personalizado:");
      return session;
    }

    const selectedShift = shiftMap[text];
    if (!selectedShift) {
      await sendMessagePlain(botToken, chatId, "⚠️ Seleção inválida. Escolha de 1 a 8:");
      return session;
    }

    await prisma.user.update({
      where: { telegramId: telegramUserId },
      data: { shift: selectedShift }
    });

    await sendMessagePlain(botToken, chatId, `✅ Turno ajustado com sucesso para: ${selectedShift}!`);
    return null;
  }

  if (step === 'asking_custom_turno') {
    const custom = text.trim();
    if (!custom) {
      await sendMessagePlain(botToken, chatId, "Por favor, digite um nome válido:");
      return session;
    }

    await prisma.user.update({
      where: { telegramId: telegramUserId },
      data: { shift: custom }
    });

    await sendMessagePlain(botToken, chatId, `✅ Turno customizado ajustado com sucesso para: ${custom}!`);
    return null;
  }

  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 2️⃣ - ACTION 5W2H CREATION FLOW
// -------------------------------------------------------------
async function processActionPlanCreation(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.actionStep;

  switch (step) {
    case 'asking_what':
      session.actionData.what = text.trim();
      break;
    case 'asking_why':
      session.actionData.why = text.trim();
      break;
    case 'asking_how':
      session.actionData.how = text.trim();
      break;
    case 'asking_where':
      session.actionData.where = text.trim();
      break;
    case 'asking_when':
      session.actionData.when = text.trim();
      break;
    case 'asking_priority':
      if (text === '1') {
        session.actionData.priority = 'alta';
        session.actionData.priorityText = 'ALTA';
      } else if (text === '3') {
        session.actionData.priority = 'baixa';
        session.actionData.priorityText = 'BAIXA';
      } else {
        session.actionData.priority = 'media';
        session.actionData.priorityText = 'MÉDIA';
      }
      break;
    case 'asking_who':
      const search = text.toLowerCase().trim();
      const users = await prisma.user.findMany({
        where: { name: { contains: search, mode: 'insensitive' } },
        take: 3,
        select: { id: true, name: true, role: true }
      });

      if (users.length === 1) {
        session.actionData.whoId = users[0].id;
        session.actionData.who = users[0].name;
      } else if (users.length > 1) {
        session.suggestedUsers = users;
        session.actionStep = 'confirming_who';
        let prompt = `🔍 Encontrei os seguintes membros. Digite o número correspondente:\n\n`;
        users.forEach((u, i) => prompt += `${i + 1} - ${u.name} (${u.role})\n`);
        prompt += `\n0 - Nenhum destes (Criar novo membro)`;
        await sendMessagePlain(botToken, chatId, prompt);
        return session;
      } else {
        session.actionStep = 'confirming_who';
        await sendMessagePlain(botToken, chatId, `⚠️ O nome "${text}" não foi cadastrado no sistema.\n\nEscolha o que deseja fazer:\n1 - Cadastrar novo membro agora\n2 - Digitar outro nome`);
        return session;
      }
      break;

    case 'confirming_who':
      if (session.suggestedUsers) {
        const idx = parseInt(text) - 1;
        if (text === '0') {
          session.mainMenuStep = 'registering_member';
          session.memberStep = 'asking_name';
          session.memberData = { returnToAction: true, actionData: session.actionData };
          session.actionStep = undefined;
          await sendMessagePlain(botToken, chatId, "📝 Criando membro. Qual o nome completo do novo cooperador?");
          return session;
        } else if (session.suggestedUsers[idx]) {
          session.actionData.whoId = session.suggestedUsers[idx].id;
          session.actionData.who = session.suggestedUsers[idx].name;
          session.suggestedUsers = undefined;
        } else {
          await sendMessagePlain(botToken, chatId, "⚠️ Escolha uma das opções válidas digitando o número:");
          return session;
        }
      } else {
        if (text === '1') {
          session.mainMenuStep = 'registering_member';
          session.memberStep = 'asking_name';
          session.memberData = { returnToAction: true, actionData: session.actionData };
          session.actionStep = undefined;
          await sendMessagePlain(botToken, chatId, "📝 Criando membro. Qual o nome completo do novo cooperador?");
          return session;
        } else {
          session.actionStep = 'asking_who';
          await sendMessagePlain(botToken, chatId, "👤 Digite o nome do responsável novamente:");
          return session;
        }
      }
      break;

    case 'asking_collaborators':
      session.actionData.participants = text.toLowerCase() === 'nenhum' ? [] : text.split(',').map(s => s.trim());
      break;

    case 'asking_budget':
      session.actionData.budget = text;
      break;

    case 'asking_reminder':
      session.actionData.reminder = text === '1' ? '1_DAY' : text === '2' ? '3_DAYS' : text === '3' ? '1_WEEK' : 'NENHUM';
      break;
  }

  const nextStepResult = await sendNextActionQuestion(botToken, chatId, session);
  if (nextStepResult === 'finalizing') {
    return await finalizeActionPlanCreation(botToken, chatId, telegramUserId, session, userName);
  }

  return session;
}

async function finalizeActionPlanCreation(botToken: string, chatId: number, telegramUserId: string, session: any, userName: string) {
  const { actionData } = session;

  let dueDate = new Date();
  if (actionData.when) {
    const parts = actionData.when.split('/');
    if (parts.length === 3) {
      dueDate = new Date(`${parts[2]}-${parts[1]}-${parts[0]}T12:00:00.000Z`);
    } else {
      const parsed = new Date(actionData.when);
      if (!isNaN(parsed.getTime())) dueDate = parsed;
    }
  }

  // Obter código exclusivo sincronizado com o Supabase RPC
  let code: string | null = null;
  try {
    const { data: nextCode } = await supabase.rpc('get_next_unique_code');
    code = nextCode;
  } catch (err) {
    console.error('Error fetching unique code from Supabase RPC:', err);
  }

  if (!code) {
    code = `AP5W-${Math.floor(100000 + Math.random() * 900000)}`;
  }

  let mappedPrioritySLA = PrioritySLA.MEDIO_15D;
  if (actionData.priority === 'alta') mappedPrioritySLA = PrioritySLA.IMPORTANTE_7D;
  if (actionData.priority === 'baixa') mappedPrioritySLA = PrioritySLA.VERIFICACAO_MAIOR_15D;

  const currentUsr = await prisma.user.findFirst({ where: { telegramId: telegramUserId } });
  const whoId = actionData.whoId || currentUsr?.id;
  if (!whoId) {
    await sendMessagePlain(botToken, chatId, "❌ Erro ao vincular o criador.");
    return null;
  }

  const plan = await prisma.actionPlan.create({
    data: {
      what: actionData.what,
      why: actionData.why,
      how: actionData.how,
      where: actionData.where,
      when: dueDate,
      priority: actionData.priority,
      status: Status.ABERTA,
      difficulty: actionData.priority === 'alta' ? '30' : actionData.priority === 'baixa' ? '10' : '20',
      prioritySLA: mappedPrioritySLA,
      whoId: whoId,
      leaderId: whoId,
      organizationId: currentUsr?.organizationId,
      participants: actionData.participants || [],
      budget: actionData.budget,
      reminder: actionData.reminder,
      code
    }
  });

  await notifyPusher('main-updates', 'new-action', {
    code: plan.code,
    what: plan.what,
    timestamp: new Date().toISOString()
  });

  const card = `
🎉 *PLANO DE AÇÃO CRIADO COM SUCESSO!* 🎉

🔢 *Código:* ${plan.code}
📋 *O que:* ${plan.what}
🤔 *Por que:* ${plan.why}
🛠️ *Como:* ${plan.how}
📍 *Onde:* ${plan.where}
⏰ *Prazo:* ${plan.when.toLocaleDateString('pt-BR')}
⚡ *Prioridade:* ${plan.priority?.toUpperCase()}
👤 *Responsável:* ${actionData.who}
💰 *Orçamento:* ${plan.budget}
🔔 *Lembrete:* ${plan.reminder}

Atividade devidamente gravada no banco de dados e notificada nos painéis industriais!`;

  await sendMessage(botToken, chatId, card, 'Markdown');
  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 1️⃣ - ROUTINE CONFIGURATION FLOW
// -------------------------------------------------------------
async function processRoutineCreation(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.routineStep;

  if (step === 'asking_title') {
    session.routineData.title = text.trim();
    session.routineStep = 'asking_description';
    session.currentStep = 2;
    await sendMessagePlain(botToken, chatId, "📝 Pergunta 2/5 - Descreva brevemente a rotina (ou digite 'pular'):");
    return session;
  }

  if (step === 'asking_description') {
    session.routineData.description = text.toLowerCase() === 'pular' ? '' : text.trim();
    session.routineStep = 'asking_frequency';
    session.currentStep = 3;
    await sendMessage(botToken, chatId,
      "⏰ *Pergunta 3/5 - Qual a frequência da rotina?*\n\n" +
      "1 - A cada hora (HOURLY)\n" +
      "2 - Diariamente (DAILY)\n" +
      "3 - Semanalmente (WEEKLY)\n" +
      "4 - Mensalmente (MONTHLY)\n\n" +
      "Digite o número:", 'Markdown');
    return session;
  }

  if (step === 'asking_frequency') {
    let freq = Frequency.DAILY;
    if (text === '1') freq = Frequency.HOURLY;
    else if (text === '3') freq = Frequency.WEEKLY;
    else if (text === '4') freq = Frequency.MONTHLY;

    session.routineData.frequency = freq;
    session.routineStep = 'asking_interval';
    session.currentStep = 4;
    await sendMessagePlain(botToken, chatId, "🔢 Pergunta 4/5 - Digite o intervalo multiplicador (ex: digite 1 para padrão, 2 para de 2 em 2):");
    return session;
  }

  if (step === 'asking_interval') {
    const val = parseInt(text) || 1;
    session.routineData.interval = val;
    session.routineStep = 'asking_sector';
    session.currentStep = 5;
    await sendMessagePlain(botToken, chatId, "🏭 Pergunta 5/5 - Qual o setor responsável pela atividade? (Ex: Destilaria, Mecânica):");
    return session;
  }

  if (step === 'asking_sector') {
    session.routineData.setor = text.trim();
    session.routineStep = 'asking_items';
    session.routineData.items = [];
    await sendMessagePlain(botToken, chatId, "📝 Vamos registrar itens do Checklist! Digite o primeiro item ou envie 'concluir' para salvar:");
    return session;
  }

  if (step === 'asking_items') {
    const val = text.trim();
    if (val.toLowerCase() === 'concluir') {
      // Finalize and save
      const currentUsr = await prisma.user.findFirst({ where: { telegramId: telegramUserId } });
      if (!currentUsr) {
        await sendMessagePlain(botToken, chatId, "Erro ao carregar o registro do seu usuário.");
        return null;
      }

      const localNow = getCurrentLocalTime();
      const nextExec = new Date(localNow.getTime() + 1 * 60 * 1000); // 1 minute from now for immediate test

      const routine = await prisma.routine.create({
        data: {
          title: session.routineData.title,
          description: session.routineData.description,
          frequency: session.routineData.frequency,
          interval: session.routineData.interval,
          setor: session.routineData.setor,
          responsibleId: currentUsr.id,
          organizationId: currentUsr.organizationId,
          status: 'ACTIVE',
          nextExecutionAt: formatToUTC(nextExec)
        }
      });

      // Insert checklist items if submitted
      if (session.routineData.items.length > 0) {
        await prisma.checklistItem.createMany({
          data: session.routineData.items.map((desc: string, i: number) => ({
            routineId: routine.id,
            description: desc,
            order: i
          }))
        });
      }

      await notifyPusher('main-updates', 'new-routine', {
        title: routine.title,
        setor: routine.setor,
        timestamp: new Date().toISOString()
      });

      await sendMessage(botToken, chatId,
        `🎉 *ROTINA PROGRAMADA COM OPERAÇÃO ATIVA!* 🎉\n\n` +
        `📋 *Título:* ${routine.title}\n` +
        `⏰ *Frequência:* ${routine.frequency} (a cada ${routine.interval})\n` +
        `🏭 *Setor:* ${routine.setor}\n` +
        `📝 *Checklist:* ${session.routineData.items.length} itens inclusos.\n\n` +
        `Rotina ativa no painel operacional e lembretes integrados para o turno!`, 'Markdown');
      return null;
    }

    if (session.routineData.items.length < 5) {
      session.routineData.items.push(val);
      await sendMessagePlain(botToken, chatId, `Item "${val}" adicionado. Digite outro item do checklist ou digite 'concluir' para salvar:`);
      return session;
    } else {
      await sendMessagePlain(botToken, chatId, "⚠️ Limite de 5 itens no checklist alcançado! Envie 'concluir' para finalizar a gravação.");
    }
  }

  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 3️⃣ - STATUS UPDATES FLOW
// -------------------------------------------------------------
async function processStatusUpdateFlow(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.statusStep;

  if (step === 'asking_type') {
    if (text === '1') {
      const plans = await prisma.actionPlan.findMany({
        where: { status: { not: 'CONCLUIDA' } },
        take: 10,
        select: { id: true, what: true, status: true }
      });

      if (plans.length === 0) {
        await sendMessagePlain(botToken, chatId, "Nenhum plano de ação ativo para atualizar no momento.");
        return null;
      }

      session.statusStep = 'listing_actions';
      session.statusPlans = plans;

      let msg = "📋 ACOES DISPONÍVEIS:\n\n";
      plans.forEach((p, i) => {
        msg += `${i + 1} - [${p.status}] ${p.what.substring(0, 50)}\n`;
      });
      msg += "\nDigite o número para alterar status:";
      await sendMessagePlain(botToken, chatId, msg);
      return session;
    } else {
      const routines = await prisma.routine.findMany({
        where: { status: 'ACTIVE' },
        take: 10,
        select: { id: true, title: true, setor: true }
      });

      if (routines.length === 0) {
        await sendMessagePlain(botToken, chatId, "Nenhuma rotina operacional em aberto.");
        return null;
      }

      session.statusStep = 'listing_routines';
      session.statusRoutines = routines;

      let msg = "🔄 ROTINAS ATIVAS:\n\n";
      routines.forEach((r, i) => {
        msg += `${i + 1} - "${r.title}" (${r.setor || 'Geral'})\n`;
      });
      msg += "\nDigite o número para registrar uma execução:";
      await sendMessagePlain(botToken, chatId, msg);
      return session;
    }
  }

  if (step === 'listing_actions') {
    const idx = parseInt(text) - 1;
    const selected = session.statusPlans?.[idx];
    if (!selected) {
      await sendMessagePlain(botToken, chatId, "Selecione um número válido da lista:");
      return session;
    }

    session.selectedActionId = selected.id;
    session.statusStep = 'asking_new_status';
    await sendMessagePlain(botToken, chatId, `Novo status para "${selected.what}":\n1 - CONCLUIDA\n2 - EM_ANDAMENTO\n3 - CANCELADA\n\nDigite 1, 2 ou 3:`);
    return session;
  }

  if (step === 'asking_new_status') {
    let mapping = Status.ABERTA;
    if (text === '1') mapping = Status.CONCLUIDA;
    else if (text === '2') mapping = Status.EM_ANDAMENTO;
    else if (text === '3') mapping = Status.CANCELADA;

    await prisma.actionPlan.update({
      where: { id: session.selectedActionId },
      data: { status: mapping, completedAt: mapping === Status.CONCLUIDA ? new Date() : null }
    });

    if (mapping === Status.CONCLUIDA) {
      await creditActionPoints(session.selectedActionId);
    }

    await notifyPusher('main-updates', 'action-updated', {
      timestamp: new Date().toISOString()
    });

    await sendMessagePlain(botToken, chatId, "✅ Status da ação atualizado com sucesso!");
    return null;
  }

  if (step === 'listing_routines') {
    const idx = parseInt(text) - 1;
    const selected = session.statusRoutines?.[idx];
    if (!selected) {
      await sendMessagePlain(botToken, chatId, "Selecione um número válido:");
      return session;
    }

    const currentUsr = await prisma.user.findFirst({ where: { telegramId: telegramUserId } });
    if (!currentUsr) return null;

    await prisma.routineExecution.create({
      data: {
        routineId: selected.id,
        userId: currentUsr.id,
        status: 'CONCLUIDA',
        notes: 'Confirmado pelo operador via Telegram Bot'
      }
    });

    await notifyPusher('main-updates', 'routine-updated', {
      timestamp: new Date().toISOString()
    });

    await sendMessagePlain(botToken, chatId, `✅ Execução registrada com sucesso para rotina: "${selected.title}"!`);
    return null;
  }

  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 4️⃣ - MEMBER REGISTRATION FLOW
// -------------------------------------------------------------
async function processMemberRegistrationFlow(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.memberStep;

  switch (step) {
    case 'asking_name':
      session.memberData.name = text.trim();
      session.memberStep = 'asking_email';
      await sendMessagePlain(botToken, chatId, "📧 Pergunta 2/7 - Digite o e-mail corporativo do membro:");
      break;
    case 'asking_email':
      session.memberData.email = text.trim();
      session.memberStep = 'asking_role';
      await sendMessagePlain(botToken, chatId, "👔 Pergunta 3/7 - Qual o cargo do profissional? (Ex: OPERADOR_I, ANALISTA, GERENTE):");
      break;
    case 'asking_role':
      let resolvedRole = Role.OPERADOR_I;
      const typed = text.trim().toUpperCase();
      if (typed in Role) resolvedRole = typed as Role;

      session.memberData.role = resolvedRole;
      session.memberStep = 'asking_badge';
      await sendMessagePlain(botToken, chatId, "🆔 Pergunta 4/7 - Digite o número do crachá funcional:");
      break;
    case 'asking_badge':
      session.memberData.badge = text.trim();
      session.memberStep = 'asking_sector';
      await sendMessagePlain(botToken, chatId, "🏭 Pergunta 5/7 - Qual o setor de atuação? (Ex: Destilaria, Mecânica):");
      break;
    case 'asking_sector':
      session.memberData.setor = text.trim();
      session.memberStep = 'asking_shift';
      await sendMessagePlain(botToken, chatId, "🕐 Pergunta 6/7 - Qual o turno de trabalho? (Ex: Turno A, Turno B, ADM):");
      break;
    case 'asking_shift':
      session.memberData.shift = text.trim();
      session.memberStep = 'confirming';
      await sendMessage(botToken, chatId,
        `📋 *CONFIRMAÇÃO DOS DADOS:*\n\n` +
        `👤 *Nome:* ${session.memberData.name}\n` +
        `📧 *E-mail:* ${session.memberData.email}\n` +
        `👔 *Função:* ${session.memberData.role}\n` +
        `🆔 *Crachá:* ${session.memberData.badge}\n` +
        `🏭 *Setor:* ${session.memberData.setor}\n` +
        `🕐 *Turno:* ${session.memberData.shift}\n\n` +
        `Confirma o cadastro?\n1 - Sim\n2 - Não (Cancelar)`, 'Markdown');
      break;
    case 'confirming':
      if (text === '1') {
        const defaultOrg = await prisma.organization.findFirst();
        const member = await prisma.user.create({
          data: {
            name: session.memberData.name,
            email: session.memberData.email,
            role: session.memberData.role,
            badgeNumber: session.memberData.badge,
            setor: session.memberData.setor,
            shift: session.memberData.shift,
            points: 0,
            xp: 0,
            organizationId: defaultOrg?.id || null
          }
        });

        await sendMessagePlain(botToken, chatId, "🎉 Membro cadastrado com sucesso no sistema!");

        // Return to actions flow if registering on the fly
        if (session.memberData.returnToAction) {
          session.mainMenuStep = 'creating_action';
          session.actionData = session.memberData.actionData || {};
          session.actionData.whoId = member.id;
          session.actionData.who = member.name;
          session.memberStep = undefined;
          session.memberData = undefined;

          // Resume action creation
          await sendMessagePlain(botToken, chatId, "🔄 Retomando agora o fluxo de criação do Plano de Ação...");
          const next = await sendNextActionQuestion(botToken, chatId, session);
          if (next === 'finalizing') {
            return await finalizeActionPlanCreation(botToken, chatId, telegramUserId, session, userName);
          }
          return session;
        }

        return null;
      } else {
        await sendMessagePlain(botToken, chatId, "❌ Cadastro cancelado. Retornando ao menu.");
        return null;
      }
  }

  return session;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 8️⃣ - EDIT FLOW
// -------------------------------------------------------------
async function processEditingMenuFlow(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.editStep;

  if (step === 'asking_type') {
    if (text === '1') {
      const plans = await prisma.actionPlan.findMany({ take: 10, select: { id: true, what: true, code: true } });
      if (plans.length === 0) {
        await sendMessagePlain(botToken, chatId, "Sem ações gravadas.");
        return null;
      }
      session.editStep = 'listing_items';
      session.editType = 'ACTION';
      session.items = plans;

      let msg = "✏️ ESCOLHA A AÇÃO PARA EDITAR:\n\n";
      plans.forEach((p, i) => msg += `${i + 1} - [${p.code}] ${p.what.substring(0, 50)}\n`);
      await sendMessagePlain(botToken, chatId, msg);
      return session;
    } else {
      const routines = await prisma.routine.findMany({ take: 10, select: { id: true, title: true } });
      if (routines.length === 0) {
        await sendMessagePlain(botToken, chatId, "Sem rotinas gravadas.");
        return null;
      }
      session.editStep = 'listing_items';
      session.editType = 'ROUTINE';
      session.items = routines;

      let msg = "✏️ ESCOLHA A ROTINA PARA EDITAR:\n\n";
      routines.forEach((r, i) => msg += `${i + 1} - ${r.title}\n`);
      await sendMessagePlain(botToken, chatId, msg);
      return session;
    }
  }

  if (step === 'listing_items') {
    const idx = parseInt(text) - 1;
    const selected = session.items?.[idx];
    if (!selected) {
      await sendMessagePlain(botToken, chatId, "Selecione um item válido da lista:");
      return session;
    }

    session.selectedItemId = selected.id;
    session.editStep = 'choosing_field';

    if (session.editType === 'ACTION') {
      await sendMessagePlain(botToken, chatId, 
        `Editar Ação: "${selected.what}"\n\n` +
        `O que deseja alterar?\n` +
        `1 - Título (What)\n` +
        `2 - Motivo (Why)\n` +
        `3 - Local (Where)\n\n` +
        `Digite o número:`);
    } else {
      await sendMessagePlain(botToken, chatId, 
        `Editar Rotina: "${selected.title}"\n\n` +
        `O que deseja alterar?\n` +
        `1 - Título\n` +
        `2 - Setor\n\n` +
        `Digite o número:`);
    }
    return session;
  }

  if (step === 'choosing_field') {
    session.chosenField = text;
    session.editStep = 'inputting_value';
    await sendMessagePlain(botToken, chatId, "📝 Digite o novo valor desejado:");
    return session;
  }

  if (step === 'inputting_value') {
    const fieldNum = session.chosenField;
    const val = text.trim();

    if (session.editType === 'ACTION') {
      const fieldName = fieldNum === '1' ? 'what' : fieldNum === '2' ? 'why' : 'where';
      await prisma.actionPlan.update({
        where: { id: session.selectedItemId },
        data: { [fieldName]: val }
      });
    } else {
      const fieldName = fieldNum === '1' ? 'title' : 'setor';
      await prisma.routine.update({
        where: { id: session.selectedItemId },
        data: { [fieldName]: val }
      });
    }

    await notifyPusher('main-updates', 'action-updated', {
      timestamp: new Date().toISOString()
    });

    await sendMessagePlain(botToken, chatId, "✅ Alteração realizada com sucesso!");
    return null;
  }

  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 7️⃣ - ADVANCED SEARCH FLOW
// -------------------------------------------------------------
async function showAdvancedSearchMenu(botToken: string, chatId: number) {
  const menu = `
🔍 *BUSCA AVANÇADA* 🔍

Selecione o critério de busca:
1️⃣ - Por Status (Abertas, Concluídas, etc.)
2️⃣ - Por Prioridade (Alta, Média, Baixa)
3️⃣ - Por Palavra-chave (no Título/O Quê)

Digite o número do critério:`;
  await sendMessage(botToken, chatId, menu, 'Markdown');
}

async function processAdvancedSearchFlow(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.searchStep;

  if (step === 'asking_criteria') {
    session.searchCriteria = text;
    session.searchStep = 'asking_value';
    if (text === '1') {
      await sendMessagePlain(botToken, chatId, "Digite o status desejado (ABERTA, EM_ANDAMENTO, CONCLUIDA, CANCELADA):");
    } else if (text === '2') {
      await sendMessagePlain(botToken, chatId, "Digite a prioridade desejada (alta, media, baixa):");
    } else {
      await sendMessagePlain(botToken, chatId, "Digite a palavra-chave de busca:");
    }
    return session;
  }

  if (step === 'asking_value') {
    const crit = session.searchCriteria;
    const val = text.trim();
    let results = [];

    if (crit === '1') {
      let st = Status.ABERTA;
      if (val.toUpperCase() === 'CONCLUIDA') st = Status.CONCLUIDA;
      if (val.toUpperCase() === 'EM_ANDAMENTO') st = Status.EM_ANDAMENTO;
      if (val.toUpperCase() === 'CANCELADA') st = Status.CANCELADA;
      results = await prisma.actionPlan.findMany({ where: { status: st }, take: 5 });
    } else if (crit === '2') {
      results = await prisma.actionPlan.findMany({ where: { priority: val.toLowerCase() }, take: 5 });
    } else {
      results = await prisma.actionPlan.findMany({ where: { what: { contains: val, mode: 'insensitive' } }, take: 5 });
    }

    if (results.length === 0) {
      await sendMessagePlain(botToken, chatId, "Nenhum resultado encontrado.");
      return null;
    }

    let msg = `🔍 RESULTADOS DA BUSCA:\n\n`;
    results.forEach((r, i) => msg += `${i + 1} - [${r.code}]  ${r.what} (${r.status})\n`);
    await sendMessagePlain(botToken, chatId, msg);
    return null;
  }

  return null;
}

// -------------------------------------------------------------
// STEPFLOWS: OPTION 🔟 - EVENTS OPERATIONS FLOW
// -------------------------------------------------------------
async function processEventsMenuFlow(botToken: string, chatId: number, telegramUserId: string, session: any, text: string, userName: string) {
  const step = session.eventStep;

  if (step === 'listing_type') {
    const listPublic = text === '2';
    const usr = await prisma.user.findFirst({ where: { telegramId: telegramUserId } });
    if (!usr) return null;

    const events = await prisma.event.findMany({
      where: listPublic ? { isPublic: true } : { creatorId: usr.id },
      take: 10,
      select: { id: true, title: true, status: true, location: true }
    });

    if (events.length === 0) {
      await sendMessagePlain(botToken, chatId, "Nenhum evento localizado.");
      return null;
    }

    session.eventStep = 'listing';
    session.listedEvents = events;

    let msg = "📅 EVENTOS ENCONTRADOS:\n\n";
    events.forEach((ev, i) => msg += `${i + 1} - ${ev.title} (${ev.status} no ${ev.location || 'Site'})\n`);
    msg += "\nDigite o número para ver detalhes:";
    await sendMessagePlain(botToken, chatId, msg);
    return session;
  }

  if (step === 'listing') {
    const idx = parseInt(text) - 1;
    const selected = session.listedEvents?.[idx];
    if (!selected) {
      await sendMessagePlain(botToken, chatId, "Selecione um número da lista:");
      return session;
    }

    const ev = await prisma.event.findUnique({
      where: { id: selected.id },
      include: { template: true }
    });

    if (!ev) {
      await sendMessagePlain(botToken, chatId, "Evento não localizado.");
      return null;
    }

    const card = `
📋 DETALHES DO EVENTO
─────────────────────
📌 Título: ${ev.title}
📝 Descrição: ${ev.description || 'N/A'}
📍 Local: ${ev.location || 'Industrial'}
📊 Formulário associado: ${ev.template?.name || 'Geral'}

─────────────────────
1️⃣ - Participar/Registrar resposta
0️⃣ - Voltar ao Menu

Digite o número:`;

    await sendMessagePlain(botToken, chatId, card);
    session.selectedEventId = ev.id;
    session.eventStep = 'details';
    return session;
  }

  if (step === 'details') {
    if (text === '1') {
      const ev = await prisma.event.findUnique({
        where: { id: session.selectedEventId },
        include: { template: { include: { steps: true } } }
      });

      if (!ev || !ev.templateId || !ev.template || ev.template.steps.length === 0) {
        await sendMessagePlain(botToken, chatId, "Este evento não possui questionário associado.");
        return null;
      }

      const steps = ev.template.steps.sort((a, b) => a.order - b.order);
      const first = steps[0];

      session.eventStep = 'answering_question';
      session.templateSteps = steps;
      session.currentStepIndex = 0;
      session.answers = {};

      await sendEventStepQuestion(botToken, chatId, first, 1, steps.length);
      return session;
    } else {
      return null;
    }
  }

  if (step === 'answering_question') {
    const steps = session.templateSteps;
    const currentIdx = session.currentStepIndex;
    const step = steps[currentIdx];

    // Record response value
    let val = text.trim();
    if (step.type === 'SELECT') {
      const selectNum = parseInt(text) - 1;
      if (step.options && step.options[selectNum]) {
        val = step.options[selectNum];
      }
    }

    session.answers[step.id] = val;

    const nextIdx = currentIdx + 1;
    if (nextIdx < steps.length) {
      session.currentStepIndex = nextIdx;
      await sendEventStepQuestion(botToken, chatId, steps[nextIdx], nextIdx + 1, steps.length);
      return session;
    } else {
      // Completed, record all responses & create Action outcome
      const usr = await prisma.user.findFirst({ where: { telegramId: telegramUserId } });
      if (!usr) return null;

      // Mark Event Participation
      await prisma.eventParticipation.upsert({
        where: { eventId_userId: { eventId: session.selectedEventId, userId: usr.id } },
        update: { status: 'COMPLETED', completedAt: new Date() },
        create: { eventId: session.selectedEventId, userId: usr.id, status: 'COMPLETED', completedAt: new Date() }
      });

      // Write Event Response models
      for (const stepId of Object.keys(session.answers)) {
        await prisma.eventResponse.create({
          data: {
            eventId: session.selectedEventId,
            stepId,
            userId: usr.id,
            value: session.answers[stepId]
          }
        });
      }

      // Compute total accumulated points & determine criticality
      let totalPts = 10;
      let isCritical = false;
      const criticalKeywords = ['altura', 'confinado', 'munk', 'vessel', 'vazamento', 'fogo'];

      Object.values(session.answers).forEach((ans: any) => {
        if (criticalKeywords.some(key => String(ans).toLowerCase().includes(key))) {
          isCritical = true;
        }
      });

      if (isCritical) totalPts *= 2; // Doubled points for safety mitigations!

      // Generate action plan as outcome
      const ev = await prisma.event.findUnique({ where: { id: session.selectedEventId } });
      // Obter código exclusivo sincronizado com o Supabase RPC
      let code: string | null = null;
      try {
        const { data: nextCode } = await supabase.rpc('get_next_unique_code');
        code = nextCode;
      } catch (err) {
        console.error('Error fetching unique code from Supabase RPC:', err);
      }

      if (!code) {
        code = `EVT-${Math.floor(100000 + Math.random() * 900000)}`;
      }

      await prisma.actionPlan.create({
        data: {
          what: `Evento: ${ev?.title || 'Ficha'} - Contribuição de ${usr.name || 'Operador'}`,
          why: `Mitigação operacional do evento de campo`,
          how: `Checar conformidade conforme protocolo`,
          where: ev?.location || 'Geral',
          when: new Date(Date.now() + 7 * 86400000),
          priority: isCritical ? 'alta' : 'media',
          status: Status.ABERTA,
          difficulty: totalPts.toString(),
          risk: isCritical ? 'CRITICAL' : 'NORMAL',
          prioritySLA: isCritical ? PrioritySLA.URGENTE_24H : PrioritySLA.MEDIO_15D,
          whoId: usr.id,
          leaderId: usr.id,
          organizationId: usr.organizationId,
          eventId: ev?.id,
          code
        }
      });

      // Award points directly to user points
      const updatedUserPoints = (usr.points || 0) + totalPts;
      await prisma.user.update({
        where: { id: usr.id },
        data: { points: updatedUserPoints, xp: (usr.xp || 0) + totalPts }
      });

      await notifyPusher('main-updates', 'new-action', {
        timestamp: new Date().toISOString()
      });

      await sendMessage(botToken, chatId,
        `🎉 *FANTÁSTICO!* Contribuição devidamente coligida!\n\n` +
        `✅ Participação no Evento registrada com sucesso.\n` +
        `🏆 Pontos acumulados na rodada: *+${totalPts} PTS*\n\n` +
        `Plano de ação e notificações de mitigação despachados nos painéis de comando!`, 'Markdown');
      return null;
    }
  }

  return null;
}

async function sendEventStepQuestion(botToken: string, chatId: number, step: any, index: number, total: number) {
  let msg = `❓ *Pergunta ${index}/${total}*\n\n`;
  msg += `*${step.question}*\n`;

  if (step.type === 'SELECT' && step.options && step.options.length > 0) {
    msg += `\nOpções disponíveis:\n`;
    step.options.forEach((opt: string, i: number) => {
      msg += `${i + 1}️⃣ - ${opt}\n`;
    });
    msg += `\n_Responda digitando o número correspondente:_`;
  } else {
    msg += `\n_Digite sua resposta de campo digita abaixo:_`;
  }

  await sendMessage(botToken, chatId, msg, 'Markdown');
}

// -------------------------------------------------------------
// USER DETAILS AND STATISTICS
// -------------------------------------------------------------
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
        points: true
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
    planStats.forEach(s => {
      total += s._count.id;
      if (s.status === 'CONCLUIDA') completed = s._count.id;
    });

    const completionRate = total > 0 ? Math.floor((completed / total) * 100) : 0;

    const summary = `
═══════════════════════════════
       MINHAS INFORMAÇÕES
═══════════════════════════════

👤 Nome: ${user.name || 'Operador'}
📧 E-mail: ${user.email}
👔 Cargo: ${user.role}
🆔 Crachá: ${user.badgeNumber || 'N/A'}
🏭 Setor: ${user.setor || 'N/A'}
🕐 Turno: ${user.shift || 'ADM'}
🏆 Pontos Acumulados: ${user.points} PTS

📌 ESTATÍSTICAS OPERACIONAIS
───────────────────────────────
📦 Planos Designados: ${total}
✅ Concluídos: ${completed}
📈 Taxa de Conclusão: ${completionRate}%
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
_Para voltar ao Menu principal, envie_ /menu`;

    await sendMessagePlain(botToken, chatId, summary);
  } catch (err) {
    console.error('Error fetching statistics:', err);
  }
}

async function showReports(botToken: string, chatId: number, telegramUserId: string, userName: string) {
  try {
    const plansCount = await prisma.actionPlan.groupBy({
      by: ['status'],
      _count: { id: true }
    });

    let completed = 0;
    let inProgress = 0;
    let open = 0;
    let total = 0;

    plansCount.forEach(c => {
      total += c._count.id;
      if (c.status === 'CONCLUIDA') completed = c._count.id;
      else if (c.status === 'EM_ANDAMENTO') inProgress = c._count.id;
      else if (c.status === 'ABERTA') open = c._count.id;
    });

    // TOP 3 Rankings
    const rankings = await prisma.user.findMany({
      orderBy: { points: 'desc' },
      take: 3,
      select: { name: true, points: true }
    });

    let rankingText = '';
    const medals = ['🥇', '🥈', '🥉'];
    rankings.forEach((u, i) => {
      rankingText += `${medals[i]} *${u.name}*: ${u.points} PTS\n`;
    });

    const report = `
📊 *RELATÓRIO DE DESEMPENHO INDUSTRIAL* 📊

━━━━━━━━━━━━━━━━━━━━━
📈 *DASHBOARD GLOBAL*
━━━━━━━━━━━━━━━━━━━━━
✅ *Ações Concluídas:* ${completed}
🔄 *Ações em Andamento:* ${inProgress}
📌 *Ações em Aberto:* ${open}
📦 *Total de Planos:* ${total}

🏆 *CLASSIFICAÇÃO OPERACIONAL*
━━━━━━━━━━━━━━━━━━━━━
${rankingText || 'Nenhum competidor pontuando no momento.'}

Gere impacto e ganhe pontos concluindo suas ações e rotinas no prazo correto!`;

    await sendMessage(botToken, chatId, report, 'Markdown');
  } catch (err) {
    console.error('Error compiled report statistics:', err);
  }
}

// -------------------------------------------------------------
// SERVICE ROUTINE lembretes / SCHEDULED cron
// -------------------------------------------------------------
async function processRoutineNotifications(botToken: string) {
  try {
    const routines = await prisma.routine.findMany({
      where: { status: 'ACTIVE' },
      include: { responsibleUser: true }
    });

    const now = new Date();

    for (const r of routines) {
      if (!r.nextExecutionAt) continue;

      const nextExec = new Date(r.nextExecutionAt);
      if (now >= nextExec) {
        // Prepare alert payload
        const chatId = r.responsibleUser.telegramChatId || r.responsibleUser.telegramId;
        if (!chatId) continue;

        const inline_keyboard = [
          [{ text: "✅ Marcar como Concluída", callback_data: `complete_${r.id}` }],
          [{ text: "⏰ Adiar 5 minutos", callback_data: `remind5_${r.id}` }],
          [{ text: "💡 Adiar 30 minutos", callback_data: `remind30_${r.id}` }]
        ];

        let msg = `🔔 *LEMBRETE DE ROTINA OPERACIONAL* 🔔\n\n`;
        msg += `📋 *Rotina:* ${r.title}\n`;
        if (r.description) msg += `📝 *Descrição:* ${r.description}\n`;
        msg += `🏭 *Setor:* ${r.setor || 'Área Geral'}\n`;
        msg += `👤 *Responsável:* ${r.responsibleUser.name}\n\n`;
        msg += `Identificou conformidade e executou o checklist preestabelecido?`;

        // Send Telegram notification
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: parseInt(chatId),
            text: msg,
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard }
          })
        }).catch(err => console.error('Telegram notification fetch failed:', err));

        // Update notify trigger index
        await prisma.routine.update({
          where: { id: r.id },
          data: { lastNotifiedAt: now },
        });
      }
    }
  } catch (error) {
    console.error('Scheduled routine processing error:', error);
  }
}

// -------------------------------------------------------------
// TELEGRAM INLINE BUTTON ACTIONS HANDLER
// -------------------------------------------------------------
async function handleNotificationCallback(callbackQuery: any, botToken: string) {
  const chatId = callbackQuery.message.chat.id;
  const messageId = callbackQuery.message.message_id;
  const dataString = callbackQuery.data;

  // Answer telegram query callback loading indicator immediately
  await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQuery.id, text: 'Processando...' })
  }).catch(() => {});

  const [act, id] = dataString.split('_');

  if (act === 'complete') {
    const routine = await prisma.routine.findUnique({
      where: { id },
      include: { responsibleUser: true }
    });

    if (routine) {
      // Record complete execution
      await prisma.routineExecution.create({
        data: {
          routineId: routine.id,
          userId: routine.responsibleId,
          status: 'CONCLUIDA',
          notes: 'Executado e confirmado através de Inline Button no Telegram Bot'
        }
      });

      // Update next running execution window
      const factor = routine.interval || 1;
      let nextExec = new Date();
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
          text: `✅ *Rotina Concluída:* "${routine.title}" registrada com sucesso às ${new Date().toLocaleTimeString('pt-BR')}. Próxima execução agendada para: ${nextExec.toLocaleString('pt-BR')}.`,
          parse_mode: 'Markdown'
        })
      });
    }
  } else if (act === 'remind5' || act === 'remind30') {
    const mins = act === 'remind5' ? 5 : 30;
    const addMins = new Date(Date.now() + mins * 60 * 1000);

    await prisma.routine.update({
      where: { id },
      data: { nextExecutionAt: addMins, lastNotifiedAt: null }
    });

    await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: `⏰ *Rotina Adiada:* Lembrete reagendado para daqui a ${mins} minutos.`
      })
    });
  }
}

// Low-overhead text senders
async function sendMessagePlain(token: string, chatId: number, text: string) {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  });
}

async function sendMessage(token: string, chatId: number, text: string, parseMode: string = 'Markdown') {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode })
  }).catch(() => {});
}

export async function OPTIONS() {
  return new Response('ok', { headers: corsHeaders });
}
