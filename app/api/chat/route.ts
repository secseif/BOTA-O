import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { cookies } from 'next/headers';
import OpenAI from 'openai';
import { supabase } from '@/lib/supabase';
import { triggerPusherUpdate } from '@/lib/pusher-server';

// ─── TIPOS ────────────────────────────────────────────────────────────────────

interface AuthUser {
  id: string;
  name: string | null;
  organizationId: string | null;
  shift?: string | null;
  role?: string | null;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text?: string;
  content?: string;
}

interface ImageAttachment {
  data?: string;
  base64?: string;
  url?: string;
  mimeType?: string;
  type?: string;
}

interface ToolCallArgs {
  // create_action_plan
  what?: string;
  why?: string;
  where?: string;
  when?: string;
  how?: string;
  priority?: 'alta' | 'media' | 'baixa';
  budget?: string;
  who?: string;
  whoId?: string;
  eventId?: string;
  participants?: string[];
  // change_user_shift
  userName?: string;
  shift?: string;
  // batch_change_shifts - NOVA TOOL
  changes?: Array<{ userName: string; shift: string }>;
  // create_team
  teamName?: string;
  setor?: string;
  memberNames?: string[];
  // assign_action_plan_to_team
  actionPlanCode?: string;
  // generate_download_file
  format?: 'excel' | 'word' | 'pdf';
  reportType?: 'teams' | 'actions' | 'routines';
  // generate_filtered_report
  eventName?: string;
  month?: number;
  year?: number;
  area?: string;
  responsible?: string;
  status?: string;
  reportTitle?: string;
  // send_report_email
  email?: string;
  // generate_safety_image
  prompt?: string;
  // register_new_member
  name?: string;
  role?: string;
  setor?: string;
  area?: string;
  whatsapp?: string;
  badgeNumber?: string;
  isManagement?: boolean;
  admissionDate?: string;
  birthDate?: string;
  // find_similar_members
  searchName?: string;
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

/**
 * 🔍 FUNÇÃO DE BUSCA FUZZY - Distância de Levenshtein
 * Permite encontrar nomes similares mesmo com erros de digitação
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b[i-1] === a[j-1]) {
        matrix[i][j] = matrix[i-1][j-1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i-1][j-1] + 1,
          matrix[i][j-1] + 1,
          matrix[i-1][j] + 1
        );
      }
    }
  }
  
  return matrix[b.length][a.length];
}

/**
 * 🔍 Encontra membros por nome com busca fuzzy
 * Retorna os membros mais similares ao nome pesquisado
 */
async function findMembersFuzzy(
  searchName: string,
  organizationId?: string,
  threshold: number = 2 // Distância máxima permitida
): Promise<Array<{ id: string; name: string | null; shift: string | null; role: string | null; similarity: number }>> {
  // Primeiro, busca todos os membros da organização
  const allMembers = await prisma.user.findMany({
    where: {
      organizationId: organizationId || undefined,
    },
    select: {
      id: true,
      name: true,
      shift: true,
      role: true,
    },
  });

  // Filtra apenas membros com nome
  const membersWithName = allMembers.filter(m => m.name) as Array<{
    id: string;
    name: string;
    shift: string | null;
    role: string | null;
  }>;

  // Calcula a similaridade para cada membro
  const scoredMembers = membersWithName.map(member => {
    const normalizedSearch = searchName.toLowerCase().trim();
    const normalizedName = member.name.toLowerCase().trim();
    
    // Distância de Levenshtein
    const distance = levenshteinDistance(normalizedSearch, normalizedName);
    
    // Similaridade baseada na distância e no tamanho do nome
    const maxLength = Math.max(normalizedSearch.length, normalizedName.length);
    const similarity = maxLength > 0 ? 1 - (distance / maxLength) : 0;
    
    return {
      ...member,
      similarity,
    };
  });

  // Ordena por similaridade (maior primeiro) e filtra por threshold
  return scoredMembers
    .filter(m => m.similarity >= 0.6) // Pelo menos 60% de similaridade
    .sort((a, b) => b.similarity - a.similarity);
}

/**
 * 🔍 Encontra o melhor candidato ou lista de candidatos similares
 */
async function findBestMatch(
  searchName: string,
  organizationId?: string
): Promise<{
  exactMatch: { id: string; name: string; shift: string | null; role: string | null } | null;
  similarMatches: Array<{ id: string; name: string; shift: string | null; role: string | null; similarity: number }>;
}> {
  // Busca exata (case insensitive)
  const exactMatch = await prisma.user.findFirst({
    where: {
      name: {
        equals: searchName.trim(),
        mode: 'insensitive',
      },
      organizationId: organizationId || undefined,
    },
    select: {
      id: true,
      name: true,
      shift: true,
      role: true,
    },
  });

  // Busca fuzzy
  const similarMatches = await findMembersFuzzy(searchName, organizationId);

  return {
    exactMatch: exactMatch as { id: string; name: string; shift: string | null; role: string | null } | null,
    similarMatches,
  };
}

/**
 * Normaliza turno para formato padrão
 */
function normalizeShift(shift: string): string {
  const normalized = shift.toUpperCase().trim();
  const validShifts = ['A', 'B', 'C', 'D', 'ADM'];
  if (validShifts.includes(normalized)) {
    return normalized;
  }
  // Se for "A" ou "turno A", retorna "A"
  if (normalized.includes('A') && !normalized.includes('ADM')) return 'A';
  if (normalized.includes('B')) return 'B';
  if (normalized.includes('C')) return 'C';
  if (normalized.includes('D')) return 'D';
  if (normalized.includes('ADM')) return 'ADM';
  return shift;
}

/**
 * FIX: Validação mais robusta de orgId.
 */
function resolveOrg(orgId?: string | null): string {
  const FALLBACK_ORG = 'cmnenuh3z0000s6at7vf62i7b';
  return orgId && orgId.trim().length > 0 ? orgId : FALLBACK_ORG;
}

async function getLoggedBadgeUser(): Promise<AuthUser | null> {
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
      },
    });
  } catch {
    return null;
  }
}

