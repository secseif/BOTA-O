import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format') || 'excel';
    const reportType = searchParams.get('report') || 'actions';

    // Query data
    if (reportType === 'actions') {
      const plans = await prisma.actionPlan.findMany({
        include: {
          who: true,
          leader: true,
          team: true
        },
        orderBy: { createdAt: 'desc' }
      });

      if (format === 'excel') {
        let csv = '\uFEFF'; // Excel UTF-8 BOM
        csv += 'Código;O que;Por que;Onde;Quando;Como;Prioridade;Status;Responsável;Equipe;Orçamento\n';
        plans.forEach(p => {
          csv += `"${p.code || 'N/A'}";"${p.what?.replace(/"/g, '""') || ''}";"${p.why?.replace(/"/g, '""') || ''}";"${p.where?.replace(/"/g, '""') || ''}";"${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : ''}";"${p.how?.replace(/"/g, '""') || ''}";"${p.priority || 'media'}";"${p.status || 'ABERTA'}";"${p.who?.name || 'N/A'}";"${p.team?.name || 'N/A'}";"${p.budget || 'R$ 0,00'}"\n`;
        });

        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Planilha_Planos_Acao_5W2H.csv"'
          }
        });
      }

      if (format === 'word' || format === 'pdf') {
        // Simple and beautiful styled HTML
        let html = `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <title>Relatório de Planos de Ação 5W2H</title>
            <style>
              body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f8fafc; color: #1e293b; padding: 40px; }
              .header { border-bottom: 3px solid #3b82f6; padding-bottom: 20px; margin-bottom: 30px; }
              h1 { font-size: 28px; font-weight: 800; color: #1e3a8a; margin: 0; }
              .meta { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; margin-top: 5px; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05); }
              th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #e2e8f0; }
              th { background-color: #1e3a8a; color: #ffffff; font-weight: 700; font-size: 12px; text-transform: uppercase; }
              tr:hover { background-color: #f1f5f9; }
              .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
              .badge-open { bg-blue-100; color: #1e40af; background: #dbeafe; }
              .badge-done { background: #d1fae5; color: #065f46; }
              .badge-late { background: #fee2e2; color: #991b1b; }
              .btn-print { background: #3b82f6; color: white; border: none; padding: 10px 20px; border-radius: 6px; font-weight: bold; cursor: pointer; float: right; }
              @media print { .btn-print { display: none; } }
            </style>
          </head>
          <body>
            <button class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
            <div class="header">
              <h1>RELATÓRIO DE PLANOS DE AÇÃO 5W2H</h1>
              <div class="meta">Exportado em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} • BOTAÇÃO AI</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>O que (What)</th>
                  <th>Onde (Where)</th>
                  <th>Quando (When)</th>
                  <th>Responsável</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
        `;

        plans.forEach(p => {
          const statusClass = p.status === 'CONCLUIDA' ? 'badge-done' : p.status === 'ATRASADA' ? 'badge-late' : 'badge-open';
          html += `
            <tr>
              <td><strong>${p.code || 'N/A'}</strong></td>
              <td>${p.what || ''}</td>
              <td>${p.where || ''}</td>
              <td>${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : ''}</td>
              <td>${p.who?.name || 'N/A'}</td>
              <td><span class="badge ${statusClass}">${p.status || 'ABERTA'}</span></td>
            </tr>
          `;
        });

        html += `
              </tbody>
            </table>
          </body>
          </html>
        `;

        const filename = reportType === 'actions' ? 'Planos_Acao_5W2H.html' : 'Relatorio.html';
        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`
          }
        });
      }
    }

    if (reportType === 'teams') {
      const teams = await prisma.team.findMany({
        include: {
          members: true,
          actionPlans: true
        }
      });

      if (format === 'excel') {
        let csv = '\uFEFF'; 
        csv += 'Equipe;Setor;Líder/Turno;Integrantes;Total Planos;Planos Concluídos;Porcentagem\n';
        teams.forEach(t => {
          const membersList = t.members.map(m => m.name).join(' | ');
          const total = t.actionPlans.length;
          const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
          const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
          csv += `"${t.name}";"${t.setor || 'Geral'}";"${t.shift || 'N/A'}";"${membersList}";${total};${completed};${percentage}%\n`;
        });

        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Desempenho_Equipes.csv"'
          }
        });
      }

      if (format === 'word' || format === 'pdf') {
        let html = `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <title>Relatório de Desempenho das Equipes</title>
            <style>
              body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f8fafc; color: #1e293b; padding: 40px; }
              .header { border-bottom: 3px solid #10b981; padding-bottom: 20px; margin-bottom: 30px; }
              h1 { font-size: 28px; font-weight: 800; color: #065f46; margin: 0; }
              .meta { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; margin-top: 5px; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05); }
              th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #e2e8f0; }
              th { background-color: #065f46; color: #ffffff; font-weight: 700; font-size: 12px; text-transform: uppercase; }
              tr:hover { background-color: #f1f5f9; }
              .btn-print { background: #10b981; color: white; border: none; padding: 10px 20px; border-radius: 6px; font-weight: bold; cursor: pointer; float: right; }
              @media print { .btn-print { display: none; } }
            </style>
          </head>
          <body>
            <button class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
            <div class="header">
              <h1>RELATÓRIO DE DESEMPENHO DAS EQUIPES Operativas</h1>
              <div class="meta">Exportado em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} • BOTAÇÃO AI</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Nome da Equipe</th>
                  <th>Setor</th>
                  <th>Membros</th>
                  <th>Total Ações</th>
                  <th>Concluídas</th>
                  <th>Aproveitamento</th>
                </tr>
              </thead>
              <tbody>
        `;

        teams.forEach(t => {
          const total = t.actionPlans.length;
          const completed = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
          const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
          html += `
            <tr>
              <td><strong>${t.name}</strong></td>
              <td>${t.setor || 'Geral'}</td>
              <td>${t.members.length} colaboradores</td>
              <td>${total}</td>
              <td>${completed}</td>
              <td><strong>${percentage}%</strong></td>
            </tr>
          `;
        });

        html += `
              </tbody>
            </table>
          </body>
          </html>
        `;

        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Desempenho_Equipes.html"'
          }
        });
      }
    }

    if (reportType === 'routines') {
      const routines = await prisma.routine.findMany({
        include: {
          responsibleUser: true,
          items: true
        }
      });

      if (format === 'excel') {
        let csv = '\uFEFF'; 
        csv += 'Rotina;Frequência;Intervalo;Responsável;Frequência;Status;Itens\n';
        routines.forEach(r => {
          const itemsString = r.items.map(item => item.description).join(' | ');
          csv += `"${r.title}";"${r.frequency}";${r.interval};"${r.responsibleUser?.name || 'N/A'}";"${r.status}";"${itemsString}"\n`;
        });

        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Rotinas_Operacionais.csv"'
          }
        });
      }

      if (format === 'word' || format === 'pdf') {
        let html = `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <title>Relatório de Rotinas Operacionais</title>
            <style>
              body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f8fafc; color: #1e293b; padding: 40px; }
              .header { border-bottom: 3px solid #d97706; padding-bottom: 20px; margin-bottom: 30px; }
              h1 { font-size: 28px; font-weight: 800; color: #78350f; margin: 0; }
              .meta { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; margin-top: 5px; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05); }
              th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #e2e8f0; }
              th { background-color: #78350f; color: #ffffff; font-weight: 700; font-size: 12px; text-transform: uppercase; }
              tr:hover { background-color: #f1f5f9; }
              .btn-print { background: #d97706; color: white; border: none; padding: 10px 20px; border-radius: 6px; font-weight: bold; cursor: pointer; float: right; }
              @media print { .btn-print { display: none; } }
            </style>
          </head>
          <body>
            <button class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
            <div class="header">
              <h1>CONTROLE DE ROTINAS OPERACIONAIS</h1>
              <div class="meta">Exportado em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')} • BOTAÇÃO AI</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Rotina</th>
                  <th>Frequência</th>
                  <th>Responsável</th>
                  <th>Qtd Checklist</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
        `;

        routines.forEach(r => {
          html += `
            <tr>
              <td><strong>${r.title}</strong><br><small>${r.description || ''}</small></td>
              <td>${r.frequency}</td>
              <td>${r.responsibleUser?.name || 'N/A'}</td>
              <td>${r.items.length} itens</td>
              <td>${r.status}</td>
            </tr>
          `;
        });

        html += `
              </tbody>
            </table>
          </body>
          </html>
        `;

        return new Response(html, {
          headers: {
            'Content-Type': format === 'word' ? 'application/msword; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Rotinas_Operacionais.html"'
          }
        });
      }
    }

    return NextResponse.json({ error: 'Relatório ou formato ilegal pedido.' }, { status: 400 });
  } catch (error: any) {
    console.error('Error generating file download:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
