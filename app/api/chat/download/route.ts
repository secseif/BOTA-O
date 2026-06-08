import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format') || 'excel';
    const reportType = searchParams.get('report') || 'actions';

    // ── Parâmetros de filtro vindos do generate_filtered_report ──────────────
    const filterGeneric  = searchParams.get('filter')      || '';
    const eventName      = searchParams.get('eventName')   || '';
    const monthParam     = searchParams.get('month')       || '';
    const yearParam      = searchParams.get('year')        || '';
    const area           = searchParams.get('area')        || '';
    const responsible    = searchParams.get('responsible') || '';
    const statusParam    = searchParams.get('status')      || '';
    const priorityParam  = searchParams.get('priority')    || '';
    const reportTitle    = searchParams.get('title')       || 'Relatório';

    // ── AÇÕES ────────────────────────────────────────────────────────────────
    if (reportType === 'actions' || reportType === 'filtered') {
      // Monta where clause dinâmico
      const whereClause: Record<string, unknown> = {};

      // Filtro por evento
      if (eventName) {
        try {
          const event = await prisma.event.findFirst({
            where: { title: { contains: eventName, mode: 'insensitive' } },
            select: { id: true },
          });
          if (event) {
            whereClause.eventId = event.id;
          } else {
            whereClause.OR = [
              { what:  { contains: eventName, mode: 'insensitive' } },
              { why:   { contains: eventName, mode: 'insensitive' } },
            ];
          }
        } catch {
          // event não existe no schema — fallback textual
          whereClause.OR = [
            { what: { contains: eventName, mode: 'insensitive' } },
            { why:  { contains: eventName, mode: 'insensitive' } },
          ];
        }
      }

      // Filtro por mês/ano
      if (monthParam || yearParam) {
        const year  = yearParam  ? parseInt(yearParam)  : new Date().getFullYear();
        const month = monthParam ? parseInt(monthParam) : new Date().getMonth() + 1;
        whereClause.createdAt = {
          gte: new Date(year, month - 1, 1),
          lte: new Date(year, month, 0, 23, 59, 59),
        };
      }

      // Filtro por área/where
      if (area) {
        whereClause.where = { contains: area, mode: 'insensitive' };
      }

      // Filtro por responsável
      if (responsible) {
        const responsibleUser = await prisma.user.findFirst({
          where: { name: { contains: responsible, mode: 'insensitive' } },
          select: { id: true },
        });
        if (responsibleUser) {
          const existing = Array.isArray(whereClause.OR) ? (whereClause.OR as unknown[]) : [];
          whereClause.OR = [
            ...existing,
            { whoId:    responsibleUser.id },
            { leaderId: responsibleUser.id },
          ];
        }
      }

      if (statusParam)   whereClause.status   = statusParam;
      if (priorityParam) whereClause.priority = priorityParam;

      // Busca os planos com os filtros montados
      const plans = await prisma.actionPlan.findMany({
        where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
        include: {
          who:    { select: { id: true, name: true } },
          leader: { select: { id: true, name: true } },
          team:   { select: { name: true } },
          event:  { select: { title: true } },   // FIX: 'title' não 'name'
        },
        orderBy: { createdAt: 'desc' },
      });

      // Filtro genérico adicional (texto livre) mantido para compatibilidade
      let filteredPlans = plans;
      if (filterGeneric) {
        const f = filterGeneric.toLowerCase().trim();
        filteredPlans = plans.filter(p => {
          const monthNames = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
          let dateMatch = false;
          if (p.when) {
            try {
              const d = new Date(p.when);
              dateMatch =
                monthNames[d.getMonth()].includes(f) ||
                String(d.getMonth() + 1) === f ||
                d.getFullYear().toString() === f;
            } catch { /* ignore */ }
          }
          return (
            p.what?.toLowerCase().includes(f)         ||
            p.why?.toLowerCase().includes(f)          ||
            p.where?.toLowerCase().includes(f)        ||
            p.how?.toLowerCase().includes(f)          ||
            p.code?.toLowerCase().includes(f)         ||
            p.category?.toLowerCase().includes(f)     ||
            p.who?.name?.toLowerCase().includes(f)    ||
            p.leader?.name?.toLowerCase().includes(f) ||
            p.team?.name?.toLowerCase().includes(f)   ||
            p.event?.title?.toLowerCase().includes(f) || // FIX: title
            dateMatch
          );
        });
      }

      // ── Excel / CSV ────────────────────────────────────────────────────────
      if (format === 'excel') {
        let csv = '\uFEFF'; // BOM UTF-8 para Excel
        csv += 'Código;O que;Por que;Onde;Quando;Como;Prioridade;Status;Responsável;Equipe;Orçamento\n';
        filteredPlans.forEach(p => {
          const escape = (v?: string | null) => `"${(v ?? '').replace(/"/g, '""')}"`;
          csv +=
            `${escape(p.code)};${escape(p.what)};${escape(p.why)};${escape(p.where)};` +
            `"${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : ''}";${escape(p.how)};` +
            `"${p.priority ?? 'media'}";"${p.status ?? 'ABERTA'}";` +
            `${escape(p.who?.name)};${escape(p.team?.name)};"${p.budget ?? 'R$ 0,00'}"\n`;
        });

        const slug = (reportTitle || filterGeneric || 'Planos').replace(/\s+/g, '_');
        return new Response(csv, {
          headers: {
           // Para PDF (HTML para imprimir)
'Content-Type': 'text/html; charset=utf-8',
'Content-Disposition': `attachment; filename="${filename}"`,  // ← 'attachment' força o download
          },
        });
      }

      // ── Word / PDF (HTML estilizado) ───────────────────────────────────────
      if (format === 'word' || format === 'pdf') {
        const title = reportTitle || (filterGeneric ? `Filtrado por "${filterGeneric.toUpperCase()}"` : 'PLANOS DE AÇÃO 5W2H');

        // Estatísticas rápidas
        const total     = filteredPlans.length;
        const concluida = filteredPlans.filter(p => p.status === 'CONCLUIDA').length;
        const atrasada  = filteredPlans.filter(p => p.status === 'ATRASADA').length;
        const aberta    = filteredPlans.filter(p => p.status === 'ABERTA').length;
        const andamento = filteredPlans.filter(p => p.status === 'EM_ANDAMENTO').length;
        const taxa      = total > 0 ? Math.round((concluida / total) * 100) : 0;

        const statusBadge = (s?: string | null) => {
          const map: Record<string, string> = {
            CONCLUIDA: 'background:#d1fae5;color:#065f46',
            ATRASADA:  'background:#fee2e2;color:#991b1b',
            EM_ANDAMENTO: 'background:#dbeafe;color:#1e40af',
            ABERTA:    'background:#fef9c3;color:#854d0e',
          };
          return `<span style="padding:3px 8px;border-radius:4px;font-size:10px;font-weight:700;${map[s ?? 'ABERTA'] ?? map['ABERTA']}">${s ?? 'ABERTA'}</span>`;
        };

        const rows = filteredPlans.map(p => `
          <tr>
            <td><strong>${p.code ?? 'N/A'}</strong></td>
            <td>${p.what ?? ''}</td>
            <td>${p.where ?? ''}</td>
            <td>${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : ''}</td>
            <td>${p.who?.name ?? 'N/A'}</td>
            <td>${p.team?.name ?? '—'}</td>
            <td>${statusBadge(p.status)}</td>
          </tr>`).join('');

        const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #f8fafc; color: #1e293b; padding: 40px; }
    .header { border-left: 6px solid #3b82f6; padding: 16px 20px; background: #eff6ff; margin-bottom: 24px; border-radius: 0 8px 8px 0; }
    h1 { font-size: 22px; font-weight: 800; color: #1e3a8a; }
    .meta { font-size: 11px; color: #64748b; margin-top: 4px; }
    .stats { display: flex; gap: 12px; margin-bottom: 24px; flex-wrap: wrap; }
    .stat { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 20px; min-width: 110px; text-align: center; }
    .stat-value { font-size: 28px; font-weight: 900; color: #1e3a8a; }
    .stat-label { font-size: 10px; text-transform: uppercase; color: #64748b; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
    th { background: #1e3a8a; color: #fff; font-size: 11px; text-transform: uppercase; padding: 10px 14px; text-align: left; }
    td { padding: 10px 14px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    tr:last-child td { border-bottom: none; }
    tr:hover td { background: #f8fafc; }
    .btn-print { background: #3b82f6; color: #fff; border: none; padding: 10px 20px; border-radius: 6px; font-weight: 700; cursor: pointer; float: right; margin-bottom: 16px; }
    @media print { .btn-print { display: none; } }
  </style>
</head>
<body>
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>
  <div class="header">
    <h1>📋 RELATÓRIO — ${title.toUpperCase()}</h1>
    <div class="meta">Exportado em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} &nbsp;•&nbsp; BOTAÇÃO AI</div>
  </div>
  <div class="stats">
    <div class="stat"><div class="stat-value">${total}</div><div class="stat-label">Total</div></div>
    <div class="stat"><div class="stat-value" style="color:#065f46">${concluida}</div><div class="stat-label">Concluídas</div></div>
    <div class="stat"><div class="stat-value" style="color:#1e40af">${andamento}</div><div class="stat-label">Andamento</div></div>
    <div class="stat"><div class="stat-value" style="color:#854d0e">${aberta}</div><div class="stat-label">Abertas</div></div>
    <div class="stat"><div class="stat-value" style="color:#991b1b">${atrasada}</div><div class="stat-label">Atrasadas</div></div>
    <div class="stat"><div class="stat-value">${taxa}%</div><div class="stat-label">Conclusão</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Código</th><th>O que (What)</th><th>Onde (Where)</th>
        <th>Prazo</th><th>Responsável</th><th>Equipe</th><th>Status</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;

        const slug = (reportTitle || filterGeneric || 'Planos').replace(/\s+/g, '_');
        const filename = `Planos_Acao_${slug}.html`;
        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
          },
        });
      }
    }

    // ── EQUIPES ──────────────────────────────────────────────────────────────
    if (reportType === 'teams') {
      const teams = await prisma.team.findMany({
        include: {
          members:     { select: { id: true, name: true, shift: true } },
          actionPlans: { select: { status: true } },
        },
      });

      if (format === 'excel') {
        let csv = '\uFEFF';
        csv += 'Equipe;Setor;Integrantes;Total Planos;Concluídos;Porcentagem\n';
        teams.forEach(t => {
          const membersList = t.members.map(m => m.name).join(' | ');
          const total     = t.actionPlans.length;
          const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
          const pct       = total > 0 ? Math.round((completed / total) * 100) : 0;
          csv += `"${t.name}";"${t.setor ?? 'Geral'}";"${membersList}";${total};${completed};${pct}%\n`;
        });
        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Desempenho_Equipes.csv"',
          },
        });
      }

      if (format === 'word' || format === 'pdf') {
        const rows = teams.map(t => {
          const total     = t.actionPlans.length;
          const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
          const pct       = total > 0 ? Math.round((completed / total) * 100) : 0;
          return `<tr>
            <td><strong>${t.name}</strong></td>
            <td>${t.setor ?? 'Geral'}</td>
            <td>${t.members.length} colaboradores</td>
            <td>${total}</td><td>${completed}</td>
            <td><strong>${pct}%</strong></td>
          </tr>`;
        }).join('');

        const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Desempenho das Equipes</title>
  <style>
    body { font-family: 'Segoe UI', sans-serif; background: #f8fafc; color: #1e293b; padding: 40px; }
    .header { border-left: 6px solid #10b981; padding: 16px 20px; background: #ecfdf5; margin-bottom: 24px; border-radius: 0 8px 8px 0; }
    h1 { font-size: 22px; font-weight: 800; color: #065f46; }
    .meta { font-size: 11px; color: #64748b; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
    th { background: #065f46; color: #fff; font-size: 11px; text-transform: uppercase; padding: 10px 14px; text-align: left; }
    td { padding: 10px 14px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    .btn-print { background: #10b981; color: #fff; border: none; padding: 10px 20px; border-radius: 6px; font-weight: 700; cursor: pointer; float: right; margin-bottom: 16px; }
    @media print { .btn-print { display: none; } }
  </style>
</head>
<body>
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>
  <div class="header">
    <h1>👥 DESEMPENHO DAS EQUIPES OPERATIVAS</h1>
    <div class="meta">Exportado em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} &nbsp;•&nbsp; BOTAÇÃO AI</div>
  </div>
  <table>
    <thead>
      <tr><th>Equipe</th><th>Setor</th><th>Membros</th><th>Total Ações</th><th>Concluídas</th><th>Aproveitamento</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;

        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Desempenho_Equipes.html"',
          },
        });
      }
    }

    // ── ROTINAS ──────────────────────────────────────────────────────────────
    if (reportType === 'routines') {
      const routines = await prisma.routine.findMany({
        include: {
          responsibleUser: { select: { name: true } },
          items:           { select: { description: true } },
        },
      });

      if (format === 'excel') {
        let csv = '\uFEFF';
        csv += 'Rotina;Frequência;Responsável;Status;Itens\n';
        routines.forEach(r => {
          const items = r.items.map(i => i.description).join(' | ');
          csv += `"${r.title}";"${r.frequency}";"${r.responsibleUser?.name ?? 'N/A'}";"${r.status}";"${items}"\n`;
        });
        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Rotinas_Operacionais.csv"',
          },
        });
      }

      if (format === 'word' || format === 'pdf') {
        const rows = routines.map(r => `
          <tr>
            <td><strong>${r.title}</strong><br><small>${r.description ?? ''}</small></td>
            <td>${r.frequency}</td>
            <td>${r.responsibleUser?.name ?? 'N/A'}</td>
            <td>${r.items.length} itens</td>
            <td>${r.status}</td>
          </tr>`).join('');

        const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Rotinas Operacionais</title>
  <style>
    body { font-family: 'Segoe UI', sans-serif; background: #f8fafc; color: #1e293b; padding: 40px; }
    .header { border-left: 6px solid #d97706; padding: 16px 20px; background: #fffbeb; margin-bottom: 24px; border-radius: 0 8px 8px 0; }
    h1 { font-size: 22px; font-weight: 800; color: #78350f; }
    .meta { font-size: 11px; color: #64748b; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
    th { background: #78350f; color: #fff; font-size: 11px; text-transform: uppercase; padding: 10px 14px; text-align: left; }
    td { padding: 10px 14px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    .btn-print { background: #d97706; color: #fff; border: none; padding: 10px 20px; border-radius: 6px; font-weight: 700; cursor: pointer; float: right; margin-bottom: 16px; }
    @media print { .btn-print { display: none; } }
  </style>
</head>
<body>
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>
  <div class="header">
    <h1>🔄 CONTROLE DE ROTINAS OPERACIONAIS</h1>
    <div class="meta">Exportado em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} &nbsp;•&nbsp; BOTAÇÃO AI</div>
  </div>
  <table>
    <thead>
      <tr><th>Rotina</th><th>Frequência</th><th>Responsável</th><th>Checklist</th><th>Status</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;

        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Rotinas_Operacionais.html"',
          },
        });
      }
    }

    return NextResponse.json({ error: 'Relatório ou formato inválido.' }, { status: 400 });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('❌ Erro ao gerar download:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
