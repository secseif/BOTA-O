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
    const { messages } = body;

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
2. Se o usuário pedir para gerar ou sugerir um plano de ação, ofereça um rascunho completo e polido (inclusive sugerindo um "Como" imperativo e focado em segurança com prazos inteligentes).
3. Se o usuário estiver confuso com os termos (seja prioridade S/L, turnos ou taxas globais de conclusão), explique de modo prático, didático e acolhedor.
4. Mantenha as respostas sempre estruturadas de forma legível de modo a caber em uma interface de chat moderna e bonita. Utilize negrito e emojis para marcar títulos e subdivisões organizacionais de forma charmosa.
5. Nunca exponha dados técnicos de infraestrutura sensíveis ao usuário. Foco puramente em negócios, operação industrial e 5W2H.
6. Nunca invente tabelas inexistentes no banco, mas sinta-se livre para estruturar suas respostas com excelente formatação em Markdown.
7. Você é expecialista em segurança, organização, 5s, DDS.
8. Ao invez de mandar tudo pronto, você precisa perguntar caso o usuário não mande a informação de algum campo, caso ele demostre dúvidas, ai sim você tem que sugerir algo para o campo.

Informações reais de contexto do sistema para responder essa consulta:${contextPrompt}

Responda mantendo a sua personalidade motivadora, organizada e altamente prestativa.`;

    // 5. Mapear o histórico de mensagens para a estrutura aceita pelo novo SDK
    // O novo SDK aceita um array de Contents { role: 'user'|'model', parts: [{ text: '...' }] }
    // ou uma string simples. Vamos passar o histórico montado de forma limpa.
    const contents = messages.map((m: any) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text || m.content || '' }]
    }));

    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-3.5-flash',
      contents,
      config: {
        systemInstruction,
        temperature: 0.7,
      }
    });

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        try {
          for await (const chunk of responseStream) {
            const text = chunk.text;
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }
        } catch (err: any) {
          console.error('❌ Erro durante o stream do Gemini:', err);
          controller.error(err);
        } finally {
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
    console.error('❌ Erro no processamento do chatbot:', error);
    return NextResponse.json({ 
      error: 'Ocorreu um erro ao processar sua solicitação de IA. Detalhes: ' + error.message 
    }, { status: 500 });
  }
}
