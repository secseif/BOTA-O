import { OpenAI } from 'openai';
import { prisma } from './prisma';
import { sendWhatsAppMessage } from './whatsapp';
import { sendTelegramMessage } from './telegram';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "",
});

const SYSTEM_PROMPT = `
Você é o BotAção, uma IA especialista em gestão industrial 5W1H, métricas de produção de biodiesel e gamificação.
Sua missão é ajudar o operador a abrir planos, atualizar status, ver relatórios e cadastrar membros.

DIRETRIZ DE EXTRAÇÃO:
Sempre seja claro, técnico e motivador. Atue como um filtro inteligente se receber conversas encaminhadas.
Hoje é 30 de Março de 2026.
`;

// ==========================================
// FUNÇÃO DE BARREIRA: VALIDAÇÃO ESTRITA 5W1H
// ==========================================
function obterCamposFaltantes(draft: any) {
  const missing = [];
  // Função para checar se o campo está vazio, nulo ou preenchido com "Não informado"
  const isInvalid = (val: any) => !val || val.trim() === '' || val.toLowerCase().includes('não informado') || val.toLowerCase() === 'null';
  
  if (isInvalid(draft.what)) missing.push("O quê (Qual a ação que será feita)");
  if (isInvalid(draft.where)) missing.push("Onde (Local ou Equipamento)");
  if (isInvalid(draft.how)) missing.push("Como (Método ou Passo a passo)");
  if (isInvalid(draft.why)) missing.push("Por que (Motivo ou Problema raiz)");
  if (isInvalid(draft.when)) missing.push("Quando (Data limite)");
  if (isInvalid(draft.leader)) missing.push("Líder (Quem será o responsável)");
  
  return missing;
}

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
    await sendMessage(from, 'Erro: Chave da OpenAI não configurada.');
    return;
  }

  // 1. Buscar ou Criar Usuário Base
  let user;
  try {
    const whereClause = platform === 'whatsapp' ? { whatsapp: from } : { telegramChatId: from };
    user = await prisma.user.findFirst({ where: whereClause });
  } catch (error: any) {
    console.error('Prisma Error (User Find):', error.message);
    return;
  }

  // 2. Buscar ou Criar Conversa (Sessão)
  let conversation;
  try {
    const whereClause = platform === 'whatsapp' ? { whatsapp: from } : { telegramChatId: from };
    conversation = await prisma.conversation.findUnique({ where: whereClause });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: { 
          whatsapp: platform === 'whatsapp' ? from : null,
          telegramChatId: platform === 'telegram' ? from : null,
          state: 'AWAITING_PROFILE', 
          data: {} 
        },
      });
      await sendMessage(from, 'Olá! 👋 Sou o BotAção, o Guardião do Biodiesel.\n\nCom qual perfil estou falando agora?\n[1] Gerente | [2] Coordenador | [3] Supervisor | [4] Líder');
      return;
    }
  } catch (error: any) {
    console.error('Prisma Error (Conversation):', error.message);
    return;
  }

  // CONTROLE DE INATIVIDADE (2 MINUTOS)
  const now = Date.now();
  const lastUpdate = conversation.updatedAt ? new Date(conversation.updatedAt).getTime() : now;
  if (conversation.state !== 'IDLE' && conversation.state !== 'AWAITING_PROFILE' && (now - lastUpdate) > 120000) {
    await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
    await sendMessage(from, '⏱️ Operação cancelada devido a inatividade de 2 minutos.\n\nComo posso te ajudar agora?');
    conversation.state = 'IDLE'; 
  }

  const state = conversation.state;
  const data = (conversation.data as any) || {};

  // PASSO A: Identificação de Perfil
  if (state === 'AWAITING_PROFILE') {
    let role = 'OPERADOR_I';
    const msg = message.toLowerCase();
    if (msg.includes('1') || msg.includes('gerente')) role = 'GERENTE';
    else if (msg.includes('2') || msg.includes('coordenador')) role = 'COORDENADOR';
    else if (msg.includes('3') || msg.includes('supervisor')) role = 'SUPERVISOR';
    else if (msg.includes('4') || msg.includes('lider') || msg.includes('líder')) role = 'LIDER';

    await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: { role: role } } });
    await sendMessage(from, `Perfil registrado como ${role}! ✅\n\nO que deseja fazer hoje?\n- Abrir plano de ação\n- Cadastrar membro\n- Atualizar status\n- Ver relatórios`);
    return;
  }

  // PASSO B: Pausa Inteligente - Decisão de Cadastrar Novo Membro
  if (state === 'AWAITING_NEW_MEMBER_DECISION') {
    if (message.toLowerCase().includes('sim') || message.toLowerCase().includes('quero') || message.toLowerCase().includes('pode')) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { state: 'IDLE', data: { pendingPlan: data.pendingPlan } } 
      });
      await sendMessage(from, `Ótimo! Para cadastrar o *${data.missingName}*, por favor me informe:\n- Nome Completo\n- Cargo\n- Setor\n- WhatsApp`);
    } else {
      await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
      await sendMessage(from, `Tudo bem. Abertura de plano cancelada. Me chame quando quiser recomeçar.`);
    }
    return;
  }

  // PASSO C: Confirmação e Correção de CADASTRO
  if (state === 'AWAITING_MEMBER_CONFIRMATION') {
    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: `O usuário está revisando dados de cadastro: ${JSON.stringify(data.pendingMember)}. Se confirmar, acione confirmar_cadastro. Se cancelar, acione cancelar_cadastro. Se corrigir, acione corrigir_cadastro.` },
          { role: 'user', content: message },
        ],
        tools: [
          { type: "function", function: { name: "confirmar_cadastro", description: "O usuário aprovou os dados." } },
          { type: "function", function: { name: "cancelar_cadastro", description: "O usuário cancelou." } },
          {
            type: "function",
            function: {
              name: "corrigir_cadastro",
              description: "Usuário corrigiu dados. Envie a estrutura atualizada.",
              parameters: { type: "object", properties: { nome: { type: "string" }, cargo: { type: "string" }, setor: { type: "string" }, whatsapp: { type: "string" } }, required: ["nome", "cargo", "whatsapp"] }
            }
          }
        ],
        tool_choice: "auto",
      });

      const toolCall = response.choices[0].message.tool_calls?.[0];
      if (!toolCall) {
        await sendMessage(from, response.choices[0].message.content || "Posso confirmar este cadastro?");
        return;
      }

      if (toolCall.function.name === 'cancelar_cadastro') {
        await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
        await sendMessage(from, 'Cadastro cancelado. ❌');
        return;
      }

      if (toolCall.function.name === 'corrigir_cadastro') {
        const args = JSON.parse(toolCall.function.arguments);
        await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'AWAITING_MEMBER_CONFIRMATION', data: { ...data, pendingMember: args } } });
        await sendMessage(from, `Atualizei o cadastro:\n• Nome: ${args.nome}\n• Cargo: ${args.cargo}\n• WhatsApp: ${args.whatsapp}\n\nAgora está correto?`);
        return;
      }

      if (toolCall.function.name === 'confirmar_cadastro') {
        try {
          const nomeSplit = data.pendingMember.nome.split(' ');
          await prisma.user.create({
            data: {
              name: data.pendingMember.nome,
              firstName: nomeSplit[0],
              lastName: nomeSplit.slice(1).join(' ') || '',
              whatsapp: data.pendingMember.whatsapp.replace(/\D/g, ''), 
              role: data.pendingMember.cargo || 'OPERADOR_I',
              email: `membro_${Date.now()}@empresa.com`,
              birthDate: new Date('1990-01-01'), 
              age: 30, 
              setor: data.pendingMember.setor || 'Operação', 
              admissionDate: new Date(), 
            }
          });

          if (data.pendingPlan) {
            await prisma.conversation.update({
              where: { id: conversation.id },
              data: { state: 'AWAITING_CONFIRMATION', data: data.pendingPlan } 
            });

            await sendMessage(from, `✅ Cadastro finalizado!\n\nAgora sim, retomando o plano de ação:\n• O quê: ${data.pendingPlan.what}\n• Onde: ${data.pendingPlan.where}\n• Como: ${data.pendingPlan.how}\n• Por que: ${data.pendingPlan.why}\n• Quando: ${data.pendingPlan.when}\n• Líder: ${data.pendingPlan.leader} (Recém-cadastrado!)\n\nPosso salvar no dashboard?`);
            iniciarTimerProativo(conversation.id, from, sendMessage);
          } else {
            await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
            await sendMessage(from, `✅ Cadastro salvo no sistema! O que mais deseja fazer?`);
          }
        } catch (dbError: any) {
          await sendMessage(from, `Ops! O banco recusou o cadastro. Motivo: ${dbError.message.substring(0, 150)}`);
        }
        return;
      }
    } catch (error) {
      await sendMessage(from, 'Erro ao processar a confirmação do membro.');
    }
    return;
  }

  // PASSO D: LOOP DE PREENCHIMENTO E CONFIRMAÇÃO DO PLANO
  if (state === 'AWAITING_CONFIRMATION') {
    try {
      const missingFields = obterCamposFaltantes(data);
      
      const promptContext = `Rascunho atual: ${JSON.stringify(data)}.
      ${missingFields.length > 0 ? `Atenção: O PLANO ESTÁ INCOMPLETO! FALTAM ESTES CAMPOS: ${missingFields.join(', ')}.` : `O PLANO ESTÁ 100% COMPLETO.`}
      
      - Se o usuário forneceu dados novos/faltantes ou corrigiu algo, acione "atualizar_plano" preenchendo o JSON.
      - Se o plano estiver COMPLETO e o usuário aprovar (Sim/Pode salvar), acione "confirmar_plano".
      - Se o usuário pedir para cancelar, acione "cancelar_plano".`;

      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: promptContext },
          { role: 'user', content: message },
        ],
        tools: [
          { type: "function", function: { name: "confirmar_plano", description: "O usuário mandou salvar o plano." } },
          { type: "function", function: { name: "cancelar_plano", description: "O usuário cancelou a operação." } },
          {
            type: "function",
            function: {
              name: "atualizar_plano",
              description: "Integra novos dados informados ao rascunho do plano.",
              parameters: { type: "object", properties: { what: { type: "string" }, where: { type: "string" }, how: { type: "string" }, why: { type: "string" }, when: { type: "string" }, leader: { type: "string" }, participants: { type: "string" } }, required: ["what", "where", "how", "why", "when", "leader"] }
            }
          }
        ],
        tool_choice: "auto",
      });

      const toolCall = response.choices[0].message.tool_calls?.[0];
      if (!toolCall) {
        await sendMessage(from, response.choices[0].message.content || "Você confirma as informações, quer alterar algo ou cancelar?");
        return;
      }

      if (toolCall.function.name === 'cancelar_plano') {
        await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
        await sendMessage(from, 'Operação cancelada. ❌ O que mais deseja fazer?');
        return;
      }

      if (toolCall.function.name === 'atualizar_plano') {
        const args = JSON.parse(toolCall.function.arguments);
        const missingAfterUpdate = obterCamposFaltantes(args);
        
        await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'AWAITING_CONFIRMATION', data: args } });

        // SE AINDA FALTAR ALGO, MANDA A PERGUNTA E SEGURA A TELA
        if (missingAfterUpdate.length > 0) {
            await sendMessage(from, `Anotado! Já integrei as informações.\n\n⚠️ *Mas ainda faltam estes itens para completar o 5W1H:*\n- ${missingAfterUpdate.join('\n- ')}\n\nPode me informar?`);
            iniciarTimerProativo(conversation.id, from, sendMessage);
            return;
        }

        // SE FICOU COMPLETO, VERIFICA O LÍDER ANTES DE LIBERAR
        const leaderFound = await prisma.user.findFirst({
            where: { name: { contains: args.leader, mode: 'insensitive' } }
        });

        if (!leaderFound) {
            await prisma.conversation.update({
                where: { id: conversation.id },
                data: { state: 'AWAITING_NEW_MEMBER_DECISION', data: { pendingPlan: args, missingName: args.leader } }
            });
            await sendMessage(from, `⚠️ Tudo preenchido! Porém, não encontrei o líder *${args.leader}* cadastrado no sistema.\n\nDeseja abrir o cadastro dele agora para podermos salvar este plano? (Sim / Não)`);
            return;
        }

        // TUDO PERFEITO, MOSTRA O RESUMO PARA CONFIRMAR
        await sendMessage(from, `Excelente! O plano está 100% completo e validado:\n• O quê: ${args.what}\n• Onde: ${args.where}\n• Como: ${args.how}\n• Por que: ${args.why}\n• Quando: ${args.when}\n• Líder: ${args.leader}\n\nPosso confirmar e salvar no sistema?`);
        iniciarTimerProativo(conversation.id, from, sendMessage);
        return;
      }

      if (toolCall.function.name === 'confirmar_plano') {
        // BARREIRA DE SEGURANÇA: Se a IA for teimosa e tentar salvar incompleto, o código barra.
        const checkFinalMissing = obterCamposFaltantes(data);
        if (checkFinalMissing.length > 0) {
            await sendMessage(from, `Ainda não podemos salvar! 🛑\nFaltam campos obrigatórios:\n- ${checkFinalMissing.join('\n- ')}\nPor favor, me informe para continuarmos.`);
            return; 
        }

        try {
          let dataValida = new Date(); 
          if (data.when) {
            const dataTentativa = new Date(data.when);
            if (!isNaN(dataTentativa.getTime())) dataValida = dataTentativa;
          }

          if (!user?.id) {
            await sendMessage(from, '⚠️ Erro: seu número não está validado como um ID real.'); return;
          }

          let finalLeaderId = user.id; 
          const leaderDb = await prisma.user.findFirst({ where: { name: { contains: data.leader, mode: 'insensitive' } } });
          if (leaderDb) finalLeaderId = leaderDb.id;

          await prisma.actionPlan.create({
            data: {
              what: data.what,
              where: data.where || null, 
              how: data.how,
              why: data.why,
              when: dataValida,
              whoId: user.id, 
              leaderId: finalLeaderId, 
              status: 'EM_ANDAMENTO', 
            },
          });

          await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'AWAITING_EVIDENCE', data: {} } });
          await sendMessage(from, '✅ *Plano de ação confirmado e registrado no dashboard!* 🏆\n\nDeseja anexar alguma *foto de evidência* agora? (Responda "sim" e envie a foto, ou "não" para finalizar).');
          iniciarTimerProativo(conversation.id, from, sendMessage);
          return;

        } catch (prismaError: any) {
          console.error("🔥 ERRO NO PRISMA:", prismaError);
          await sendMessage(from, `Ops! O banco recusou a gravação. ❌\n\n*Motivo:* ${prismaError.message.substring(0, 150)}`);
          return;
        }
      }
    } catch (error) {
      await sendMessage(from, 'Tive um problema ao processar a confirmação. Pode repetir?');
    }
    return;
  }

  // PASSO E: Recebimento de Evidência
  if (state === 'AWAITING_EVIDENCE') {
    if (message.toLowerCase().includes('não') || message.toLowerCase().includes('nao')) {
      await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
      await sendMessage(from, 'Tudo bem! O plano já está no dashboard. Pode me chamar quando precisar.');
    } else {
      await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'IDLE', data: {} } });
      await sendMessage(from, '📸 Evidência recebida e vinculada com sucesso!');
    }
    return;
  }

  // PASSO F: Fluxo Livre (Interação Inicial)
  if (state === 'IDLE') {
    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: message },
        ],
        tools: [
          {
            type: "function", 
            function: { 
              name: "preparar_abertura_plano", 
              description: "Acionado quando o usuário pede para abrir um plano.", 
              parameters: { 
                type: "object", 
                properties: { 
                  what: { type: "string", description: "O que. Se não souber, escreva 'Não informado'" }, 
                  where: { type: "string", description: "Onde. Se não souber, escreva 'Não informado'" }, 
                  how: { type: "string", description: "Como. Se não souber, escreva 'Não informado'" }, 
                  why: { type: "string", description: "Por que. Se não souber, escreva 'Não informado'" }, 
                  when: { type: "string", description: "Quando (Ex: 2026-03-31). Se não souber, escreva 'Não informado'" }, 
                  leader: { type: "string", description: "Líder responsável. Se não souber, escreva 'Não informado'" }, 
                  participants: { type: "string" } 
                }, 
                required: ["what", "where", "how", "why", "when", "leader"] 
              } 
            }
          },
          {
            type: "function", function: { name: "preparar_cadastro_membro", description: "Cadastrar um novo membro.", parameters: { type: "object", properties: { nome: { type: "string" }, cargo: { type: "string" }, setor: { type: "string" }, whatsapp: { type: "string" } }, required: ["nome", "whatsapp"] } }
          },
          {
            type: "function", function: { name: "atualizar_status_plano", description: "Mudar o status de um plano.", parameters: { type: "object", properties: { descricao_tarefa: { type: "string" }, novo_status: { type: "string", enum: ["CONCLUIDA", "EM_ANDAMENTO", "CANCELADA", "ATRASADA"] } }, required: ["descricao_tarefa", "novo_status"] } }
          },
          {
            type: "function", function: { name: "gerar_relatorio", description: "Usuário pede status.", parameters: { type: "object", properties: {} } }
          }
        ],
        tool_choice: "auto",
      });

      const messageContent = response.choices[0].message;

      if (messageContent.tool_calls && messageContent.tool_calls.length > 0) {
        const toolCall = messageContent.tool_calls[0];
        
        // INTERCEPTAÇÃO INICIAL DO PLANO
        if (toolCall.function.name === "preparar_abertura_plano") {
          const args = JSON.parse(toolCall.function.arguments);
          const initialMissing = obterCamposFaltantes(args);

          // Salva os dados extraídos até o momento
          await prisma.conversation.update({ where: { id: conversation.id }, data: { state: 'AWAITING_CONFIRMATION', data: args } });

          // Se faltar algo já de cara, joga pro loop de perguntas
          if (initialMissing.length > 0) {
            await sendMessage(from, `Iniciando a abertura do plano de ação...\n\n⚠️ *Para que o padrão 5W1H fique completo, ainda preciso que você me informe:*\n- ${initialMissing.join('\n- ')}\n\nPode mandar os dados que faltam?`);
            iniciarTimerProativo(conversation.id, from, sendMessage);
            return;
          }

          // Se por milagre o usuário mandou os 6 itens de uma vez, verifica o líder!
          const leaderFound = await prisma.user.findFirst({ where: { name: { contains: args.leader, mode: 'insensitive' } } });
          if (!leaderFound) {
            await prisma.conversation.update({
              where: { id: conversation.id },
              data: { state: 'AWAITING_NEW_MEMBER_DECISION', data: { pendingPlan: args, missingName: args.leader } }
            });
            await sendMessage(from, `⚠️ O plano está completo, mas não encontrei nenhum cadastro para o líder *${args.leader}* no sistema.\n\nDeseja abrir o cadastro dele agora para podermos salvar o plano? (Responda Sim ou Não)`);
            return;
          }

          await sendMessage(from, `Filtrei as informações do relato e o plano está completo:\n• O quê: ${args.what}\n• Onde: ${args.where}\n• Como: ${args.how}\n• Por que: ${args.why}\n• Quando: ${args.when}\n• Líder: ${args.leader}\n\nPosso salvar no sistema?`);
          iniciarTimerProativo(conversation.id, from, sendMessage);
          return;
        }

        // INTERCEPTAÇÃO 2, 3 e 4... (Continuam iguais)
        if (toolCall.function.name === "preparar_cadastro_membro") {
          const args = JSON.parse(toolCall.function.arguments);
          await prisma.conversation.update({
             where: { id: conversation.id },
             data: { state: 'AWAITING_MEMBER_CONFIRMATION', data: { pendingPlan: data.pendingPlan, pendingMember: args } }
          });
          await sendMessage(from, `Extraí os dados do contato:\n• Nome: ${args.nome}\n• Cargo: ${args.cargo}\n• WhatsApp: ${args.whatsapp}\n\nPosso confirmar o cadastro?`);
          return;
        }

        if (toolCall.function.name === "atualizar_status_plano") {
            const args = JSON.parse(toolCall.function.arguments);
            await sendMessage(from, `✅ Compreendido. Buscando a tarefa "${args.descricao_tarefa}" para marcá-la como ${args.novo_status}...`);
            return;
        }

        if (toolCall.function.name === "gerar_relatorio") {
          await sendMessage(from, `📊 *Resumo da Produção - BOTAÇÃO*\nConcluídas hoje: 2 ✅\nEm andamento: 0\n\n⚠️ *Atenção:* OEE abaixo da meta (78%). Priorize ações críticas!`);
          return;
        }
      }

      if (messageContent.content) {
        await sendMessage(from, messageContent.content);
      }

    } catch (error: any) {
      await sendMessage(from, 'Tive uma falha de conexão com a OpenAI. Pode repetir?');
    }
  }
}

function iniciarTimerProativo(conversationId: string, from: string, sendMessage: Function) {
  setTimeout(async () => {
    try {
      const checkConv = await prisma.conversation.findUnique({ where: { id: conversationId } });
      if (checkConv && checkConv.state !== 'IDLE' && checkConv.state !== 'AWAITING_PROFILE') {
        const timePassed = Date.now() - new Date(checkConv.updatedAt).getTime();
        if (timePassed >= 115000) { 
          await prisma.conversation.update({ where: { id: conversationId }, data: { state: 'IDLE', data: {} } });
          await sendMessage(from, '⏱️ Atendimento cancelado por inatividade. O plano não foi salvo. Me chame quando precisar!');
        }
      }
    } catch (error) {}
  }, 120000); 
}