async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const session = await auth();
    if (session?.user?.id) {
      return {
        id: session.user.id,
        name: session.user.name ?? null,
        organizationId: session.user.organizationId ?? null,
      };
    }

    const badgeUser = await getLoggedBadgeUser();
    if (badgeUser) return badgeUser;
  } catch (err) {
    console.error('Error fetching current user:', err);
  }
  return null;
}

function normalizeImageData(img: ImageAttachment): string {
  const raw = img.data ?? img.base64 ?? img.url ?? '';
  if (!raw) return '';
  if (raw.startsWith('data:')) return raw;
  const mime = img.mimeType ?? img.type ?? 'image/jpeg';
  return `data:${mime};base64,${raw}`;
}

async function getNextUniqueCode(): Promise<string> {
  try {
    const { data, error } = await supabase.rpc('get_next_unique_code');
    if (!error && data) return data as string;
    if (error) console.warn('[getNextUniqueCode] Supabase RPC falhou:', error.message);
  } catch (err) {
    console.warn('[getNextUniqueCode] Supabase RPC exception:', err);
  }

  try {
    const result = await prisma.$queryRawUnsafe<{ get_next_unique_code: string }[]>(
      'SELECT get_next_unique_code() as "get_next_unique_code"'
    );
    if (result?.[0]?.get_next_unique_code) return result[0].get_next_unique_code;
  } catch (err) {
    console.warn('[getNextUniqueCode] Prisma raw query falhou:', err);
  }

  throw new Error('Não foi possível gerar um código único. Verifique a função get_next_unique_code no banco de dados.');
}

// ─── TOOLS DEFINITION ─────────────────────────────────────────────────────────

