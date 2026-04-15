import { Telegraf } from 'telegraf';
import { prisma } from '@/lib/prisma';
import { GoogleGenAI } from "@google/genai";

const SYSTEM_PROMPT = `
Você é um assistente de automação industrial especializado em 5W2H e Gestão de Rotinas.
Sua tarefa é identificar se o usuário quer criar uma "ROTINA" (algo repetitivo) ou um "PLANO_DE_ACAO" (uma ação específica 5W2H).

Retorne APENAS um JSON válido.

Se for ROTINA:
{
  "type": "ROUTINE",
  "title": string,
  "description": string,
  "frequency": "DAILY" | "WEEKLY" | "MONTHLY",
  "setor": string,
  "items": string[]
}

Se for PLANO_DE_ACAO (Ação):
{
  "type": "ACTION",
  "what": string (O que será feito),
  "why": string (Por que será feito),
  "where": string (Onde será feito),
  "when": string (Data sugerida em formato YYYY-MM-DD),
  "how": string (Como será feito),
  "category": string,
  "prioritySLA": "URGENTE_24H" | "IMPORTANTE_7D" | "MEDIO_15D"
}

Exemplo de entrada Ação: "Criar ação para consertar vazamento na caldeira porque está perdendo pressão, no setor A, amanhã, usando solda fria, prioridade urgente"
`;

export async function POST(req: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const geminiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY || process.env.GEMINI_API_KEY;

  if (!token) {
    console.error('TELEGRAM_BOT_TOKEN is missing');
    return new Response('Telegram Bot Token not configured', { status: 500 });
  }

  if (!geminiKey) {
    console.error('GEMINI_API_KEY is missing');
    return new Response('Gemini API Key not configured', { status: 500 });
  }

  try {
    const bot = new Telegraf(token);
    const genAI = new GoogleGenAI(geminiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const body = await req.json();
    const message = body.message;
    if (!message || !message.text) return new Response('OK');

    const chatId = message.chat.id;
    const text = message.text;

    if (text === '/start') {
      await bot.telegram.sendMessage(chatId, 'Olá! Eu sou o seu assistente de produção.\n\nVocê pode:\n1. Criar **Rotinas** (ex: "Limpeza diária no setor A")\n2. Criar **Ações/Planos de Ação** (ex: "Criar ação para trocar lâmpada no corredor porque queimou, amanhã, prioridade urgente")');
      return new Response('OK');
    }

    const result = await model.generateContent([SYSTEM_PROMPT, text]);
    const responseText = result.response.text();
    const jsonStr = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
    const data = JSON.parse(jsonStr);

    const defaultUser = await prisma.user.findFirst();
    const defaultOrg = await prisma.organization.findFirst();

    if (!defaultUser || !defaultOrg) {
      await bot.telegram.sendMessage(chatId, 'Erro: Configuração de usuário/org pendente.');
      return new Response('OK');
    }

    if (data.type === 'ROUTINE') {
      const routine = await prisma.routine.create({
        data: {
          title: data.title,
          description: data.description || 'Via Telegram',
          setor: data.setor || 'Geral',
          frequency: data.frequency || 'DAILY',
          responsibleId: defaultUser.id,
          organizationId: defaultOrg.id,
          items: { create: (data.items || []).map((i: string) => ({ description: i })) }
        }
      });
      await bot.telegram.sendMessage(chatId, `✅ *Rotina Criada!*\n\n*Título:* ${routine.title}\n*Frequência:* ${routine.frequency}`, { parse_mode: 'Markdown' });
    } else if (data.type === 'ACTION') {
      const action = await prisma.actionPlan.create({
        data: {
          what: data.what,
          why: data.why || 'Não informado',
          where: data.where || 'Geral',
          when: data.when ? new Date(data.when) : new Date(),
          how: data.how || 'Não informado',
          category: data.category || 'Geral',
          prioritySLA: data.prioritySLA || 'MEDIO_15D',
          whoId: defaultUser.id,
          leaderId: defaultUser.id,
          organizationId: defaultOrg.id,
          status: 'EM_ANDAMENTO'
        }
      });
      await bot.telegram.sendMessage(chatId, `🚀 *Ação (5W2H) Criada!*\n\n*O que:* ${action.what}\n*Onde:* ${action.where}\n*Prazo:* ${action.when.toLocaleDateString()}`, { parse_mode: 'Markdown' });
    }

    return new Response('OK');
  } catch (error: any) {
    console.error('Bot Error:', error);
    return new Response('Error', { status: 500 });
  }
}
