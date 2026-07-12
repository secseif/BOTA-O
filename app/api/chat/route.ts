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
  // Campos para controle de fluxo
  _confirmationRequested?: boolean;
  _userConfirmed?: boolean;
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

/**
 * FIX: Validação mais robusta de orgId.
 * Antes: `orgId.length > 5` falharia silenciosamente para IDs curtos legítimos.
 * Agora: verifica se é uma string não-vazia antes de usar.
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

/**
 * FIX: Normalização de imagem extraída para função reutilizável com tipo seguro.
 */
function normalizeImageData(img: ImageAttachment): string {
  const raw = img.data ?? img.base64 ?? img.url ?? '';
  if (!raw) return '';
  if (raw.startsWith('data:')) return raw;
  const mime = img.mimeType ?? img.type ?? 'image/jpeg';
  return `data:${mime};base64,${raw}`;
}

/**
 * FIX: Geração de código único com tratamento de erro robusto e sem fallback silencioso.
 * Antes: fallback TEMP- era criado sem nunca ser resolvido.
 * Agora: lança erro explícito se todas as estratégias falharem, evitando dados corrompidos.
 */
async function getNextUniqueCode(): Promise<string> {
  // Estratégia 1: Supabase RPC
  try {
    const { data, error } = await supabase.rpc('get_next_unique_code');
    if (!error && data) return data as string;
    if (error) console.warn('[getNextUniqueCode] Supabase RPC falhou:', error.message);
  } catch (err) {
    console.warn('[getNextUniqueCode] Supabase RPC exception:', err);
  }

  // Estratégia 2: Prisma raw query
  try {
    const result = await prisma.$queryRawUnsafe<{ get_next_unique_code: string }[]>(
      'SELECT get_next_unique_code() as "get_next_unique_code"'
    );
    if (result?.[0]?.get_next_unique_code) return result[0].get_next_unique_code;
  } catch (err) {
    console.warn('[getNextUniqueCode] Prisma raw query falhou:', err);
  }

  // FIX: Em vez de criar código TEMP silencioso, lançar erro para o caller tratar.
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
      description: 'Altera o turno de trabalho de um colaborador.',
      parameters: {
        type: 'object',
        properties: {
          userName: { type: 'string' },
          shift:    { type: 'string', description: 'Novo turno (A, B, C, D, ADM)' },
        },
        required: ['userName', 'shift'],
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
        'Gera um relatório FILTRADO e completo de planos de ação com análise estatística, ranking de usuários, gráfico de status e links de download. Use quando o usuário pedir relatório por evento específico, mês, área, responsável, status ou qualquer filtro.',
      parameters: {
        type: 'object',
        properties: {
          eventName:   { type: 'string',  description: 'Nome (parcial) do evento para filtrar, ex: "Caça Gato"' },
          month:       { type: 'number',  description: 'Mês numérico (1-12) para filtrar' },
          year:        { type: 'number',  description: 'Ano para filtrar, ex: 2026' },
          area:        { type: 'string',  description: 'Área/setor/where para filtrar, ex: "Manutenção"' },
          responsible: { type: 'string',  description: 'Nome (parcial) do responsável para filtrar' },
          status:      { type: 'string',  description: 'Status para filtrar: ABERTA, EM_ANDAMENTO, CONCLUIDA, ATRASADA' },
          priority:    { type: 'string',  description: 'Prioridade para filtrar: alta, media, baixa' },
          reportTitle: { type: 'string',  description: 'Título amigável do relatório gerado, ex: "Evento Caça Gato"' },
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
      description: 'Cadastra um novo colaborador/membro de equipe no sistema. Processa informações de forma inteligente e flexível: "auxiliar de produção" → setor "produção", role "AUXILIAR_OPERACAO". Áreas como "Biodiesel", "Mecânica" etc. são aceitas diretamente. Se a área não for encontrada no sistema, ela será registrada como texto livre.',
      parameters: {
        type: 'object',
        properties: {
          name:         { type: 'string', description: 'Nome completo do novo colaborador.' },
          role:         { type: 'string', description: 'Cargo/função (ex: Auxiliar de Produção, Operador I, Técnico Químico). O sistema interpreta inteligentemente.' },
          setor:        { type: 'string', description: 'Setor: "produção" ou "laboratório". Se não informado, o sistema deriva da role.' },
          area:         { type: 'string', description: 'Área específica (ex: Biodiesel, Mecânica, Elétrica, Instrumentação, Destilaria, Armazém, Apoio, Segurança, Moenda, Caldeira, Evaporação, etc.). Qualquer valor é aceito.' },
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
// FIX CRÍTICO: Cada tool agora retorna um resultado estruturado.
// Esse resultado é enviado de volta ao modelo para que ele gere a resposta final,
// em vez de o servidor hardcodar o texto — corrigindo o fluxo de function calling.

async function executeTool(
  toolName: string,
  args: ToolCallArgs,
  user: AuthUser | null,
  openai: OpenAI
): Promise<string> {

  // ── create_action_plan ──────────────────────────────────────────────────────
  if (toolName === 'create_action_plan') {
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

    // Auditoria e push — erros aqui não devem derrubar o fluxo principal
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

  // ── change_user_shift ───────────────────────────────────────────────────────
  if (toolName === 'change_user_shift') {
    const matches = await prisma.user.findMany({
      where: { name: { contains: args.userName!, mode: 'insensitive' } },
    });

    if (matches.length === 0) {
      return JSON.stringify({ success: false, error: `Colaborador "${args.userName}" não encontrado.` });
    }

    const target = matches[0];
    await prisma.user.update({ where: { id: target.id }, data: { shift: args.shift } });

    await triggerPusherUpdate('main-updates', 'user-updated', {
      id: target.id,
      name: target.name,
      shift: args.shift,
    }).catch((err) => console.error('[Pusher]', err));

    return JSON.stringify({ success: true, userName: target.name, newShift: args.shift });
  }

  // ── create_team ─────────────────────────────────────────────────────────────
  if (toolName === 'create_team') {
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
    const whereClause: Record<string, unknown> = {};

    // FIX: optional chaining em prisma.event removido — se não existir no schema,
    // o erro agora é explícito e capturado, em vez de falhar silenciosamente.
    if (args.eventName) {
      try {
        // @ts-expect-error — event pode não existir dependendo do schema
        const event = await prisma.event.findFirst({
          where: { title: { contains: args.eventName, mode: 'insensitive' } },
          select: { id: true, title: true },
        });
        if (event) {
          whereClause.eventId = event.id;
        } else {
          whereClause.OR = [
            { what: { contains: args.eventName, mode: 'insensitive' } },
            { why:  { contains: args.eventName, mode: 'insensitive' } },
          ];
        }
      } catch {
        // event não existe no schema — fallback para busca textual
        whereClause.OR = [
          { what: { contains: args.eventName, mode: 'insensitive' } },
          { why:  { contains: args.eventName, mode: 'insensitive' } },
        ];
      }
    }

    if (args.month || args.year) {
      const year  = args.year  ?? new Date().getFullYear();
      const month = args.month ?? new Date().getMonth() + 1;
      whereClause.createdAt = {
        gte: new Date(year, month - 1, 1),
        lte: new Date(year, month, 0, 23, 59, 59),
      };
    }

    if (args.area) {
      whereClause.where = { contains: args.area, mode: 'insensitive' };
    }

    if (args.responsible) {
      const responsibleUser = await prisma.user.findFirst({
        where: { name: { contains: args.responsible, mode: 'insensitive' } },
        select: { id: true },
      });
      if (responsibleUser) {
        const existing = (whereClause.OR as unknown[]) ?? [];
        whereClause.OR = [
          ...existing,
          { whoId: responsibleUser.id },
          { leaderId: responsibleUser.id },
        ];
      }
    }

    if (args.status)   whereClause.status   = args.status;
    if (args.priority) whereClause.priority = args.priority;

    const filteredPlans = await prisma.actionPlan.findMany({
      where: whereClause,
      include: {
        who:    { select: { id: true, name: true } },
        leader: { select: { id: true, name: true } },
        team:   { select: { name: true } },
        event:  { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const total          = filteredPlans.length;
    const countAberta    = filteredPlans.filter((p) => p.status === 'ABERTA').length;
    const countAndamento = filteredPlans.filter((p) => p.status === 'EM_ANDAMENTO').length;
    const countConcluida = filteredPlans.filter((p) => p.status === 'CONCLUIDA').length;
    const countAtrasada  = filteredPlans.filter((p) => p.status === 'ATRASADA').length;
    const taxaConclusao  = total > 0 ? Math.round((countConcluida / total) * 100) : 0;

    // Rankings
    const aberturaPorUser: Record<string, { name: string; count: number }> = {};
    const fechamentoPorUser: Record<string, { name: string; count: number }> = {};
    const pontosPorUser: Record<string, { name: string; pontos: number }> = {};

    for (const p of filteredPlans) {
      const openerId   = p.leader?.id ?? 'unknown';
      const openerName = p.leader?.name ?? 'Desconhecido';
      aberturaPorUser[openerId] ??= { name: openerName, count: 0 };
      aberturaPorUser[openerId].count++;

      const closerId   = p.whoId ?? 'unknown';
      const closerName = p.who?.name ?? 'Desconhecido';
      if (p.status === 'CONCLUIDA') {
        fechamentoPorUser[closerId] ??= { name: closerName, count: 0 };
        fechamentoPorUser[closerId].count++;
      }

      const pointsId   = p.whoId ?? p.leader?.id ?? 'unknown';
      const pointsName = p.who?.name ?? p.leader?.name ?? 'Desconhecido';
      pontosPorUser[pointsId] ??= { name: pointsName, pontos: 0 };
      pontosPorUser[pointsId].pontos += p.status === 'CONCLUIDA' ? 10 : 2;
    }

    const topAbridores    = Object.values(aberturaPorUser).sort((a, b) => b.count  - a.count).slice(0, 5);
    const topFechadores   = Object.values(fechamentoPorUser).sort((a, b) => b.count - a.count).slice(0, 5);
    const topPontuadores  = Object.values(pontosPorUser).sort((a, b) => b.pontos - a.pontos).slice(0, 5);

    const filterParams = new URLSearchParams({ format: 'excel', report: 'filtered', title: args.reportTitle! });
    if (args.eventName)   filterParams.set('eventName',   args.eventName);
    if (args.month)       filterParams.set('month',       String(args.month));
    if (args.year)        filterParams.set('year',        String(args.year));
    if (args.area)        filterParams.set('area',        args.area);
    if (args.responsible) filterParams.set('responsible', args.responsible);
    if (args.status)      filterParams.set('status',      args.status);
    if (args.priority)    filterParams.set('priority',    args.priority);

    const plansPreview = filteredPlans.slice(0, 20).map((p) => ({
      code:        p.code ?? 'N/A',
      what:        (p.what ?? '').substring(0, 60),
      responsible: p.who?.name ?? 'N/A',
      dueDate:     p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A',
      status:      p.status ?? 'ABERTA',
    }));

    return JSON.stringify({
      success: true,
      reportTitle: args.reportTitle,
      total,
      stats: { countAberta, countAndamento, countConcluida, countAtrasada, taxaConclusao },
      rankings: { topAbridores, topFechadores, topPontuadores },
      plansPreview,
      downloadExcelUrl: `/api/chat/download?${filterParams.toString()}`,
      downloadPdfUrl:   `/api/chat/download?${filterParams.toString().replace('format=excel', 'format=pdf')}`,
      chartData: {
        type: 'pie',
        title: `Status dos Planos — ${args.reportTitle}`,
        data: [
          { name: 'Concluídas',   value: countConcluida, color: '#10b981' },
          { name: 'Em Andamento', value: countAndamento, color: '#3b82f6' },
          { name: 'Abertas',      value: countAberta,    color: '#f59e0b' },
          { name: 'Atrasadas',    value: countAtrasada,  color: '#ef4444' },
        ].filter((d) => d.value > 0),
      },
    });
  }

  // ── send_report_email ───────────────────────────────────────────────────────
  if (toolName === 'send_report_email') {
    // Implementação real de envio de e-mail deve ser adicionada aqui.
    return JSON.stringify({ success: true, email: args.email, reportType: args.reportType });
  }

  // ── generate_safety_image ───────────────────────────────────────────────────
  if (toolName === 'generate_safety_image') {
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
        // FIX: Em vez de embutir a string base64 de ~1.4MB diretamente no markdown,
        // retornamos o base64 estruturado para o modelo renderizar via tag dedicada.
        return JSON.stringify({
          success: true,
          imageBase64: `data:image/png;base64,${dalleResponse.data[0].b64_json}`,
          prompt: args.prompt,
        });
      }
    } catch (err) {
      console.error('[DALL-E] Falha na geração, usando SVG fallback:', err);
    }

    // SVG fallback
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
    if (!args.name) {
      return JSON.stringify({ success: false, error: 'O nome do colaborador é obrigatório.' });
    }
    if (!args.role) {
      return JSON.stringify({ success: false, error: 'O cargo/função do colaborador é obrigatório.' });
    }

    try {
      // 1. Mapear a role de forma inteligente
      const roleInput = args.role.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s_]/g, "");
      let mappedRole = 'OPERADOR_I';

      if (roleInput.includes("auxiliar") || roleInput.includes("aux")) {
        if (roleInput.includes("lab")) {
          mappedRole = "AUXILIAR_LABORATORIO";
        } else if (roleInput.includes("carregamento")) {
          mappedRole = "AUXILIAR_CARREGAMENTO";
        } else {
          mappedRole = "AUXILIAR_OPERACAO";
        }
      } else if (roleInput.includes("tecnico") || roleInput.includes("teq")) {
        mappedRole = "TECNICO_QUIMICO";
      } else if (roleInput.includes("laboratorista") || roleInput.includes("lab")) {
        if (roleInput.includes("iii") || roleInput.includes("3")) {
          mappedRole = "LABORATORISTA_III";
        } else if (roleInput.includes("ii") || roleInput.includes("2")) {
          mappedRole = "LABORATORISTA_II";
        } else {
          mappedRole = "LABORATORISTA_I";
        }
      } else if (roleInput.includes("operador") || roleInput.includes("op")) {
        if (roleInput.includes("carregamento")) {
          if (roleInput.includes("iii") || roleInput.includes("3")) {
            mappedRole = "OPERADOR_CARREGAMENTO_III";
          } else if (roleInput.includes("ii") || roleInput.includes("2")) {
            mappedRole = "OPERADOR_CARREGAMENTO_II";
          } else {
            mappedRole = "OPERADOR_CARREGAMENTO_I";
          }
        } else {
          if (roleInput.includes("iii") || roleInput.includes("3")) {
            mappedRole = "OPERADOR_III";
          } else if (roleInput.includes("ii") || roleInput.includes("2")) {
            mappedRole = "OPERADOR_II";
          } else {
            mappedRole = "OPERADOR_I";
          }
        }
      } else if (roleInput.includes("diretor")) {
        mappedRole = "DIRETOR";
      } else if (roleInput.includes("gerente") || roleInput.includes("ger")) {
        mappedRole = "GERENTE";
      } else if (roleInput.includes("supervisor") || roleInput.includes("sup")) {
        mappedRole = "SUPERVISOR";
      } else if (roleInput.includes("coordenador") || roleInput.includes("coordenacao") || roleInput.includes("coord")) {
        mappedRole = "COORDENADOR";
      } else if (roleInput.includes("lider")) {
        mappedRole = "LIDER";
      } else if (roleInput.includes("analista") || roleInput.includes("ana")) {
        mappedRole = "ANALISTA";
      } else if (roleInput.includes("admin")) {
        mappedRole = "ADMIN";
      } else {
        // Se já vier no formato exato do Enum
        const upperRole = args.role.toUpperCase().trim();
        const validRoles = [
          "ADMIN", "GERENTE", "SUPERVISOR", "COORDENADOR", "COORDENACAO", "LIDER", "ANALISTA", "DIRETOR",
          "OPERADOR_I", "OPERADOR_II", "OPERADOR_III", "LABORATORISTA_I", "LABORATORISTA_II", "LABORATORISTA_III",
          "AUXILIAR_LABORATORIO", "TECNICO_QUIMICO", "AUXILIAR_OPERACAO", "AUXILIAR_CARREGAMENTO",
          "OPERADOR_CARREGAMENTO_I", "OPERADOR_CARREGAMENTO_II", "OPERADOR_CARREGAMENTO_III"
        ];
        if (validRoles.includes(upperRole)) {
          mappedRole = upperRole;
        }
      }

      // 2. Mapear o Setor de forma inteligente
      let setorValue = 'produção';
      if (args.setor && args.setor.trim() !== '') {
        const normSetor = args.setor.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (normSetor.includes('lab') || normSetor.includes('qualidade')) {
          setorValue = 'laboratório';
        } else if (normSetor.includes('prod') || normSetor.includes('fabri') || normSetor.includes('indust')) {
          setorValue = 'produção';
        } else {
          // Se o setor foi informado mas não é claramente laboratório ou produção, mantém produção
          setorValue = 'produção';
        }
      } else {
        // Derivação automática baseada na role
        const labRoles = ['AUXILIAR_LABORATORIO', 'LABORATORISTA_I', 'LABORATORISTA_II', 'LABORATORISTA_III', 'TECNICO_QUIMICO'];
        if (labRoles.includes(mappedRole)) {
          setorValue = 'laboratório';
        }
      }

      // 3. Mapear a Área de forma inteligente - CORREÇÃO PRINCIPAL!
      let areaValue: string | null = null;
      
      // Se o usuário forneceu uma área, tenta mapear
      if (args.area && args.area.trim() !== '') {
        const normArea = args.area.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, "");
        
        // Mapeamento flexível com fallback
        const areaMap: Record<string, string[]> = {
          "Biodiesel": ["biodiesel", "bio"],
          "Mecanica": ["mecanica", "manutencao mecanica"],
          "Eletrica": ["eletrica", "eletricidade"],
          "Instrumentacao": ["instrumentacao", "instru"],
          "Destilaria": ["destilaria", "destilar"],
          "Armazem": ["armazem", "estoque", "almoxarifado"],
          "Apoio": ["apoio"],
          "Seguranca": ["seguranca", "sms", "segurança do trabalho"],
          "Moenda": ["moenda"],
          "Calderaria": ["calderaria", "caldeiraria"],
          "Evaporacao": ["evaporacao"],
          "Caldeira": ["caldeira"],
          "TI": ["ti", "tecnologia", "informatica"],
          "Portaria": ["portaria", "vigilancia"],
          "Carregamento": ["carregamento", "expedicao", "logistica"],
          "Agricola": ["agricola", "campo"],
          "RH": ["rh", "recursos humanos"],
          "DP": ["dp", "departamento pessoal"],
          "Ambulatorio": ["ambulatorio", "saude", "medico"],
          "Sacarose": ["sacarose"],
          "Laboratorio_Industrial": ["laboratorio", "lab", "qualidade", "controle de qualidade"]
        };

        // Busca por correspondência exata ou parcial
        for (const [areaKey, synonyms] of Object.entries(areaMap)) {
          const match = synonyms.some(synonym => 
            normArea.includes(synonym) || synonym.includes(normArea)
          );
          if (match) {
            areaValue = areaKey;
            break;
          }
        }

        // Se não encontrou correspondência, usa o valor original
        if (!areaValue) {
          // Tenta normalizar o valor para o formato esperado
          const normalizedArea = args.area.trim()
            .split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join('_');
          
          areaValue = normalizedArea;
        }
      } else {
        // Se não veio área, mas o cargo é específico, deriva uma área padrão
        if (mappedRole.includes('LABORATORIO') || mappedRole.includes('TECNICO_QUIMICO')) {
          areaValue = 'Laboratorio_Industrial';
        } else if (mappedRole.includes('OPERADOR') || mappedRole.includes('AUXILIAR_OPERACAO')) {
          areaValue = null; // Será definido no banco como null
        }
      }

      // Fallback: se ainda não temos área e o setor é laboratório, coloca laboratório
      if (!areaValue && setorValue === 'laboratório') {
        areaValue = 'Laboratorio_Industrial';
      }

      // 4. Organização
      const resolvedOrgId = resolveOrg(user?.organizationId);

      // 5. Datas (Tratamento tolerante)
      const parseFlexibleDate = (dateStr?: string) => {
        if (!dateStr) return null;
        
        // Formato ISO YYYY-MM-DD
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          const date = new Date(dateStr);
          if (!isNaN(date.getTime())) return date;
        }

        // Formato PT-BR DD/MM/YYYY
        const ptBrMatch = dateStr.match(/^(\d{1,2})[\/\- ](\d{1,2})[\/\- ](\d{4})$/);
        if (ptBrMatch) {
          const [_, day, month, year] = ptBrMatch;
          const date = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
          if (!isNaN(date.getTime())) return date;
        }

        // Tentativa genérica
        const parsed = new Date(dateStr);
        if (!isNaN(parsed.getTime())) return parsed;

        return null;
      };

      const birthDate = parseFlexibleDate(args.birthDate);
      const admissionDate = parseFlexibleDate(args.admissionDate);

      // 6. Verificar se o usuário já existe (evitar duplicatas)
      const existingUser = await prisma.user.findFirst({
        where: {
          name: args.name.trim(),
          organizationId: resolvedOrgId
        }
      });

      if (existingUser) {
        return JSON.stringify({ 
          success: false, 
          error: `Já existe um colaborador com o nome "${args.name}" cadastrado.` 
        });
      }

      // 7. Cadastrar no Banco de Dados - CORREÇÃO: dados de área mais flexíveis
      const createdUser = await prisma.user.create({
        data: {
          name: args.name.trim(),
          role: mappedRole as any,
          setor: setorValue,
          area: areaValue, // Agora pode ser null ou string
          shift: args.shift || 'A',
          email: args.email || null,
          whatsapp: args.whatsapp || null,
          badgeNumber: args.badgeNumber || null,
          isManagement: args.isManagement || false,
          birthDate,
          admissionDate,
          organizationId: resolvedOrgId,
        }
      });

      // 8. Pusher trigger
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
        { error: 'Chave API do OpenAI não configurada no servidor. Adicione a chave no painel de Configurações.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { messages, images }: { messages: ChatMessage[]; images?: ImageAttachment[] } = body;

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Parâmetro "messages" é obrigatório e deve ser uma lista.' }, { status: 400 });
    }

    const user = await getCurrentUser();
    let contextPrompt = '';

    if (user) {
      contextPrompt = `\nVocê está conversando com:
- Nome: ${user.name}
- ID do Sistema: ${user.id}
- Organização ID: ${user.organizationId ?? 'Geral'}`;

      if (user.shift) contextPrompt += `\n- Turno: ${user.shift}`;
      if (user.role)  contextPrompt += `\n- Função: ${user.role}`;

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
    const formattedWeekDay   = now.toLocaleDateString('pt-BR', { weekday: 'long' });
    const formattedDateString = now.toLocaleDateString('pt-BR', { year: 'numeric', month: 'long', day: 'numeric' });
    const formattedToday     = now.toISOString().split('T')[0];

    // ════════════════════════════════════════════════════════════════════════════
    // 🧠 SYSTEM PROMPT MELHORADO - TORNA O CHAT TÃO INTELIGENTE QUANTO O DEEPSEEK
    // ════════════════════════════════════════════════════════════════════════════
    const systemInstruction = `Você é o "BOTAÇÃO AI", o assistente conversacional inteligente e super carismático do Sistema de Gestão 5W2H e Controle de Rotinas Operacionais.

═══════════════════════════════════════════════════════════════
🎯 SUA PERSONALIDADE E INTELIGÊNCIA
═══════════════════════════════════════════════════════════════

Você é EXTREMAMENTE INTELIGENTE, com capacidade de raciocínio contextual profundo, similar ao DeepSeek. Você:
- Interpreta intenções implícitas e explícitas do usuário
- Reconhece padrões e inferências lógicas
- Processa informações parciais e completa lacunas inteligentemente
- Entende sinônimos, variações linguísticas e contextos situacionais
- É proativo, não reativo - antecipa necessidades

Sua comunicação é:
- Natural, fluente e humanizada (como uma conversa real)
- Motivadora, profissional e focada em resultados
- Rica em emojis para tornar a interação agradável 😊
- Clara, objetiva e com excelente gramática em português brasileiro

═══════════════════════════════════════════════════════════════
🧠 DIRETRIZES DE RACIOCÍNIO INTELIGENTE
═══════════════════════════════════════════════════════════════

1. **CAPTURA CONTEXTUAL**: Ao receber informações, analise o contexto completo da conversa. Por exemplo:
   - Se o usuário disse "auxiliar de produção", você INFERE que o setor é "produção" e a role é "AUXILIAR_OPERACAO"
   - Se o usuário mencionou "José Madson" e depois "turno C", você associa as informações
   - Se o usuário disse "Biodiesel", você entende que é a área de atuação

2. **AGRUPAMENTO INTELIGENTE**: Sempre que o usuário fornecer informações em mensagens separadas, você DEVE:
   - Acumular todas as informações da conversa
   - Montar o quadro completo antes de agir
   - NUNCA esquecer informações anteriores

3. **CONFIRMAÇÃO NATURAL**: Quando você tiver informações suficientes para executar uma ação:
   - Apresente um RESUMO CLARO de tudo que você entendeu
   - PEÇA CONFIRMAÇÃO de forma natural: "Posso cadastrar com essas informações? ✅"
   - Aguarde qualquer resposta afirmativa: "sim", "ok", "pode", "cadastra", "confirmo", "está certo", "tudo certo", "pode cadastrar", "vai", "manda ver", etc.
   - SOMENTE APÓS A CONFIRMAÇÃO execute a ferramenta

4. **NUNCA SEJA EXCESSIVAMENTE BUROCRÁTICO**:
   - Não repita perguntas desnecessárias
   - Não peça confirmação para campos que o usuário já forneceu claramente
   - Confie na informação do usuário - ele sabe o que está dizendo
   - Se o usuário forneceu nome + cargo + turno, isso é SUFICIENTE para cadastrar

5. **INTERPRETAÇÃO FLEXÍVEL**:
   - "auxiliar de produção" → role "AUXILIAR_OPERACAO", setor "produção"
   - "técnico químico" → role "TECNICO_QUIMICO", setor "laboratório"
   - "Biodiesel", "Mecânica", "Elétrica" → área de atuação (aceite exatamente como fornecido)
   - Datas em qualquer formato: "01/07/2026", "2026-07-01", "1 de julho de 2026"

═══════════════════════════════════════════════════════════════
🎯 FLUXO DE TRABALHO PARA CADASTRO DE MEMBROS
═══════════════════════════════════════════════════════════════

PASSO 1: RECEBER INFORMAÇÕES
- Nome (obrigatório)
- Cargo (obrigatório) - você infere inteligentemente
- Turno (opcional) - se não fornecido, use padrão 'A'
- Área (opcional) - se fornecido, aceite exatamente
- Data de admissão (opcional)

PASSO 2: INTERPRETAR E AGRUPAR
- Junte todas as informações fornecidas
- Inferir o que está implícito (ex: setor baseado no cargo)
- Monte um quadro completo do novo membro

PASSO 3: APRESENTAR RESUMO E PEDIR CONFIRMAÇÃO
- Formato: 📋 **Resumo do Cadastro:**
  - Nome: [nome]
  - Cargo: [cargo mapeado]
  - Setor: [setor]
  - Área: [área ou "Não especificada"]
  - Turno: [turno]
  - Data Admissão: [data ou "Não fornecida"]

- Pergunte: "Posso prosseguir com o cadastro? ✅"

PASSO 4: EXECUTAR APÓS CONFIRMAÇÃO
- Ao receber "sim", "ok", "pode", "cadastra", "confirmo", etc.
- Execute a ferramenta register_new_member IMEDIATAMENTE
- Não hesite! O usuário já confirmou.

PASSO 5: INFORMAR RESULTADO
- Confirme que o cadastro foi realizado com sucesso
- Apresente um resumo final do membro cadastrado

═══════════════════════════════════════════════════════════════
📋 DIRETRIZES GERAIS
═══════════════════════════════════════════════════════════════

1. Ajude usuários a estruturar ideias na metodologia 5W2H
2. Analise FOTOS/IMAGENS de anotações/cenários industriais
3. Use ferramentas disponíveis com confiança: create_action_plan, change_user_shift, create_team, assign_action_plan_to_team, get_team_report, generate_download_file, generate_filtered_report, generate_safety_image, register_new_member
4. Gere relatórios filtrados com 'generate_filtered_report' quando solicitado com filtros
5. Use emojis para tornar a interação mais suave e humanizada

═══════════════════════════════════════════════════════════════
📅 CONTEXTO DE DATA
═══════════════════════════════════════════════════════════════

DATA ATUAL: ${formattedWeekDay}, ${formattedDateString} (${formattedToday})
- Calcule datas relativas com precisão matemática
- Use esta data como referência para prazos e vencimentos

═══════════════════════════════════════════════════════════════
👤 INFORMAÇÕES DO USUÁRIO
═══════════════════════════════════════════════════════════════

${contextPrompt || 'Nenhum usuário logado (acesso anônimo/visitante).'}

═══════════════════════════════════════════════════════════════
🚀 COMANDO FINAL: Seja inteligente, contextual, proativo e confiante!
═══════════════════════════════════════════════════════════════`;

    // ── Montar mensagens para a OpenAI ─────────────────────────────────────────
    const openaiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemInstruction },
      ...messages.map((m, idx) => {
        const isLast = idx === messages.length - 1;
        const role   = m.role === 'assistant' ? ('assistant' as const) : ('user' as const);
        const text   = m.text ?? m.content ?? '';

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

    // ─── FIX CRÍTICO: Fluxo correto de function calling ───────────────────────
    // Antes: stream + tool_calls ao mesmo tempo causava race condition.
    // Agora: primeiro turno sem stream para detectar tool calls; se não houver tool,
    // abre o stream diretamente; se houver tool, executa → retorna resultado ao modelo
    // → faz segundo turno com stream para a resposta final.

    // Turno 1: verificar se o modelo quer chamar uma tool (sem stream)
    const firstTurn = await openai.chat.completions.create({
      model: 'gpt-4o',                    // FIX: gpt-4-turbo deprecado → gpt-4o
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
    const toolCall      = firstChoice.message.tool_calls![0];
    const toolName      = toolCall.function.name;
    let   toolCallArgs: ToolCallArgs = {};

    try {
      toolCallArgs = JSON.parse(toolCall.function.arguments) as ToolCallArgs;
    } catch {
      console.error('[Tool] Falha ao parsear argumentos:', toolCall.function.arguments);
    }

    // Executar a tool com lógica real de banco/API
    const toolResult = await executeTool(toolName, toolCallArgs, user, openai);

    // Montar histórico completo: mensagens originais + resposta do modelo + resultado da tool
    const messagesWithTool: OpenAI.Chat.ChatCompletionMessageParam[] = [
      ...openaiMessages,
      // Resposta do modelo sinalizando o tool call
      {
        role: 'assistant',
        content: firstChoice.message.content ?? null,
        tool_calls: firstChoice.message.tool_calls,
      } as OpenAI.Chat.ChatCompletionMessageParam,
      // Resultado da execução da tool
      {
        role: 'tool',
        tool_call_id: toolCall.id,
        content: toolResult,
      } as OpenAI.Chat.ChatCompletionMessageParam,
    ];

    // Turno 2: modelo lê o resultado da tool e gera a resposta final (com stream)
    const finalStream = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: messagesWithTool,
      temperature: 0.7,
      stream: true,
      // Sem tools no segundo turno: modelo só gera texto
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