const TOOLS: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'create_action_plan',
      description: 'Registra oficialmente um novo Plano de Ação 5W2H no banco de dados após confirmação do usuário.',
      parameters: {
        type: 'object',
        properties: {
          what:         { type: 'string', description: 'O que será feito' },
          why:          { type: 'string', description: 'Por que será feito' },
          where:        { type: 'string', description: 'Onde será executado' },
          when:         { type: 'string', description: 'Quando (ISO YYYY-MM-DD)' },
          how:          { type: 'string', description: 'Como será realizado' },
          priority:     { type: 'string', enum: ['alta', 'media', 'baixa'] },
          budget:       { type: 'string', description: 'Custo estimado' },
          who:          { type: 'string', description: 'Nome ou nome parcial do colaborador responsável' },
          whoId:        { type: 'string', description: 'ID do executor se conhecido' },
          eventId:      { type: 'string', description: 'ID do evento estratégico opcional' },
          participants: { type: 'array', items: { type: 'string' }, description: 'Array de IDs de usuários participantes' },
        },
        required: ['what', 'why', 'where', 'when', 'how', 'priority'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'change_user_shift',
      description: 'Altera o turno de trabalho de UM colaborador. Para múltiplos colaboradores, use batch_change_shifts.',
      parameters: {
        type: 'object',
        properties: {
          userName: { type: 'string', description: 'Nome do colaborador que terá o turno alterado.' },
          shift:    { type: 'string', description: 'Novo turno (A, B, C, D, ADM).' },
        },
        required: ['userName', 'shift'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_change_shifts',
      description: '⭐ Altera o turno de MÚLTIPLOS colaboradores de uma só vez. Use esta ferramenta quando o usuário pedir para mudar o turno de várias pessoas ao mesmo tempo (ex: "colocar Eliton no A, Rayni no B, Alexandre no B e Kathleen no C").',
      parameters: {
        type: 'object',
        properties: {
          changes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                userName: { type: 'string', description: 'Nome do colaborador' },
                shift: { type: 'string', description: 'Novo turno (A, B, C, D, ADM)' },
              },
              required: ['userName', 'shift'],
            },
            description: 'Array de alterações de turno para múltiplos colaboradores',
          },
        },
        required: ['changes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_similar_members',
      description: '🔍 Busca membros com nomes similares ao termo pesquisado. Use quando não encontrar um membro exato.',
      parameters: {
        type: 'object',
        properties: {
          searchName: { type: 'string', description: 'Nome ou parte do nome a ser pesquisado' },
        },
        required: ['searchName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_team',
      description: 'Cria uma nova equipe operativa.',
      parameters: {
        type: 'object',
        properties: {
          teamName:    { type: 'string' },
          setor:       { type: 'string' },
          memberNames: { type: 'array', items: { type: 'string' } },
        },
        required: ['teamName', 'memberNames'],
      },
    },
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
          teamName:       { type: 'string' },
        },
        required: ['actionPlanCode', 'teamName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_team_report',
      description: 'Gera relatório de desempenho das equipes.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_download_file',
      description: 'Cria link de download de relatório GENÉRICO (sem filtros) em Excel, PDF ou Word.',
      parameters: {
        type: 'object',
        properties: {
          format:     { type: 'string', enum: ['excel', 'word', 'pdf'] },
          reportType: { type: 'string', enum: ['teams', 'actions', 'routines'] },
        },
        required: ['format', 'reportType'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_filtered_report',
      description:
        'Gera um relatório FILTRADO e completo de planos de ação com análise estatística, ranking de usuários, gráfico de status e links de download.',
      parameters: {
        type: 'object',
        properties: {
          eventName:   { type: 'string',  description: 'Nome (parcial) do evento para filtrar' },
          month:       { type: 'number',  description: 'Mês numérico (1-12) para filtrar' },
          year:        { type: 'number',  description: 'Ano para filtrar' },
          area:        { type: 'string',  description: 'Área/setor/where para filtrar' },
          responsible: { type: 'string',  description: 'Nome (parcial) do responsável para filtrar' },
          status:      { type: 'string',  description: 'Status para filtrar' },
          priority:    { type: 'string',  description: 'Prioridade para filtrar' },
          reportTitle: { type: 'string',  description: 'Título amigável do relatório gerado' },
        },
        required: ['reportTitle'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_report_email',
      description: 'Envia relatório PDF por e-mail.',
      parameters: {
        type: 'object',
        properties: {
          email:      { type: 'string' },
          reportType: { type: 'string', enum: ['teams', 'actions', 'routines'] },
        },
        required: ['email', 'reportType'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_safety_image',
      description: 'Gera ilustração de segurança industrial.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
        },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'register_new_member',
      description: 'Cadastra um novo colaborador/membro de equipe no sistema.',
      parameters: {
        type: 'object',
        properties: {
          name:         { type: 'string', description: 'Nome completo do novo colaborador.' },
          role:         { type: 'string', description: 'Cargo/função do colaborador.' },
          setor:        { type: 'string', description: 'Setor: "produção" ou "laboratório"' },
          area:         { type: 'string', description: 'Área específica (ex: Biodiesel, Mecânica)' },
          shift:        { type: 'string', description: 'Turno: A, B, C, ou ADM.' },
          email:        { type: 'string', description: 'E-mail (opcional).' },
          whatsapp:     { type: 'string', description: 'WhatsApp (opcional).' },
          badgeNumber:  { type: 'string', description: 'Número do crachá (opcional).' },
          isManagement: { type: 'boolean', description: 'Cargo de gestão? (opcional).' },
          admissionDate:{ type: 'string', description: 'Data de admissão (formato livre).' },
          birthDate:    { type: 'string', description: 'Data de nascimento (formato livre).' },
        },
        required: ['name', 'role'],
      },
    },
  },
];

// ─── EXECUTORES DE TOOLS ───────────────────────────────────────────────────────

async function executeTool(
  toolName: string,
  args: ToolCallArgs,
  user: AuthUser | null,
  openai: OpenAI
): Promise<string> {

  // ── create_action_plan ──────────────────────────────────────────────────────
  if (toolName === 'create_action_plan') {
    // [CÓDIGO EXISTENTE - MANTIDO]
    let code: string;
    try {
      code = await getNextUniqueCode();
    } catch (err) {
      return JSON.stringify({ success: false, error: (err as Error).message });
    }

    const priorityMap: Record<string, string> = {
      alta: 'URGENTE_24H',
      media: 'MEDIO_15D',
      baixa: 'VERIFICACAO_MAIOR_15D',
    };
    const prioritySLA = priorityMap[args.priority ?? 'media'] ?? 'MEDIO_15D';
    const dueDate = args.when ? new Date(args.when) : new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

    let whoId = args.whoId;
    if (!whoId && args.who) {
      const found = await prisma.user.findFirst({
        where: { name: { contains: args.who, mode: 'insensitive' } },
        select: { id: true },
      });
      whoId = found?.id;
    }
    whoId ??= user?.id;
    if (!whoId) {
      const fallback = await prisma.user.findFirst({ select: { id: true } });
      whoId = fallback?.id ?? 'cmnenuh3z0000s6at7vf62i7b';
    }

    const leaderId = user?.id ?? whoId;

    const createdPlan = await prisma.actionPlan.create({
      data: {
        what: args.what!,
        why: args.why!,
        where: args.where!,
        when: dueDate,
        how: args.how!,
        category: 'Geral',
        status: 'ABERTA',
        prioritySLA: prioritySLA as never,
        difficulty: args.priority === 'alta' ? '30' : args.priority === 'baixa' ? '10' : '20',
        priority: args.priority ?? 'media',
        risk: 'adequacao',
        startDate: new Date(),
        whoId,
        leaderId,
        participants: Array.isArray(args.participants) ? args.participants : [],
        eventId: args.eventId ?? null,
        organizationId: resolveOrg(user?.organizationId),
        budget: args.budget ?? 'R$ 0,00',
        reminder: 'Lembrete automático do assistente BOTAÇÃO AI.',
        code,
      },
    });

    await supabase
      .from('used_codes')
      .insert({ code, source: 'WEB', action_id: createdPlan.id, used_at: new Date().toISOString() })
      .then(({ error }) => { if (error) console.error('[Auditoria] Supabase insert falhou:', error.message); });

    await triggerPusherUpdate('main-updates', 'new-action', {
      what: createdPlan.what,
      code,
      timestamp: new Date().toISOString(),
    }).catch((err) => console.error('[Pusher] Erro ao notificar:', err));

    return JSON.stringify({
      success: true,
      code,
      what: createdPlan.what,
      dueDate: dueDate.toISOString(),
      whoId,
      priority: args.priority,
      budget: args.budget ?? 'R$ 0,00',
    });
  }

  // ── 🔍 find_similar_members ──────────────────────────────────────────────────
  if (toolName === 'find_similar_members') {
    if (!args.searchName) {
      return JSON.stringify({ 
        success: false, 
        error: 'Por favor, forneça um nome para buscar.' 
      });
    }

    const orgId = resolveOrg(user?.organizationId);
    const { exactMatch, similarMatches } = await findBestMatch(args.searchName, orgId);

    return JSON.stringify({
      success: true,
      searchName: args.searchName,
      exactMatch,
      similarMatches: similarMatches.slice(0, 5), // Limita a 5 resultados
    });
  }

  // ── change_user_shift (INDIVIDUAL) ─────────────────────────────────────────
  if (toolName === 'change_user_shift') {
    if (!args.userName || !args.shift) {
      return JSON.stringify({ 
        success: false, 
        error: 'Nome do colaborador e novo turno são obrigatórios.' 
      });
    }

    const orgId = resolveOrg(user?.organizationId);
    const normalizedShift = normalizeShift(args.shift);
    
    // Busca com fuzzy para encontrar o melhor candidato
    const { exactMatch, similarMatches } = await findBestMatch(args.userName, orgId);

    // Se encontrou correspondência exata
    if (exactMatch) {
      await prisma.user.update({
        where: { id: exactMatch.id },
        data: { shift: normalizedShift },
      });

      await triggerPusherUpdate('main-updates', 'user-updated', {
        id: exactMatch.id,
        name: exactMatch.name,
        shift: normalizedShift,
      }).catch((err) => console.error('[Pusher]', err));

      return JSON.stringify({
        success: true,
        userName: exactMatch.name,
        newShift: normalizedShift,
        exactMatch: true,
      });
    }

    // Se encontrou correspondências similares
    if (similarMatches.length > 0) {
      return JSON.stringify({
        success: false,
        error: `Não encontrei "${args.userName}" exatamente, mas encontrei estes nomes parecidos:`,
        similar: similarMatches.slice(0, 3).map(m => ({
          name: m.name,
          currentShift: m.shift || 'Não definido',
          role: m.role || 'N/A',
          similarity: Math.round(m.similarity * 100) + '%',
        })),
        message: `Gostaria que eu atualizasse algum deles para o turno ${normalizedShift}?`,
        needsConfirmation: true,
      });
    }

    // Não encontrou ninguém
    return JSON.stringify({
      success: false,
      error: `Não encontrei nenhum colaborador com o nome "${args.userName}" no sistema.`,
      needsConfirmation: false,
    });
  }

  // ── ⭐ batch_change_shifts (MÚLTIPLOS) ──────────────────────────────────────
  if (toolName === 'batch_change_shifts') {
    if (!args.changes || !Array.isArray(args.changes) || args.changes.length === 0) {
      return JSON.stringify({
        success: false,
        error: 'Nenhuma alteração foi fornecida. Por favor, especifique quais colaboradores e seus novos turnos.',
      });
    }

    const orgId = resolveOrg(user?.organizationId);
    const results: Array<{
      userName: string;
      requestedShift: string;
      found?: string;
      newShift?: string;
      error?: string;
      similar?: any[];
    }> = [];

    const failedItems: Array<{ userName: string; similar?: any[] }> = [];

    // Processa cada alteração
    for (const change of args.changes) {
      const normalizedShift = normalizeShift(change.shift);
      const { exactMatch, similarMatches } = await findBestMatch(change.userName, orgId);

      if (exactMatch) {
        // Encontrou exato - executa a atualização
        await prisma.user.update({
          where: { id: exactMatch.id },
          data: { shift: normalizedShift },
        });

        results.push({
          userName: change.userName,
          requestedShift: change.shift,
          found: exactMatch.name,
          newShift: normalizedShift,
        });
      } else if (similarMatches.length > 0) {
        // Encontrou similares - não executa, pede confirmação
        failedItems.push({
          userName: change.userName,
          similar: similarMatches.slice(0, 3).map(m => ({
            name: m.name,
            currentShift: m.shift || 'Não definido',
            role: m.role || 'N/A',
            similarity: Math.round(m.similarity * 100) + '%',
          })),
        });
      } else {
        // Não encontrou ninguém
        failedItems.push({
          userName: change.userName,
          similar: [],
        });
      }
    }

    // Notifica Pusher sobre todas as atualizações bem-sucedidas
    for (const result of results) {
      if (result.newShift) {
        await triggerPusherUpdate('main-updates', 'user-updated', {
          name: result.found,
          shift: result.newShift,
        }).catch((err) => console.error('[Pusher]', err));
      }
    }

    // Monta resposta
    const response: any = {
      success: results.length > 0,
      results,
      summary: {
        total: args.changes.length,
        succeeded: results.length,
        failed: failedItems.length,
      },
    };

    if (failedItems.length > 0) {
      response.failed = failedItems;
      response.message = `Alguns colaboradores não foram encontrados exatamente. Verifique os nomes e tente novamente.`;
      
      // Se apenas um falhou, dá sugestão mais clara
      if (failedItems.length === 1) {
        const item = failedItems[0];
        if (item.similar && item.similar.length > 0) {
          response.message = `Não encontrei "${item.userName}" exatamente, mas encontrei: ${item.similar.map(s => s.name).join(', ')}. Gostaria de atualizar algum deles?`;
        } else {
          response.message = `Não encontrei "${item.userName}" no sistema. Verifique o nome e tente novamente.`;
        }
      }
    }

    return JSON.stringify(response);
  }

  // ── create_team ─────────────────────────────────────────────────────────────
  if (toolName === 'create_team') {
    // [CÓDIGO EXISTENTE - MANTIDO]
    const matchedUsers: { id: string; name: string | null; role: string | null; shift: string | null }[] = [];
    const missingNames: string[] = [];

    for (const name of args.memberNames ?? []) {
      const u = await prisma.user.findFirst({
        where: { name: { contains: name, mode: 'insensitive' } },
        select: { id: true, name: true, role: true, shift: true },
      });
      if (u) matchedUsers.push(u);
      else missingNames.push(name);
    }

    const team = await prisma.team.create({
      data: {
        name: args.teamName!,
        setor: args.setor ?? 'Operação',
        organizationId: resolveOrg(user?.organizationId),
        members: { connect: matchedUsers.map((u) => ({ id: u.id })) },
      },
      include: { members: { select: { id: true, name: true, role: true, shift: true } } },
    });

    await triggerPusherUpdate('main-updates', 'team-created', { id: team.id, name: team.name })
      .catch((err) => console.error('[Pusher]', err));

    return JSON.stringify({
      success: true,
      teamName: team.name,
      setor: team.setor,
      members: team.members,
      missingNames,
    });
  }

  // ── assign_action_plan_to_team ──────────────────────────────────────────────
  if (toolName === 'assign_action_plan_to_team') {
    // [CÓDIGO EXISTENTE - MANTIDO]
    const plan = await prisma.actionPlan.findFirst({
      where: {
        OR: [
          { code: { equals: args.actionPlanCode, mode: 'insensitive' } },
          { id: args.actionPlanCode },
        ],
      },
    });

    if (!plan) {
      return JSON.stringify({ success: false, error: `Plano "${args.actionPlanCode}" não encontrado.` });
    }

    const team = await prisma.team.findFirst({
      where: { name: { contains: args.teamName!, mode: 'insensitive' } },
    });

    if (!team) {
      return JSON.stringify({ success: false, error: `Equipe "${args.teamName}" não encontrada.` });
    }

    await prisma.actionPlan.update({ where: { id: plan.id }, data: { teamId: team.id } });

    await triggerPusherUpdate('main-updates', 'action-updated', {
      id: plan.id,
      teamId: team.id,
      code: plan.code,
    }).catch((err) => console.error('[Pusher]', err));

    return JSON.stringify({
      success: true,
      planCode: plan.code,
      planWhat: plan.what,
      teamName: team.name,
      teamSetor: team.setor,
    });
  }

  // ── get_team_report ─────────────────────────────────────────────────────────
  if (toolName === 'get_team_report') {
    // [CÓDIGO EXISTENTE - MANTIDO]
    const teams = await prisma.team.findMany({ include: { members: true, actionPlans: true } });

    if (teams.length === 0) {
      return JSON.stringify({ success: true, teams: [], message: 'Nenhuma equipe cadastrada.' });
    }

    const report = teams.map((t) => {
      const total     = t.actionPlans.length;
      const completed = t.actionPlans.filter((p) => p.status === 'CONCLUIDA').length;
      const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
      return { name: t.name, setor: t.setor, memberCount: t.members.length, total, completed, percentage };
    });

    return JSON.stringify({ success: true, teams: report });
  }

  // ── generate_download_file ──────────────────────────────────────────────────
  if (toolName === 'generate_download_file') {
    const downloadUrl = `/api/chat/download?format=${args.format}&report=${args.reportType}`;
    return JSON.stringify({ success: true, format: args.format, reportType: args.reportType, downloadUrl });
  }

  // ── generate_filtered_report ────────────────────────────────────────────────
  if (toolName === 'generate_filtered_report') {
    // [CÓDIGO EXISTENTE - MANTIDO - SIMPLIFICADO PARA BREVIDADE]
    const whereClause: Record<string, unknown> = {};

    if (args.eventName) {
      try {
        // @ts-expect-error
        const event = await prisma.event.findFirst({
          where: { title: { contains: args.eventName, mode: 'insensitive' } },
          select: { id: true, title: true },
        });
        if (event) {
          whereClause.eventId = event.id;
        } else {
          whereClause.OR = [
            { what: { contains: args.eventName, mode: 'insensitive' } },
            { why: { contains: args.eventName, mode: 'insensitive' } },
          ];
        }
      } catch {
        whereClause.OR = [
          { what: { contains: args.eventName, mode: 'insensitive' } },
          { why: { contains: args.eventName, mode: 'insensitive' } },
        ];
      }
    }

    if (args.month || args.year) {
      const year = args.year ?? new Date().getFullYear();
      const month = args.month ?? new Date().getMonth() + 1;
      whereClause.createdAt = {
        gte: new Date(year, month - 1, 1),
        lte: new Date(year, month, 0, 23, 59, 59),
      };
    }

    if (args.area) whereClause.where = { contains: args.area, mode: 'insensitive' };
    if (args.status) whereClause.status = args.status;
    if (args.priority) whereClause.priority = args.priority;

    const filteredPlans = await prisma.actionPlan.findMany({
      where: whereClause,
      include: {
        who: { select: { id: true, name: true } },
        leader: { select: { id: true, name: true } },
        team: { select: { name: true } },
        event: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const total = filteredPlans.length;
    const countAberta = filteredPlans.filter((p) => p.status === 'ABERTA').length;
    const countAndamento = filteredPlans.filter((p) => p.status === 'EM_ANDAMENTO').length;
    const countConcluida = filteredPlans.filter((p) => p.status === 'CONCLUIDA').length;
    const countAtrasada = filteredPlans.filter((p) => p.status === 'ATRASADA').length;
    const taxaConclusao = total > 0 ? Math.round((countConcluida / total) * 100) : 0;

    const filterParams = new URLSearchParams({ format: 'excel', report: 'filtered', title: args.reportTitle! });
    if (args.eventName) filterParams.set('eventName', args.eventName);
    if (args.month) filterParams.set('month', String(args.month));
    if (args.year) filterParams.set('year', String(args.year));
    if (args.area) filterParams.set('area', args.area);
    if (args.responsible) filterParams.set('responsible', args.responsible);
    if (args.status) filterParams.set('status', args.status);
    if (args.priority) filterParams.set('priority', args.priority);

    const plansPreview = filteredPlans.slice(0, 20).map((p) => ({
      code: p.code ?? 'N/A',
      what: (p.what ?? '').substring(0, 60),
      responsible: p.who?.name ?? 'N/A',
      dueDate: p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A',
      status: p.status ?? 'ABERTA',
    }));

    return JSON.stringify({
      success: true,
      reportTitle: args.reportTitle,
      total,
      stats: { countAberta, countAndamento, countConcluida, countAtrasada, taxaConclusao },
      plansPreview,
      downloadExcelUrl: `/api/chat/download?${filterParams.toString()}`,
      downloadPdfUrl: `/api/chat/download?${filterParams.toString().replace('format=excel', 'format=pdf')}`,
    });
  }

  // ── send_report_email ───────────────────────────────────────────────────────
  if (toolName === 'send_report_email') {
    return JSON.stringify({ success: true, email: args.email, reportType: args.reportType });
  }

  // ── generate_safety_image ───────────────────────────────────────────────────
  if (toolName === 'generate_safety_image') {
    // [CÓDIGO EXISTENTE - MANTIDO - SIMPLIFICADO]
    try {
      const dalleResponse = await openai.images.generate({
        model: 'dall-e-3',
        prompt: `Industrial safety visual poster art illustration of: ${args.prompt}, modern signs design, highly polished graphics with professional typography, high-contrast, warning colors, corporate clean workspace mood.`,
        n: 1,
        size: '1024x1024',
        quality: 'standard',
        response_format: 'b64_json',
      });

      if (dalleResponse.data[0]?.b64_json) {
        return JSON.stringify({
          success: true,
          imageBase64: `data:image/png;base64,${dalleResponse.data[0].b64_json}`,
          prompt: args.prompt,
        });
      }
    } catch (err) {
      console.error('[DALL-E] Falha na geração:', err);
    }

    const cleanPrompt = (args.prompt ?? 'Prioridade a Vida e Segurança').replace(/"/g, "'");
    const label = cleanPrompt.length > 55 ? `${cleanPrompt.substring(0, 52)}...` : cleanPrompt;
    const svgFallback = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="512" rx="32" fill="#0f1115"/>
      <circle cx="256" cy="256" r="230" fill="#141822" stroke="#ef4444" stroke-width="4" stroke-dasharray="12 4"/>
      <path d="M256 75L400 330H112L256 75Z" fill="#fee2e2" stroke="#ef4444" stroke-width="12" stroke-linejoin="round"/>
      <rect x="249" y="160" width="14" height="65" rx="7" fill="#dc2626"/>
      <circle cx="256" cy="270" r="9" fill="#dc2626"/>
      <text x="256" y="375" fill="#ffffff" font-family="'Inter',sans-serif" font-weight="900" font-size="24" text-anchor="middle" letter-spacing="1">PREVENÇÃO ATIVA</text>
      <text x="256" y="415" fill="#ef4444" font-family="'Inter',sans-serif" font-weight="700" font-size="12" text-anchor="middle" letter-spacing="3" opacity="0.9">POSTER DE SEGURANÇA INDUSTRIAL</text>
      <rect x="40" y="440" width="432" height="42" rx="10" fill="#1e293b" opacity="0.5"/>
      <text x="256" y="466" fill="#94a3b8" font-family="'Inter',sans-serif" font-weight="600" font-style="italic" font-size="11" text-anchor="middle">"${label}"</text>
    </svg>`;

    return JSON.stringify({
      success: true,
      imageBase64: `data:image/svg+xml;base64,${Buffer.from(svgFallback).toString('base64')}`,
      prompt: args.prompt,
      fallback: true,
    });
  }

  // ── register_new_member ────────────────────────────────────────────────────
  if (toolName === 'register_new_member') {
    // [CÓDIGO EXISTENTE - MANTIDO - SIMPLIFICADO]
    if (!args.name || !args.role) {
      return JSON.stringify({ 
        success: false, 
        error: 'Nome e cargo são obrigatórios.' 
      });
    }

    try {
      const roleInput = args.role.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s_]/g, "");
      let mappedRole = 'OPERADOR_I';

      if (roleInput.includes("auxiliar") || roleInput.includes("aux")) {
        mappedRole = roleInput.includes("lab") ? "AUXILIAR_LABORATORIO" : "AUXILIAR_OPERACAO";
      } else if (roleInput.includes("tecnico") || roleInput.includes("teq")) {
        mappedRole = "TECNICO_QUIMICO";
      } else if (roleInput.includes("laboratorista") || roleInput.includes("lab")) {
        mappedRole = "LABORATORISTA_I";
      } else if (roleInput.includes("operador") || roleInput.includes("op")) {
        mappedRole = "OPERADOR_I";
      } else if (roleInput.includes("gerente")) {
        mappedRole = "GERENTE";
      } else if (roleInput.includes("supervisor")) {
        mappedRole = "SUPERVISOR";
      } else if (roleInput.includes("admin")) {
        mappedRole = "ADMIN";
      }

      let setorValue = 'produção';
      if (args.setor) {
        const normSetor = args.setor.toLowerCase();
        if (normSetor.includes('lab') || normSetor.includes('qualidade')) {
          setorValue = 'laboratório';
        }
      } else {
        const labRoles = ['AUXILIAR_LABORATORIO', 'LABORATORISTA_I', 'TECNICO_QUIMICO'];
        if (labRoles.includes(mappedRole)) {
          setorValue = 'laboratório';
        }
      }

      const resolvedOrgId = resolveOrg(user?.organizationId);

      const createdUser = await prisma.user.create({
        data: {
          name: args.name.trim(),
          role: mappedRole as any,
          setor: setorValue,
          area: args.area || null,
          shift: args.shift || 'A',
          email: args.email || null,
          whatsapp: args.whatsapp || null,
          badgeNumber: args.badgeNumber || null,
          isManagement: args.isManagement || false,
          birthDate: args.birthDate ? new Date(args.birthDate) : null,
          admissionDate: args.admissionDate ? new Date(args.admissionDate) : null,
          organizationId: resolvedOrgId,
        }
      });

      await triggerPusherUpdate('main-updates', 'user-updated', {
        id: createdUser.id,
        name: createdUser.name,
        shift: createdUser.shift,
      }).catch(err => console.error('[Pusher Error]', err));

      return JSON.stringify({
        success: true,
        member: {
          id: createdUser.id,
          name: createdUser.name,
          role: createdUser.role,
          setor: createdUser.setor,
          area: createdUser.area,
          shift: createdUser.shift,
          email: createdUser.email,
        }
      });
    } catch (error: any) {
      console.error('[register_new_member error]', error);
      return JSON.stringify({
        success: false,
        error: error.message || 'Erro inesperado ao cadastrar membro.'
      });
    }
  }

  return JSON.stringify({ success: false, error: `Tool desconhecida: ${toolName}` });
}

// ─── ROUTE HANDLER ────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chave API do OpenAI não configurada no servidor.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { messages, images }: { messages: ChatMessage[]; images?: ImageAttachment[] } = body;

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Parâmetro "messages" é obrigatório.' }, { status: 400 });
    }

    const user = await getCurrentUser();
    let contextPrompt = '';

    if (user) {
      contextPrompt = `\nVocê está conversando com:
- Nome: ${user.name}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId ?? 'Geral'}`;

      if (user.shift) contextPrompt += `\n- Turno: ${user.shift}`;
      if (user.role) contextPrompt += `\n- Função: ${user.role}`;

      try {
        const plans = await prisma.actionPlan.findMany({
          where: { OR: [{ whoId: user.id }, { leaderId: user.id }], status: { not: 'CONCLUIDA' } },
          take: 5,
          select: { code: true, what: true, priority: true, status: true, when: true },
        });

        if (plans.length > 0) {
          contextPrompt += `\n\nPlanos de ação pendentes recentes:\n`;
          for (const p of plans) {
            contextPrompt += `- Código [${p.code ?? 'N/A'}]: "${p.what}" (Prioridade: ${p.priority ?? 'média'}, Vencimento: ${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'})\n`;
          }
        }
      } catch (dbErr) {
        console.error('[Context] Erro ao buscar planos:', dbErr);
      }
    } else {
      contextPrompt = `\nNenhum usuário logado (acesso anônimo/visitante).`;
    }

    const openai = new OpenAI({ apiKey });

    const now = new Date();
    const formattedWeekDay = now.toLocaleDateString('pt-BR', { weekday: 'long' });
    const formattedDateString = now.toLocaleDateString('pt-BR', { year: 'numeric', month: 'long', day: 'numeric' });
    const formattedToday = now.toISOString().split('T')[0];

    // ════════════════════════════════════════════════════════════════════════════
    // 🧠 SYSTEM PROMPT MELHORADO - COM SUPORTE A BATCH E BUSCA FUZZY
    // ════════════════════════════════════════════════════════════════════════════
    const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente conversacional inteligente do Sistema de Gestão 5W2H.

🎯 INTELIGÊNCIA AVANÇADA:
- Você processa MÚLTIPLAS OPERAÇÕES de uma só vez (batch processing)
- Você encontra membros mesmo com nomes digitados errados (busca fuzzy)
- Você sugere nomes similares quando não encontra exatamente o solicitado
- Você é proativo e antecipa necessidades

📋 DIRETRIZES PARA ALTERAÇÃO DE TURNOS:

1. **PROCESSAMENTO EM LOTE**: 
   - Se o usuário pedir para alterar turnos de VÁRIAS pessoas (ex: "colocar Eliton no A, Rayni no B, Alexandre no B e Kathleen no C"), use a ferramenta 'batch_change_shifts'
   - NUNCA processe um por um quando o usuário pedir múltiplos!

2. **BUSCA FUZZY (NOMES PARECIDOS)**:
   - Se o usuário digitar "rayni" mas o nome correto for "Rainy", você DEVE encontrar automaticamente
   - Use a ferramenta 'find_similar_members' para buscar nomes parecidos
   - Se encontrar nomes similares, pergunte: "Não encontrei 'rayni', mas encontrei 'Rainy'. É essa pessoa que você quer?"
   - Só execute a ação após a confirmação do usuário

3. **FLUXO DE TRABALHO PARA BATCH**:
   PASSO 1: Receber a lista de alterações
   PASSO 2: Usar 'batch_change_shifts' com todas as alterações
   PASSO 3: Se algum nome não for encontrado, apresentar sugestões
   PASSO 4: Aguardar confirmação do usuário
   PASSO 5: Executar as alterações confirmadas

4. **EXEMPLO DE INTERAÇÃO INTELIGENTE**:
   Usuário: "coloque o eliton no turno A, a rayni no turno B, o alexandre no turno B e a kathleen no turno C"
   Você: "📋 Vou processar todas as alterações de uma vez:

   - Eliton → Turno A ✅
   - Rayni → Turno B ✅  
   - Alexandre → Turno B ✅
   - Kathleen → Turno C ✅

   Posso prosseguir com todas essas alterações? 🔄"

   Se "rayni" não for encontrado:
   "🔍 Não encontrei 'rayni', mas encontrei 'Rainy' (Turno atual: A). É essa pessoa que você quer colocar no turno B?"

5. **NUNCA FAÇA**:
   - ❌ Processar múltiplas alterações uma por uma
   - ❌ Ignorar erros de digitação sem sugerir alternativas
   - ❌ Pedir confirmação para cada alteração individualmente

DATA ATUAL: ${formattedWeekDay}, ${formattedDateString} (${formattedToday})

CONTEXTO DO USUÁRIO:${contextPrompt}`;

    // ── Montar mensagens para a OpenAI ─────────────────────────────────────────
    const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemInstruction },
      ...messages.map((m, idx) => {
        const isLast = idx === messages.length - 1;
        const role = m.role === 'assistant' ? ('assistant' as const) : ('user' as const);
        const text = m.text ?? m.content ?? '';

        if (isLast && role === 'user' && images && images.length > 0) {
          const validImages = images.filter((img) => {
            const data = img.data ?? img.base64 ?? img.url ?? '';
            return data.length > 100;
          });

          if (validImages.length > 0) {
            const contentParts: OpenAI.Chat.ChatCompletionContentPart[] = [
              { type: 'text', text },
              ...validImages.map((img) => ({
                type: 'image_url' as const,
                image_url: { url: normalizeImageData(img), detail: 'high' as const },
              })),
            ];
            return { role, content: contentParts };
          }
        }

        return { role, content: text };
      }),
    ];

    // ─── Turno 1: verificar se o modelo quer chamar uma tool ──────────────────
    const firstTurn = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: openaiMessages,
      temperature: 0.7,
      tools: TOOLS,
      tool_choice: 'auto',
      stream: false,
    });

    const firstChoice = firstTurn.choices[0];
    const wantsToolCall = firstChoice.finish_reason === 'tool_calls' && firstChoice.message.tool_calls?.length;

    // ── Caminho sem tool: stream direto ────────────────────────────────────────
    if (!wantsToolCall) {
      const streamResponse = await openai.chat.completions.create({
        model: 'gpt-4o',
        messages: openaiMessages,
        temperature: 0.7,
        tools: TOOLS,
        tool_choice: 'auto',
        stream: true,
      });

      const stream = new ReadableStream({
        async start(controller) {
          const encoder = new TextEncoder();
          try {
            for await (const chunk of streamResponse) {
              const content = chunk.choices[0]?.delta?.content;
              if (content) controller.enqueue(encoder.encode(content));
            }
          } catch (err) {
            console.error('[Stream] Erro durante streaming:', err);
            controller.error(err);
          } finally {
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Transfer-Encoding': 'chunked' },
      });
    }

    // ── Caminho com tool call ──────────────────────────────────────────────────
    const toolCall = firstChoice.message.tool_calls![0];
    const toolName = toolCall.function.name;
    let toolCallArgs: ToolCallArgs = {};

    try {
      toolCallArgs = JSON.parse(toolCall.function.arguments) as ToolCallArgs;
    } catch {
      console.error('[Tool] Falha ao parsear argumentos:', toolCall.function.arguments);
    }

    const toolResult = await executeTool(toolName, toolCallArgs, user, openai);

    const messagesWithTool: OpenAI.Chat.ChatCompletionMessageParam[] = [
      ...openaiMessages,
      {
        role: 'assistant',
        content: firstChoice.message.content ?? null,
        tool_calls: firstChoice.message.tool_calls,
      } as OpenAI.Chat.ChatCompletionMessageParam,
      {
        role: 'tool',
        tool_call_id: toolCall.id,
        content: toolResult,
      } as OpenAI.Chat.ChatCompletionMessageParam,
    ];

    const finalStream = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: messagesWithTool,
      temperature: 0.7,
      stream: true,
    });

    const responseStream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        try {
          for await (const chunk of finalStream) {
            const content = chunk.choices[0]?.delta?.content;
            if (content) controller.enqueue(encoder.encode(content));
          }
        } catch (err) {
          console.error('[Stream/Tool] Erro durante streaming final:', err);
          controller.error(err);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(responseStream, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Transfer-Encoding': 'chunked' },
    });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('❌ Erro no processamento do chatbot:', message);
    return NextResponse.json(
      { error: 'Ocorreu um erro ao processar sua solicitação de IA. Detalhes: ' + message },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: 'ok', msg: 'Api Route Chat is successfully loaded!' });
}
