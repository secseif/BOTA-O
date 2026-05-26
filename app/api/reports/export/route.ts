import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveOrg } from '@/app/actions/stats';

// Helper to resolve orgId or fallback
function getOrgId() {
  return 'cmnenuh3z0000s6at7vf62i7b'; // default org id
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format') || 'excel';
    const type = searchParams.get('type') || 'action_plans';

    const orgId = getOrgId();

    if (type === 'action_plans') {
      const plans = await prisma.actionPlan.findMany({
        where: { organizationId: orgId },
        include: {
          who: { select: { name: true, email: true } },
          leader: { select: { name: true } },
          team: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' }
      });

      if (format === 'excel') {
        // Generate CSV file
        let csv = 'Código;O que fazer (What);Por que fazer (Why);Onde fazer (Where);Quando (When);Como fazer (How);Quem (Who);Líder;Prioridade SLA;Status;Custo (Budget)\n';
        plans.forEach(p => {
          const escape = (str?: string | null) => (str || '').replace(/"/g, '""').replace(/;/g, ',');
          csv += `"${p.code || ''}";"${escape(p.what)}";"${escape(p.why)}";"${escape(p.where)}";"${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : ''}";"${escape(p.how)}";"${escape(p.who?.name)}";"${escape(p.leader?.name)}";"${p.prioritySLA}";"${p.status}";"${escape(p.budget)}"\n`;
        });

        return new Response(new TextEncoder().encode('\uFEFF' + csv), {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Relatorio_Planos_de_Acao_5W2H.csv"'
          }
        });
      }

      // Word / PDF Mode (renders premium aligned document structure)
      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Relatórios de Planos de Ação 5W2H</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #222; }
            h1 { color: #0078d4; border-bottom: 2px solid #0078d4; padding-bottom: 10px; font-size: 24px; }
            h2 { color: #555; font-size: 14px; margin-top: -10px; margin-bottom: 30px; letter-spacing: 1px; text-transform: uppercase; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th { background-color: #0078d4; color: white; padding: 12px; font-size: 12px; text-align: left; }
            td { padding: 12px; border: 1px solid #e1dfdd; font-size: 11px; }
            tr:nth-child(even) { background-color: #f3f2f1; }
            .badge { padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 9px; text-transform: uppercase; }
            .badge-aberta { background-color: #fff1f0; color: #a80000; border: 1px solid #f8d7da; }
            .badge-andamento { background-color: #f2f6fc; color: #0078d4; border: 1px solid #c2dbff; }
            .badge-concluido { background-color: #f0fdf4; color: #107c41; border: 1px solid #bbf7d0; }
          </style>
        </head>
        <body>
          <h1>Relatório Oficial de Planos de Ação 5W2H</h1>
          <h2>Gerado em ${new Date().toLocaleString('pt-BR')} | BOTAÇÃO AI</h2>
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>O Que (What)</th>
                <th>Onde (Where)</th>
                <th>Quem (Who)</th>
                <th>Prazo (When)</th>
                <th>Status</th>
                <th>Custo</th>
              </tr>
            </thead>
            <tbody>
              ${plans.map(p => `
                <tr>
                  <td><strong>${p.code || ''}</strong></td>
                  <td>${p.what}<br/><small style="color:666">${p.why}</small></td>
                  <td>${p.where}</td>
                  <td>${p.who?.name || 'Não atribuído'}</td>
                  <td>${p.when ? new Date(p.when).toLocaleDateString('pt-BR') : 'N/A'}</td>
                  <td><span class="badge badge-${p.status.toLowerCase()}">${p.status}</span></td>
                  <td>${p.budget || 'R$ 0,00'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </body>
        </html>
      `;

      if (format === 'word') {
        return new Response(html, {
          headers: {
            'Content-Type': 'application/msword; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Relatorio_Planos_de_Acao_5W2H.doc"'
          }
        });
      }

      // PDF format (represented via a clean print-ready format page)
      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': 'inline; filename="Relatorio_Planos_de_Acao_5W2H.html"'
        }
      });
    }

    if (type === 'teams_report') {
      const teams = await prisma.team.findMany({
        where: { organizationId: orgId },
        include: {
          members: {
            select: { id: true, name: true, role: true, shift: true }
          },
          actionPlans: {
            select: { id: true, code: true, what: true, status: true }
          }
        }
      });

      if (format === 'excel') {
        let csv = 'Equipe;Setor;Turno;Nome Membro;Função;Total Atividades;Atividades Concluídas;Atividades Pendentes\n';
        teams.forEach(t => {
          const escape = (str?: string | null) => (str || '').replace(/"/g, '""').replace(/;/g, ',');
          
          t.members.forEach(member => {
            const memberPlans = t.actionPlans || [];
            const total = memberPlans.length;
            const concluidas = memberPlans.filter(p => p.status === 'CONCLUIDA').length;
            const pendentes = total - concluidas;

            csv += `"${escape(t.name)}";"${escape(t.setor)}";"${escape(t.shift)}";"${escape(member.name)}";"${member.role}";${total};${concluidas};${pendentes}\n`;
          });
          if (t.members.length === 0) {
            csv += `"${escape(t.name)}";"${escape(t.setor)}";"${escape(t.shift)}";"Nenhum membro";"";0;0;0\n`;
          }
        });

        return new Response(new TextEncoder().encode('\uFEFF' + csv), {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Relatorio_Equipes_e_Performance.csv"'
          }
        });
      }

      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Relatórios das Equipes da Planta</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #222; }
            h1 { color: #107c41; border-bottom: 2px solid #107c41; padding-bottom: 10px; font-size: 24px; }
            h2 { color: #555; font-size: 14px; margin-top: -10px; margin-bottom: 30px; text-transform: uppercase; }
            .team-card { margin-bottom: 35px; border: 1px solid #e1dfdd; border-radius: 8px; overflow: hidden; }
            .team-header { background-color: #f3f2f1; padding: 15px; border-bottom: 1px solid #e1dfdd; }
            .team-title { font-size: 16px; font-weight: bold; color: #107c41; margin: 0; }
            .team-meta { font-size: 11px; color: #666; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; }
            th { background-color: #107c41; color: white; padding: 10px; font-size: 11px; text-align: left; }
            td { padding: 10px; border-bottom: 1px solid #e1dfdd; font-size: 11px; }
            .badge { padding: 2px 6px; border-radius: 4px; font-size: 9px; font-weight: bold; }
            .badge-concluido { background-color: #d1fae5; color: #065f46; }
            .badge-pendente { background-color: #fef3c7; color: #92400e; }
          </style>
        </head>
        <body>
          <h1>Relatório de Equipes, Membros e Performance</h1>
          <h2>Gerado em ${new Date().toLocaleString('pt-BR')} | BOTAÇÃO AI</h2>
          
          ${teams.map(t => {
            const concluidas = t.actionPlans.filter(p => p.status === 'CONCLUIDA').length;
            const pendentes = t.actionPlans.length - concluidas;
            return `
              <div class="team-card">
                <div class="team-header">
                  <div class="team-title">${t.name}</div>
                  <div class="team-meta">Setor: ${t.setor || 'N/A'} | Turno: ${t.shift || 'N/A'} | Atividades: ${concluidas} concluídas, ${pendentes} pendentes</div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th style="width: 40%">Nome do Membro</th>
                      <th style="width: 30%">Função</th>
                      <th style="width: 30%">Total Atividades da Equipe</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${t.members.map(m => `
                      <tr>
                        <td><strong>${m.name}</strong></td>
                        <td>${m.role}</td>
                        <td>${t.actionPlans.length} no total</td>
                      </tr>
                    `).join('')}
                    ${t.members.length === 0 ? `<tr><td colspan="3" style="text-align: center; color: #999; padding: 20px;">Nenhum membro cadastrado nesta equipe.</td></tr>` : ''}
                  </tbody>
                </table>
              </div>
            `;
          }).join('')}
        </body>
        </html>
      `;

      if (format === 'word') {
        return new Response(html, {
          headers: {
            'Content-Type': 'application/msword; charset=utf-8',
            'Content-Disposition': 'attachment; filename="Relatorio_Equipes_e_Performance.doc"'
          }
        });
      }

      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': 'inline; filename="Relatorio_Equipes.html"'
        }
      });
    }

    return NextResponse.json({ error: 'Relatório inválido.' }, { status: 400 });
  } catch (error: any) {
    console.error('Error generating report file:', error);
    return NextResponse.json({ error: 'Erro ao gerar o relatório: ' + error.message }, { status: 500 });
  }
}
