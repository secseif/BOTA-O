// app/api/chat/download/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

// ============================================================
// UTILITÁRIOS
// ============================================================

function parseFilterToQuery(filter: string) {
  // Extrai informações semânticas do filtro
  const lowerFilter = filter.toLowerCase().trim();
  
  const result: {
    eventName?: string;
    month?: string;
    area?: string;
    searchTerm?: string;
  } = {};
  
  // Detecta evento: "evento caça gato", "evento X", "do evento Y"
  const eventMatch = lowerFilter.match(/(?:evento|event|do evento|no evento)\s+["']?(.+?)["']?(?:\s|$)/i);
  if (eventMatch) {
    result.eventName = eventMatch[1].trim();
  }
  
  // Detecta mês: "junho", "junho de 2026", "06/2026", "2026-06"
  const monthNames = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 
                      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  
  for (let i = 0; i < monthNames.length; i++) {
    if (lowerFilter.includes(monthNames[i])) {
      const yearMatch = lowerFilter.match(/(202[4-9]|2030)/);
      const year = yearMatch ? yearMatch[1] : new Date().getFullYear().toString();
      result.month = `${year}-${String(i + 1).padStart(2, '0')}`;
      break;
    }
  }
  
  // Detecta formato MM/YYYY ou YYYY-MM
  const datePattern = /(\d{2})\/(\d{4})|(\d{4})-(\d{2})/;
  const dateMatch = lowerFilter.match(datePattern);
  if (dateMatch && !result.month) {
    if (dateMatch[1] && dateMatch[2]) {
      result.month = `${dateMatch[2]}-${dateMatch[1]}`;
    } else if (dateMatch[3] && dateMatch[4]) {
      result.month = `${dateMatch[3]}-${dateMatch[4]}`;
    }
  }
  
  // Detecta área/setor: "área produção", "setor manutenção", "da produção"
  const areaMatch = lowerFilter.match(/(?:área|setor|da|do|na)\s+["']?(produção|manutenção|segurança|qualidade|logística|expedição|almoxarifado|pcmso|sms|operação|industrial)/i);
  if (areaMatch) {
    result.area = areaMatch[1];
  }
  
  // Se não detectou nada específico, usa como termo de busca geral
  if (!result.eventName && !result.month && !result.area && filter) {
    result.searchTerm = filter;
  }
  
  return result;
}

// ============================================================
// GERADOR DE ESTATÍSTICAS COMPLETAS
// ============================================================

async function getActionPlanStats(
  whereClause: any,
  filterInfo: ReturnType<typeof parseFilterToQuery>
) {
  const plans = await prisma.actionPlan.findMany({
    where: whereClause,
    include: {
      who: { select: { id: true, name: true } },
      leader: { select: { id: true, name: true } },
      event: { select: { id: true, name: true, title: true } },
      team: { select: { id: true, name: true, setor: true } }
    }
  });
  
  // Estatísticas de usuários
  const openedByUser: Record<string, { name: string; count: number }> = {};
  const closedByUser: Record<string, { name: string; count: number }> = {};
  
  // Totais por status
  let totalAbertas = 0;
  let totalConcluidas = 0;
  let totalAndamento = 0;
  let totalAtrasadas = 0;
  
  const today = new Date();
  
  for (const plan of plans) {
    // Status counting
    switch (plan.status) {
      case 'ABERTA':
        totalAbertas++;
        break;
      case 'EM_ANDAMENTO':
        totalAndamento++;
        break;
      case 'CONCLUIDA':
        totalConcluidas++;
        break;
    }
    
    // Verificar atraso (se when < hoje e não concluída)
    if (plan.when && plan.when < today && plan.status !== 'CONCLUIDA') {
      totalAtrasadas++;
    }
    
    // Quem abriu (leader)
    if (plan.leader) {
      if (!openedByUser[plan.leader.id]) {
        openedByUser[plan.leader.id] = { name: plan.leader.name, count: 0 };
      }
      openedByUser[plan.leader.id].count++;
    }
    
    // Quem fechou (who, se concluída)
    if (plan.status === 'CONCLUIDA' && plan.who) {
      if (!closedByUser[plan.who.id]) {
        closedByUser[plan.who.id] = { name: plan.who.name, count: 0 };
      }
      closedByUser[plan.who.id].count++;
    }
  }
  
  const totalGeral = plans.length;
  
  return {
    totalGeral,
    totalAbertas,
    totalAndamento,
    totalConcluidas,
    totalAtrasadas,
    taxaConclusao: totalGeral > 0 ? ((totalConcluidas / totalGeral) * 100).toFixed(1) : '0',
    topOpeners: Object.values(openedByUser).sort((a, b) => b.count - a.count).slice(0, 5),
    topClosers: Object.values(closedByUser).sort((a, b) => b.count - a.count).slice(0, 5),
    pieChartData: [
      { name: 'Concluídas', value: totalConcluidas, color: '#22c55e' },
      { name: 'Em Andamento', value: totalAndamento, color: '#eab308' },
      { name: 'Em Aberto', value: totalAbertas, color: '#ef4444' }
    ].filter(item => item.value > 0),
    plans
  };
}

// ============================================================
// GERADOR DE HTML PROFISSIONAL (com gráficos via Chart.js)
// ============================================================

function generateProfessionalHTML(
  stats: Awaited<ReturnType<typeof getActionPlanStats>>,
  filterInfo: ReturnType<typeof parseFilterToQuery>,
  reportType: string,
  filter: string
): string {
  const reportTitle = filter 
    ? `RELATÓRIO DE PLANOS DE AÇÃO - ${filter.toUpperCase()}`
    : 'RELATÓRIO COMPLETO DE PLANOS DE AÇÃO 5W2H';
  
  const subtitle = [];
  if (filterInfo.eventName) subtitle.push(`🎯 Evento: ${filterInfo.eventName}`);
  if (filterInfo.month) {
    const [year, month] = filterInfo.month.split('-');
    const monthName = format(new Date(parseInt(year), parseInt(month) - 1, 1), 'MMMM', { locale: ptBR });
    subtitle.push(`📅 Período: ${monthName} de ${year}`);
  }
  if (filterInfo.area) subtitle.push(`🏭 Área/Setor: ${filterInfo.area}`);
  
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${reportTitle}</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%);
      color: #1e293b;
      padding: 40px;
    }
    .report-container {
      max-width: 1200px;
      margin: 0 auto;
      background: white;
      border-radius: 24px;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%);
      color: white;
      padding: 40px;
      text-align: center;
    }
    .header h1 { font-size: 32px; margin-bottom: 12px; letter-spacing: -0.5px; }
    .header .subtitle { font-size: 16px; opacity: 0.9; margin-top: 8px; }
    .header .meta {
      margin-top: 20px;
      font-size: 12px;
      opacity: 0.7;
      border-top: 1px solid rgba(255,255,255,0.2);
      padding-top: 16px;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
      padding: 40px;
      background: #f8fafc;
    }
    .stat-card {
      background: white;
      padding: 24px;
      border-radius: 16px;
      text-align: center;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
      transition: transform 0.2s;
    }
    .stat-card:hover { transform: translateY(-4px); }
    .stat-value {
      font-size: 36px;
      font-weight: 800;
      color: #1e3a8a;
      margin-bottom: 8px;
    }
    .stat-label {
      font-size: 14px;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .chart-section {
      padding: 40px;
      border-bottom: 1px solid #e2e8f0;
    }
    .chart-title {
      font-size: 20px;
      font-weight: 700;
      margin-bottom: 24px;
      color: #1e293b;
    }
    .chart-container {
      max-width: 400px;
      margin: 0 auto;
    }
    .rankings {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 30px;
      padding: 40px;
      background: #f8fafc;
    }
    .ranking-card {
      background: white;
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }
    .ranking-title {
      font-size: 18px;
      font-weight: 700;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 2px solid #e2e8f0;
    }
    .ranking-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .ranking-name {
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .ranking-medal {
      width: 32px;
      height: 32px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      font-weight: 800;
    }
    .medal-1 { background: #fbbf24; color: #78350f; }
    .medal-2 { background: #e5e7eb; color: #374151; }
    .medal-3 { background: #fed7aa; color: #9a3412; }
    .ranking-count {
      font-weight: 700;
      background: #e2e8f0;
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 14px;
    }
    .table-section {
      padding: 40px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 20px;
    }
    th, td {
      padding: 12px 16px;
      text-align: left;
      border-bottom: 1px solid #e2e8f0;
    }
    th {
      background: #1e3a8a;
      color: white;
      font-weight: 600;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    tr:hover { background: #f1f5f9; }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 11px;
      font-weight: 700;
    }
    .badge-concluida { background: #d1fae5; color: #065f46; }
    .badge-andamento { background: #fed7aa; color: #9a3412; }
    .badge-aberta { background: #dbeafe; color: #1e40af; }
    .badge-atrasada { background: #fee2e2; color: #991b1b; }
    .footer {
      background: #1e293b;
      color: #94a3b8;
      text-align: center;
      padding: 24px;
      font-size: 12px;
    }
    .btn-print {
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: #3b82f6;
      color: white;
      border: none;
      padding: 12px 24px;
      border-radius: 40px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      z-index: 1000;
    }
    .btn-print:hover { background: #2563eb; }
    @media print {
      body { background: white; padding: 0; }
      .btn-print { display: none; }
      .report-container { box-shadow: none; }
      .stat-card { break-inside: avoid; }
      .rankings { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>
  
  <div class="report-container">
    <div class="header">
      <h1>📋 ${reportTitle}</h1>
      ${subtitle.length > 0 ? `<div class="subtitle">${subtitle.join(' • ')}</div>` : ''}
      <div class="meta">
        Gerado em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}
      </div>
    </div>
    
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-value">${stats.totalGeral}</div>
        <div class="stat-label">Total de Planos</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" style="color: #22c55e;">${stats.totalConcluidas}</div>
        <div class="stat-label">✅ Concluídos</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" style="color: #eab308;">${stats.totalAndamento}</div>
        <div class="stat-label">⏳ Em Andamento</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" style="color: #ef4444;">${stats.totalAtrasadas}</div>
        <div class="stat-label">⚠️ Atrasados</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${stats.taxaConclusao}%</div>
        <div class="stat-label">Taxa de Conclusão</div>
      </div>
    </div>
    
    <div class="chart-section">
      <div class="chart-title">📊 Distribuição por Status</div>
      <div class="chart-container">
        <canvas id="statusChart" width="400" height="400"></canvas>
      </div>
    </div>
    
    <div class="rankings">
      <div class="ranking-card">
        <div class="ranking-title">🏆 Quem mais ABRIU Planos</div>
        ${stats.topOpeners.length > 0 ? stats.topOpeners.map((u, i) => `
          <div class="ranking-item">
            <div class="ranking-name">
              <span class="ranking-medal medal-${i === 0 ? '1' : i === 1 ? '2' : '3'}">${i + 1}</span>
              <span>${u.name}</span>
            </div>
            <span class="ranking-count">${u.count} plano(s)</span>
          </div>
        `).join('') : '<div class="ranking-item">Nenhum dado disponível</div>'}
      </div>
      
      <div class="ranking-card">
        <div class="ranking-title">🏆 Quem mais FECHOU Planos</div>
        ${stats.topClosers.length > 0 ? stats.topClosers.map((u, i) => `
          <div class="ranking-item">
            <div class="ranking-name">
              <span class="ranking-medal medal-${i === 0 ? '1' : i === 1 ? '2' : '3'}">${i + 1}</span>
              <span>${u.name}</span>
            </div>
            <span class="ranking-count">${u.count} plano(s)</span>
          </div>
        `).join('') : '<div class="ranking-item">Nenhum dado disponível</div>'}
      </div>
    </div>
    
    <div class="table-section">
      <div class="chart-title">📋 Lista de Planos de Ação</div>
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th>O que (What)</th>
            <th>Onde (Where)</th>
            <th>Prazo</th>
            <th>Responsável</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${stats.plans.slice(0, 50).map(p => {
            const statusClass = p.status === 'CONCLUIDA' ? 'badge-concluida' : 
                               p.status === 'EM_ANDAMENTO' ? 'badge-andamento' :
                               p.when && p.when < new Date() ? 'badge-atrasada' : 'badge-aberta';
            const statusText = p.status === 'CONCLUIDA' ? 'Concluída' :
                              p.status === 'EM_ANDAMENTO' ? 'Em Andamento' :
                              p.when && p.when < new Date() ? 'Atrasada' : 'Em Aberto';
            return `
              <tr>
                <td><strong>${p.code || 'N/A'}</strong></td>
                <td>${p.what?.substring(0, 60) || ''}${p.what?.length > 60 ? '...' : ''}</td>
                <td>${p.where || 'N/A'}</td>
                <td>${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'}</td>
                <td>${p.who?.name || 'N/A'}</td>
                <td><span class="badge ${statusClass}">${statusText}</span></td>
              </tr>
            `;
          }).join('')}
        </tbody>
       </table>
       ${stats.plans.length > 50 ? `<p style="margin-top: 16px; text-align: center; color: #64748b;">* Mostrando os 50 planos mais recentes. Total: ${stats.plans.length} planos.</p>` : ''}
    </div>
    
    <div class="footer">
      🤖 Gerado pelo BOTAÇÃO AI • Sistema de Gestão 5W2H • Relatório Oficial
    </div>
  </div>
  
  <script>
    const ctx = document.getElementById('statusChart').getContext('2d');
    new Chart(ctx, {
      type: 'pie',
      data: {
        labels: ${JSON.stringify(stats.pieChartData.map(d => d.name))},
        datasets: [{
          data: ${JSON.stringify(stats.pieChartData.map(d => d.value))},
          backgroundColor: ${JSON.stringify(stats.pieChartData.map(d => d.color))},
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: { position: 'bottom' },
          tooltip: { callbacks: { label: (ctx) => \`\${ctx.label}: \${ctx.raw} planos (\${((ctx.raw / ${stats.totalGeral}) * 100).toFixed(1)}%)\` } }
        }
      }
    });
  </script>
</body>
</html>`;
}

// ============================================================
// HANDLER PRINCIPAL
// ============================================================

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format') || 'excel';
    const reportType = searchParams.get('report') || 'actions';
    const filter = searchParams.get('filter') || '';
    
    console.log(`📥 [DOWNLOAD] Formato: ${format}, Tipo: ${reportType}, Filtro: "${filter}"`);
    
    // Parse do filtro para entender o que o usuário quer
    const filterInfo = parseFilterToQuery(filter);
    console.log(`🔍 [DOWNLOAD] Filtro interpretado:`, filterInfo);
    
    // Construir where clause para o Prisma
    const whereClause: any = {};
    
    if (filterInfo.eventName) {
      const event = await prisma.event.findFirst({
        where: {
          OR: [
            { name: { contains: filterInfo.eventName, mode: 'insensitive' } },
            { title: { contains: filterInfo.eventName, mode: 'insensitive' } }
          ]
        },
        select: { id: true }
      });
      if (event) whereClause.eventId = event.id;
    }
    
    if (filterInfo.month) {
      const [year, month] = filterInfo.month.split('-');
      const startDate = new Date(parseInt(year), parseInt(month) - 1, 1);
      const endDate = new Date(parseInt(year), parseInt(month), 0);
      whereClause.createdAt = { gte: startDate, lte: endDate };
    }
    
    if (filterInfo.area) {
      const teams = await prisma.team.findMany({
        where: {
          setor: { contains: filterInfo.area, mode: 'insensitive' }
        },
        select: { id: true }
      });
      const teamIds = teams.map(t => t.id);
      if (teamIds.length > 0) {
        whereClause.teamId = { in: teamIds };
      } else {
        whereClause.OR = [
          { what: { contains: filterInfo.area, mode: 'insensitive' } },
          { where: { contains: filterInfo.area, mode: 'insensitive' } }
        ];
      }
    }
    
    if (filterInfo.searchTerm && !filterInfo.eventName && !filterInfo.month && !filterInfo.area) {
      whereClause.OR = [
        { what: { contains: filterInfo.searchTerm, mode: 'insensitive' } },
        { why: { contains: filterInfo.searchTerm, mode: 'insensitive' } },
        { code: { contains: filterInfo.searchTerm, mode: 'insensitive' } },
        { where: { contains: filterInfo.searchTerm, mode: 'insensitive' } }
      ];
    }
    
    // Para relatório de planos de ação (actions)
    if (reportType === 'actions') {
      const stats = await getActionPlanStats(whereClause, filterInfo);
      
      // Se for Excel (CSV)
      if (format === 'excel') {
        let csv = '\uFEFF'; // BOM para UTF-8
        csv += 'Código;O que;Por que;Onde;Quando;Como;Prioridade;Status;Responsável;Líder;Equipe;Evento;Orçamento\n';
        
        stats.plans.forEach(p => {
          csv += `"${p.code || 'N/A'}";`;
          csv += `"${(p.what || '').replace(/"/g, '""')}";`;
          csv += `"${(p.why || '').replace(/"/g, '""')}";`;
          csv += `"${(p.where || '').replace(/"/g, '""')}";`;
          csv += `"${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : ''}";`;
          csv += `"${(p.how || '').replace(/"/g, '""')}";`;
          csv += `"${p.priority || 'media'}";`;
          csv += `"${p.status || 'ABERTA'}";`;
          csv += `"${p.who?.name || 'N/A'}";`;
          csv += `"${p.leader?.name || 'N/A'}";`;
          csv += `"${p.team?.name || 'N/A'}";`;
          csv += `"${p.event?.title || p.event?.name || 'N/A'}";`;
          csv += `"${p.budget || 'R$ 0,00'}"\n`;
        });
        
        const filename = filter ? `Planos_Acao_${filter.replace(/[^\w]/g, '_')}.csv` : 'Planos_Acao_5W2H.csv';
        
        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-cache'
          }
        });
      }
      
      // Para PDF (HTML com estilo para impressão) ou WORD
      if (format === 'pdf' || format === 'word') {
        const html = generateProfessionalHTML(stats, filterInfo, reportType, filter);
        
        const filename = filter 
          ? `Relatorio_Planos_Acao_${filter.replace(/[^\w]/g, '_')}.html`
          : 'Relatorio_Planos_Acao_5W2H.html';
        
        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword' : 'text/html',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-cache'
          }
        });
      }
    }
    
    // Para relatório de equipes (teams)
    if (reportType === 'teams') {
      const teams = await prisma.team.findMany({
        include: {
          members: { select: { id: true, name: true, role: true, shift: true } },
          actionPlans: { select: { id: true, status: true, code: true, what: true } }
        }
      });
      
      if (format === 'excel') {
        let csv = '\uFEFF';
        csv += 'Equipe;Setor;Quantidade Membros;Total Planos;Concluídos;Taxa Conclusão;Membros\n';
        
        teams.forEach(t => {
          const total = t.actionPlans.length;
          const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
          const percentage = total > 0 ? ((completed / total) * 100).toFixed(1) : 0;
          const membersList = t.members.map(m => m.name).join(' | ');
          
          csv += `"${t.name}";"${t.setor || 'Geral'}";${t.members.length};${total};${completed};${percentage}%;"${membersList}"\n`;
        });
        
        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Relatorio_Equipes.csv"'
          }
        });
      }
      
      // HTML para equipes
      if (format === 'pdf' || format === 'word') {
        let html = `<!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"><title>Relatório de Equipes</title>
        <style>
          body { font-family: Arial; padding: 40px; }
          h1 { color: #1e3a8a; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
          th { background: #1e3a8a; color: white; }
        </style>
        </head>
        <body>
        <h1>📊 Relatório de Desempenho das Equipes</h1>
        <p>Gerado em ${new Date().toLocaleString('pt-BR')}</p>
        ${filter ? `<p><strong>Filtro aplicado:</strong> ${filter}</p>` : ''}
        <table>
          <thead><tr><th>Equipe</th><th>Setor</th><th>Membros</th><th>Total Planos</th><th>Concluídos</th><th>Taxa</th></tr></thead>
          <tbody>
            ${teams.map(t => {
              const total = t.actionPlans.length;
              const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
              const percentage = total > 0 ? ((completed / total) * 100).toFixed(1) : 0;
              return `<tr>
                <td>${t.name}</td>
                <td>${t.setor || 'Geral'}</td>
                <td>${t.members.length}</td>
                <td>${total}</td>
                <td>${completed}</td>
                <td><strong>${percentage}%</strong></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
        <p style="margin-top: 40px; font-size: 12px; color: #666;">🤖 Gerado pelo BOTAÇÃO AI</p>
        </body>
        </html>`;
        
        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword' : 'text/html',
            'Content-Disposition': `attachment; filename="Relatorio_Equipes.html"`
          }
        });
      }
    }
    
    return NextResponse.json({ error: 'Tipo de relatório ou formato não suportado.' }, { status: 400 });
    
  } catch (error: any) {
    console.error('❌ Erro ao gerar download:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
