import { OpenAI } from 'openai';
import { prisma } from './prisma';
import { sendWhatsAppMessage } from './whatsapp';
import { sendTelegramMessage } from './telegram';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "",
});

const STEPS = [
  { key: 'what', question: 'O que será feito? (What)' },
  { key: 'why', question: 'Por que será feito? (Why)' },
  { key: 'where', question: 'Onde será feito? (Where)' },
  { key: 'when', question: 'Quando será feito? (When - Ex: Amanhã, Próxima segunda, ou 2024-12-31)' },
  { key: 'who', question: 'Quem é o responsável? (Who)' },
  { key: 'how', question: 'Como será feito? (How)' },
];

export async function handleBotMessage(from: string, message: string, platform: 'whatsapp' | 'telegram' = 'whatsapp') {
  console.log(`Handling message from ${from} via ${platform}: ${message}`);
  
  const sendMessage = async (to: string, text: string) => {
    if (platform === 'whatsapp') {
      await sendWhatsAppMessage(to, text);
    } else if (platform === 'telegram') {
      await sendTelegramMessage(to, text);
    }
  };

  if (!process.env.OPENAI_API_KEY) {
    console.error('OPENAI_API_KEY is missing');
    await sendMessage(from, 'Erro: Chave da OpenAI não configurada no servidor.');
    return;
  }

  // 1. Find or create user
  let user;
  try {
    if (platform === 'whatsapp') {
      user = await prisma.user.findFirst({ where: { whatsapp: from } });
    } else {
      user = await prisma.user.findFirst({ where: { telegramChatId: from } });
    }
  } catch (error: any) {
    console.error('Prisma Error (User Find):', error.message);
    await sendMessage(from, 'Erro ao acessar o banco de dados.');
    return;
  }

  // 2. Find or create conversation
  let conversation;
  try {
    if (platform === 'whatsapp') {
      conversation = await prisma.conversation.findUnique({ where: { whatsapp: from } });
    } else {
      conversation = await prisma.conversation.findUnique({ where: { telegramChatId: from } });
    }

    if (!conversation) {
      console.log(`Creating new conversation for ${from} via ${platform}`);
      conversation = await prisma.conversation.create({
        data: { 
          whatsapp: platform === 'whatsapp' ? from : null,
          telegramChatId: platform === 'telegram' ? from : null,
          state: user ? 'IDLE' : 'REGISTERING_FIRST_NAME', 
          data: {} 
        },
      });
      
      if (!user) {
        await sendMessage(from, 'Olá! Bem-vindo ao sistema de Gestão 5W1H. 🚀\n\nVi que é sua primeira vez por aqui. Vamos fazer seu cadastro rápido.\n\nQual o seu *primeiro nome*?');
        return;
      }
    }
  } catch (error: any) {
    console.error('Prisma Error (Conversation):', error.message);
    await sendMessage(from, 'Erro ao acessar o estado da conversa.');
    return;
  }

  const state = conversation.state;
  const data = (conversation.data as any) || {};

  // 3. Handle Registration
  if (state === 'REGISTERING_FIRST_NAME') {
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { state: 'REGISTERING_LAST_NAME', data: { firstName: message } },
    });
    await sendMessage(from, `Legal, ${message}! E qual o seu *sobrenome*?`);
    return;
  }

  if (state === 'REGISTERING_LAST_NAME') {
    data.lastName = message;
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { state: 'REGISTERING_BIRTHDAY', data: data },
    });
    await sendMessage(from, 'Perfeito. Agora, qual a sua *data de nascimento*? (Pode digitar como 31/12/1990 ou 1990-12-31)');
    return;
  }

  if (state === 'REGISTERING_BIRTHDAY') {
    try {
      // Use AI to parse the date
      const dateParser = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Extraia a data de nascimento da frase do usuário. Retorne APENAS a data no formato YYYY-MM-DD. Se não conseguir identificar, retorne "INVALID".' },
          { role: 'user', content: `Frase: "${message}"` },
        ],
      });
      
      const parsedDate = dateParser.choices[0].message.content?.trim();
      if (!parsedDate || parsedDate === 'INVALID' || isNaN(new Date(parsedDate).getTime())) {
        await sendMessage(from, 'Não consegui entender essa data. 📅\n\nPode digitar novamente? (Ex: 31/12/1990)');
        return;
      }

      const birthDate = new Date(parsedDate);
      const today = new Date();
      let age = today.getFullYear() - birthDate.getFullYear();
      const m = today.getMonth() - birthDate.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
      }

      user = await prisma.user.create({
        data: {
          whatsapp: platform === 'whatsapp' ? from : null,
          telegramChatId: platform === 'telegram' ? from : null,
          firstName: data.firstName,
          lastName: data.lastName,
          name: `${data.firstName} ${data.lastName}`,
          email: `${from}@${platform}.com`,
          role: 'OPERADOR_I',
          birthDate: birthDate,
          age: age,
        },
      });

      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { state: 'IDLE', data: {} },
      });

      await sendMessage(from, `Cadastro concluído, ${data.firstName}! 🎉\n\nIdentifiquei que você tem ${age} anos.\n\nAgora você já pode gerenciar seus planos de ação. Digite "Abrir plano" para começar ou "Fechar plano" para concluir um existente.`);
    } catch (error: any) {
      console.error('Error registering user:', error.message);
      await sendMessage(from, 'Ops, tive um problema ao salvar seu cadastro. Vamos tentar a data de nascimento novamente?');
    }
    return;
  }

  // 4. Process message based on state
  if (state === 'IDLE') {
    const lowerMsg = message.toLowerCase();
    if (lowerMsg.includes('abrir') || lowerMsg.includes('novo') || lowerMsg.includes('criar')) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { state: 'OPENING_WHAT', data: {} },
      });
      await sendMessage(from, 'Vamos abrir um novo plano de ação! 📝\n\n' + STEPS[0].question);
      return;
    }

    if (lowerMsg.includes('fechar') || lowerMsg.includes('concluir') || lowerMsg.includes('finalizar')) {
      if (!user) return;

      const openPlans = await prisma.actionPlan.findMany({
        where: { whoId: user.id, status: { not: 'FECHADA' } },
        take: 10,
        orderBy: { createdAt: 'desc' }
      });

      if (openPlans.length === 0) {
        await sendMessage(from, 'Você não possui planos de ação abertos no momento. Que tal criar um novo? Digite "Abrir plano".');
        return;
      }

      const plansList = openPlans.map((p, i) => `${i + 1}. ${p.what}`).join('\n');
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { state: 'CLOSING', data: { openPlans: openPlans.map(p => p.id) } },
      });
      await sendMessage(from, `Qual plano você deseja fechar? ✅\n\n${plansList}\n\nResponda apenas com o número.`);
      return;
    }

    // Default response using OpenAI
    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: `Você é um assistente de gestão de planos de ação 5W1H para a empresa. 
          Seu nome é Bot Gestor. 
          O usuário atual se chama ${user?.name || 'Colega'}.
          Ajude o usuário a abrir ou fechar planos. 
          - Se ele quiser abrir um plano, oriente-o a escrever "Abrir plano". 
          - Se quiser fechar, oriente-o a escrever "Fechar plano".
          Seja cordial, profissional e use emojis moderadamente.` },
          { role: 'user', content: message },
        ],
      });

      await sendMessage(from, response.choices[0].message.content || 'Olá! Como posso ajudar com seus planos de ação hoje?');
    } catch (error: any) {
      console.error('OpenAI Error:', error.message);
      await sendMessage(from, 'Olá! Sou seu assistente de gestão. Digite "Abrir plano" para criar um novo ou "Fechar plano" para concluir um existente.');
    }
    return;
  }

  // 5. Handle Opening State Machine
  if (state.startsWith('OPENING_')) {
    const currentStepIndex = STEPS.findIndex(s => `OPENING_${s.key.toUpperCase()}` === state);
    const currentStep = STEPS[currentStepIndex];
    
    // Special handling for date (WHEN)
    if (currentStep.key === 'when') {
      try {
        const dateParser = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: 'Extraia a data da frase do usuário. Retorne APENAS a data no formato YYYY-MM-DD. Se não conseguir identificar, retorne "INVALID".' },
            { role: 'user', content: `Hoje é ${new Date().toISOString().split('T')[0]}. Frase: "${message}"` },
          ],
        });
        
        const parsedDate = dateParser.choices[0].message.content?.trim();
        if (!parsedDate || parsedDate === 'INVALID' || isNaN(new Date(parsedDate).getTime())) {
          await sendMessage(from, 'Não consegui entender essa data. 📅\n\nPode digitar novamente? (Ex: 2024-12-31 ou "próxima sexta")');
          return;
        }
        data[currentStep.key] = parsedDate;
      } catch (error) {
        data[currentStep.key] = message;
      }
    } else {
      data[currentStep.key] = message;
    }

    if (currentStepIndex < STEPS.length - 1) {
      // Go to next step
      const nextStep = STEPS[currentStepIndex + 1];
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { 
          state: `OPENING_${nextStep.key.toUpperCase()}`,
          data: data
        },
      });
      await sendMessage(from, nextStep.question);
    } else {
      // Final step reached, create the plan
      try {
        if (!user) return;

        await prisma.actionPlan.create({
          data: {
            what: data.what,
            why: data.why,
            where: data.where,
            when: new Date(data.when),
            whoId: user.id,
            leaderId: user.id,
            how: data.how,
            status: 'ABERTA',
            prioritySLA: 'MEDIO_15D',
          },
        });

        await prisma.conversation.update({
          where: { id: conversation.id },
          data: { state: 'IDLE', data: {} },
        });

        await sendMessage(from, '✅ *Plano de ação aberto com sucesso!* \n\nVocê já pode visualizá-lo no dashboard do sistema.');
      } catch (error) {
        console.error('Error creating plan:', error);
        await sendMessage(from, 'Ocorreu um erro ao salvar o plano. Vamos recomeçar? Digite "Abrir plano" quando estiver pronto.');
        await prisma.conversation.update({
          where: { id: conversation.id },
          data: { state: 'IDLE', data: {} },
        });
      }
    }
    return;
  }

  // 6. Handle Closing State
  if (state === 'CLOSING') {
    const index = parseInt(message) - 1;
    const openPlansIds = data.openPlans || [];

    if (isNaN(index) || index < 0 || index >= openPlansIds.length) {
      await sendMessage(from, 'Opção inválida. ❌\n\nPor favor, responda apenas com o número do plano da lista acima.');
      return;
    }

    try {
      const planId = openPlansIds[index];
      await prisma.actionPlan.update({
        where: { id: planId },
        data: { status: 'FECHADA' },
      });

      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { state: 'IDLE', data: {} },
      });

      await sendMessage(from, '✅ *Plano de ação concluído com sucesso!* \n\nBom trabalho! Deseja fazer mais alguma coisa?');
    } catch (error) {
      console.error('Error closing plan:', error);
      await sendMessage(from, 'Erro ao fechar o plano. Tente novamente mais tarde.');
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { state: 'IDLE', data: {} },
      });
    }
    return;
  }
}
