import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import nodemailer from 'nodemailer';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import PDFDocument from 'pdfkit';

// Força Next.js a rodar em Node runtime para usar pdfkit nativamente sem restrições de Edge
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface StatusCount {
  _count: { _all: number };
  status: string;
}

/**
 * Helper para construir o gráfico e o corpo do PDF e retornar um Buffer binário
 */
async function generatePdfReport(data: {
  formattedDate: string;
  total: number;
  abertas: number;
  emAndamento: number;
  concluidas: number;
  atrasadas: number;
  canceladas: number;
  usersStats: {
    name: string;
    role: string;
    createdCount: number;
    completedCount: number;
    pendingCount: number;
  }[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      // 1. Cabeçalho Principal (Banner Preto/Slate)
      doc.rect(50, 40, 495, 65).fill('#0f172a');
      doc.fillColor('#ffffff')
         .fontSize(15)
         .font('Helvetica-Bold')
         .text('PAINEL 5W2H - RELATÓRIO DIÁRIO DE DESEMPENHO', 70, 52);
      doc.fillColor('#94a3b8')
         .fontSize(9)
         .font('Helvetica')
         .text(`Relatório executivo consolidado • Criado em ${data.formattedDate} às 16:30`, 70, 75);

      // 2. Quadro de Indicadores (Metas e Ações)
      doc.fillColor('#1e293b')
         .fontSize(11)
         .font('Helvetica-Bold')
         .text('Indicadores de Execução Consolidados', 50, 130);

      const colY = 145;
      const colWidth = 112.5;
      const colGap = 15;

      // Desenhar 4 Molduras para Kpis
      const kpis = [
        { title: 'TOTAL DE AÇÕES', value: data.total, color: '#475569', bg: '#f1f5f9' },
        { title: 'ABERTAS / ANDAM.', value: data.abertas + data.emAndamento, color: '#2563eb', bg: '#eff6ff' },
        { title: 'CONCLUÍDAS', value: data.concluidas, color: '#16a34a', bg: '#f0fdf4' },
        { title: 'ATRASADAS', value: data.atrasadas, color: '#dc2626', bg: '#fef2f2' },
      ];

      kpis.forEach((kpi, i) => {
        const xOffset = 50 + i * (colWidth + colGap);
        // Box background
        doc.rect(xOffset, colY, colWidth, 55).fill(kpi.bg);
        doc.rect(xOffset, colY, colWidth, 55).lineWidth(1).stroke('#e2e8f0');
        
        // Text inside box
        doc.fillColor('#64748b')
           .fontSize(7)
           .font('Helvetica-Bold')
           .text(kpi.title, xOffset + 8, colY + 12);
           
        doc.fillColor(kpi.color)
           .fontSize(18)
           .font('Helvetica-Bold')
           .text(String(kpi.value), xOffset + 8, colY + 24);
      });

      // 3. Gráfico de Distribuição Horizontal Segregado
      doc.fillColor('#1e293b')
         .fontSize(11)
         .font('Helvetica-Bold')
         .text('Distribuição Percentual de Status das Ações', 50, 225);

      // Calcular larguras proporcionais para a barra de loading horizontal (Total 495px)
      const graphY = 242;
      const graphHeight = 16;
      const totalWidth = 495;
      
      const pctConcluidas = data.total > 0 ? data.concluidas / data.total : 0;
      const pctEmAndamento = data.total > 0 ? data.emAndamento / data.total : 0;
      const pctAbertas = data.total > 0 ? data.abertas / data.total : 0;
      const pctAtrasadas = data.total > 0 ? data.atrasadas / data.total : 0;
      const pctCanceladas = data.total > 0 ? data.canceladas / data.total : 0;

      const wConcluidas = totalWidth * pctConcluidas;
      const wEmAndamento = totalWidth * pctEmAndamento;
      const wAbertas = totalWidth * pctAbertas;
      const wAtrasadas = totalWidth * pctAtrasadas;
      const wCanceladas = totalWidth * pctCanceladas;

      // Desenhar barra segmentada colorida
      let currentX = 50;
      if (data.total === 0) {
        doc.rect(currentX, graphY, totalWidth, graphHeight).fill('#e2e8f0');
        doc.fillColor('#64748b')
           .fontSize(8)
           .font('Helvetica')
           .text('Nenhuma ação cadastrada no momento para plotagem.', currentX + 10, graphY + 4);
      } else {
        if (wConcluidas > 0) {
          doc.rect(currentX, graphY, wConcluidas, graphHeight).fill('#22c55e');
          currentX += wConcluidas;
        }
        if (wEmAndamento > 0) {
          doc.rect(currentX, graphY, wEmAndamento, graphHeight).fill('#f97316');
          currentX += wEmAndamento;
        }
        if (wAbertas > 0) {
          doc.rect(currentX, graphY, wAbertas, graphHeight).fill('#3b82f6');
          currentX += wAbertas;
        }
        if (wAtrasadas > 0) {
          doc.rect(currentX, graphY, wAtrasadas, graphHeight).fill('#ef4444');
          currentX += wAtrasadas;
        }
        if (wCanceladas > 0) {
          doc.rect(currentX, graphY, wCanceladas, graphHeight).fill('#6b7280');
          currentX += wCanceladas;
        }
      }

      // Legenda de Status com cores correspondentes
      const legendY = 265;
      const legendItems = [
        { label: `Conclúida: ${(pctConcluidas * 100).toFixed(0)}%`, color: '#22c55e' },
        { label: `Em Andamento: ${(pctEmAndamento * 100).toFixed(0)}%`, color: '#f97316' },
        { label: `Aberta: ${(pctAbertas * 100).toFixed(0)}%`, color: '#3b82f6' },
        { label: `Atrasada: ${(pctAtrasadas * 100).toFixed(0)}%`, color: '#ef4444' },
        { label: `Cancelada: ${(pctCanceladas * 100).toFixed(0)}%`, color: '#6b7280' },
      ];

      legendItems.forEach((item, i) => {
        const xLegend = 50 + i * 99;
        doc.rect(xLegend, legendY + 2, 7, 7).fill(item.color);
        doc.fillColor('#475569')
           .fontSize(7)
           .font('Helvetica-Bold')
           .text(item.label, xLegend + 12, legendY + 2);
      });

      // 4. Seção Individual de Desempenho (Fulano abriu X e concluiu Y)
      doc.fillColor('#1e293b')
         .fontSize(11)
         .font('Helvetica-Bold')
         .text('Desempenho da Equipe (Ações Geradas vs Concluídas)', 50, 300);

      // Cabeçalho da Tabela
      const tableY = 320;
      doc.rect(50, tableY, 495, 20).fill('#f1f5f9');
      
      doc.fillColor('#475569').fontSize(8).font('Helvetica-Bold');
      doc.text('Nome do Colaborador', 55, tableY + 6);
      doc.text('Cargo', 220, tableY + 6);
      doc.text('Ações Criadas (Abriu)', 320, tableY + 6, { width: 70, align: 'center' });
      doc.text('Ações Resolvidas', 400, tableY + 6, { width: 70, align: 'center' });
      doc.text('Pendências', 475, tableY + 6, { width: 60, align: 'center' });

      let currentY = tableY + 20;

      data.usersStats.forEach((user) => {
        // Nova página se aproximando do limite
        if (currentY > 750) {
          doc.addPage();
          // Redesenha cabeçalho básico de tabela na nova página
          doc.rect(50, 50, 495, 20).fill('#f1f5f9');
          doc.fillColor('#475569').fontSize(8).font('Helvetica-Bold');
          doc.text('Nome do Colaborador', 55, 56);
          doc.text('Cargo', 220, 56);
          doc.text('Ações Criadas (Abriu)', 320, 56, { width: 70, align: 'center' });
          doc.text('Ações Resolvidas', 400, 56, { width: 70, align: 'center' });
          doc.text('Pendências', 475, 56, { width: 60, align: 'center' });
          currentY = 70;
        }

        // Desenhar linha de dados
        doc.fillColor('#0f172a').fontSize(8).font('Helvetica');
        doc.text(user.name.substring(0, 30), 55, currentY + 6);
        doc.text(user.role, 220, currentY + 6);
        doc.text(String(user.createdCount), 320, currentY + 6, { width: 70, align: 'center' });
        doc.text(String(user.completedCount), 400, currentY + 6, { width: 70, align: 'center' });
        
        const isLateColor = user.pendingCount > 0 ? '#1e293b' : '#64748b';
        doc.fillColor(isLateColor).text(String(user.pendingCount), 475, currentY + 6, { width: 60, align: 'center' });

        // Linha divisória fina
        doc.strokeColor('#f1f5f9').lineWidth(1).moveTo(50, currentY + 18).lineTo(545, currentY + 18).stroke();
        currentY += 18;
      });

      // Rodapé da Página
      doc.fillColor('#94a3b8').fontSize(7).font('Helvetica');
      doc.text('Gerado via Sistema Integrado de Auditorias e Planos de Ação 5W2H', 50, 785, { width: 495, align: 'center' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function GET(req: NextRequest) {
  try {
    console.log('🔔 [CRON/REPORT] Iniciando rotina diária de geração de relatórios de desempenho...');
    const searchParams = req.nextUrl.searchParams;
    const downloadParam = searchParams.get('download') === 'true';

    // 1. Obter Data e Hora de Hoje Formatada em Português
    const todayStr = format(new Date(), "dd 'de' MMMM 'de' yyyy", { locale: ptBR });

    // 2. Extrair Métricas de Volume Globais direct via Prisma
    const aggregateStatus = await prisma.actionPlan.groupBy({
      by: ['status'],
      _count: {
        _all: true,
      },
    });

    const counts: Record<string, number> = {
      ABERTA: 0,
      EM_ANDAMENTO: 0,
      CONCLUIDA: 0,
      ATRASADA: 0,
      CANCELADA: 0,
    };

    aggregateStatus.forEach((stat) => {
      counts[stat.status] = stat._count._all;
    });

    const totalActions = await prisma.actionPlan.count();

    // 3. Montar Relatório Detalhado por Colaborador "Fulano abriu tantas e concluiu tantas"
    const dbUsers = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        ledPlans: {
          select: {
            id: true,
            status: true,
          },
        },
        actionPlans: {
          select: {
            id: true,
            status: true,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    const usersStats = dbUsers.map((user) => {
      const createdCount = user.ledPlans.length; // Quantas abriu/liderou
      const completedCount = user.actionPlans.filter((p) => p.status === 'CONCLUIDA').length; // Quantas concluiu
      const pendingCount = user.actionPlans.filter((p) => p.status === 'ABERTA' || p.status === 'EM_ANDAMENTO').length; // Em aberto
      return {
        name: user.name || 'Sem nome (ID: ' + user.id.substring(0, 5) + ')',
        role: user.role,
        createdCount,
        completedCount,
        pendingCount,
      };
    });

    // 4. Gerar o arquivo PDF binário completo com gráficos vetoriais
    const pdfBuffer = await generatePdfReport({
      formattedDate: todayStr,
      total: totalActions,
      abertas: counts.ABERTA,
      emAndamento: counts.EM_ANDAMENTO,
      concluidas: counts.CONCLUIDA,
      atrasadas: counts.ATRASADA,
      canceladas: counts.CANCELADA,
      usersStats,
    });

    // Se o usuário solicitou apenas o download para testar visualmente o PDF
    if (downloadParam) {
      console.log('💾 [CRON/REPORT] Retornando PDF gerado diretamente para download do desenvolvedor.');
      return new NextResponse(pdfBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="Relatorio_Desempenho_5W2H.pdf"',
          'Content-Length': pdfBuffer.length.toString(),
        },
      });
    }

    // 5. Filtrar destinatários que receberão o e-mail diário ("Analistas" e "Supervisores")
    let recipients = await prisma.user.findMany({
      where: {
        role: {
          in: ['SUPERVISOR', 'ANALISTA', 'ADMIN'], // Também incluímos Administradores para sua conveniência
        },
        email: {
          not: null,
          not: '',
        },
      },
      select: {
        name: true,
        email: true,
        role: true,
      },
    });

    console.log(`🎯 [CRON/REPORT] Destinatários ideais encontrados com e-mail cadastrado (Analistas/Supervisores): ${recipients.length}`);

    // Fallback de contingência caso o banco esteja zerado ou sem e-mails fictícios de analistas
    if (recipients.length === 0) {
      console.warn('⚠️ [CRON/REPORT] Nenhum e-mail de analista ou supervisor encontrado no banco. Buscando e-mails gerais como fallback de segurança...');
      const fallbackUsers = await prisma.user.findMany({
        where: {
          email: {
            not: null,
            not: '',
          },
        },
        take: 10,
        select: {
          name: true,
          email: true,
          role: true,
        },
      });
      recipients = fallbackUsers;
    }

    // 6. Configurar o envio via SMTP Transporter se devidamente parametrizado
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = process.env.SMTP_PORT;
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpFrom = process.env.SMTP_FROM || '"Auditoria 5W2H" <no-reply@5w2h.com>';

    let emailStatus = 'Simulado (SMTP ausente no .env)';
    let smtpErrorDetails = null;

    if (smtpHost && smtpPort && smtpUser && smtpPass) {
      try {
        console.log(`📧 [CRON/REPORT] Iniciando disparos de e-mail via SMTP (${smtpHost}:${smtpPort}) para os destinatários...`);
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: parseInt(smtpPort),
          secure: smtpPort === '465', // true para porta SSL 465, false para outras
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });

        const emailsToSend = recipients.map((r) => r.email).filter((e): e is string => !!e);

        if (emailsToSend.length > 0) {
          // Criar uma tabela estilizada para o corpo do e-mail HTML
          const rowHtml = usersStats.map((u) => `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px; font-weight: bold; color: #1e293b;">${u.name}</td>
              <td style="padding: 8px; color: #64748b;">${u.role}</td>
              <td style="padding: 8px; text-align: center; font-weight: bold; color: #2563eb;">${u.createdCount}</td>
              <td style="padding: 8px; text-align: center; font-weight: bold; color: #16a34a;">${u.completedCount}</td>
              <td style="padding: 8px; text-align: center; color: #dc2626;">${u.pendingCount}</td>
            </tr>
          `).join('');

          const emailHtml = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">
              <div style="background-color: #0f172a; padding: 24px; color: #ffffff; text-align: center;">
                <h2 style="margin: 0; font-size: 20px;">Relatório Diário de Desempenho 5W2H</h2>
                <p style="margin: 6px 0 0; color: #94a3b8; font-size: 13px;">Consolidado de Ações do Dia - 16h30</p>
              </div>
              <div style="padding: 24px;">
                <p>Olá,</p>
                <p>Anexamos a este e-mail o <strong>Relatório Executivo em PDF</strong> contendo toda a performance de planos de ação atualizada até o dia de hoje, <strong>${todayStr}</strong>.</p>
                
                <h3 style="color: #0f172a; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 24px;">Visão Geral do Quadro de Ações</h3>
                <div style="display: flex; gap: 8px; justify-content: space-around; margin: 16px 0;">
                  <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center; width: 22%;">
                    <div style="font-size: 10px; color: #64748b; font-weight: bold;">TOTAL</div>
                    <div style="font-size: 18px; font-weight: bold; color: #0f172a; margin-top: 4px;">${totalActions}</div>
                  </div>
                  <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px; text-align: center; width: 22%;">
                    <div style="font-size: 10px; color: #2563eb; font-weight: bold;">ATALHO</div>
                    <div style="font-size: 18px; font-weight: bold; color: #2563eb; margin-top: 4px;">${counts.ABERTA + counts.EM_ANDAMENTO}</div>
                  </div>
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 12px; text-align: center; width: 22%;">
                    <div style="font-size: 10px; color: #16a34a; font-weight: bold;">CONCLUÍDAS</div>
                    <div style="font-size: 18px; font-weight: bold; color: #16a34a; margin-top: 4px;">${counts.CONCLUIDA}</div>
                  </div>
                  <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 12px; text-align: center; width: 22%;">
                    <div style="font-size: 10px; color: #dc2626; font-weight: bold;">ATRASADAS</div>
                    <div style="font-size: 18px; font-weight: bold; color: #dc2626; margin-top: 4px;">${counts.ATRASADA}</div>
                  </div>
                </div>

                <h3 style="color: #0f172a; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 24px;">Desempenho da Equipe</h3>
                <table style="width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px;">
                  <thead>
                    <tr style="background-color: #f1f5f9; text-align: left;">
                      <th style="padding: 8px; color: #475569;">Colaborador</th>
                      <th style="padding: 8px; color: #475569;">Cargo</th>
                      <th style="padding: 8px; color: #475569; text-align: center;">Abriu</th>
                      <th style="padding: 8px; color: #475569; text-align: center;">Concluiu</th>
                      <th style="padding: 8px; color: #475569; text-align: center;">Pendentes</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rowHtml}
                  </tbody>
                </table>
                
                <p style="margin-top: 24px; font-size: 13px; color: #64748b;"><em>O PDF anexo contém informações completas de auditoria, fluxos de atraso e gráfico analítico de performance.</em></p>
              </div>
              <div style="background-color: #f8fafc; padding: 16px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
                Este é um e-mail automatizado gerado pelo Painel de Gestão de Auditoria 5W2H.
              </div>
            </div>
          `;

          // Executa o envio agrupado de e-mails
          await transporter.sendMail({
            from: smtpFrom,
            to: emailsToSend.join(', '),
            subject: `📊 Relatório Diário de Desempenho 5W2H - ${new Date().toLocaleDateString('pt-BR')}`,
            html: emailHtml,
            attachments: [
              {
                filename: `Relatorio_Desempenho_5W2H_${format(new Date(), 'yyyy-MM-dd')}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf',
              },
            ],
          });

          console.log(`✅ [CRON/REPORT] E-mails disparados com absoluto sucesso para ${emailsToSend.length} destinatários.`);
          emailStatus = `Enviado com sucesso para ${emailsToSend.length} destinatários (${emailsToSend.join(', ')})`;
        } else {
          emailStatus = 'Nenhum destinatário com e-mail válido encontrado para disparo.';
        }
      } catch (smtpErr: any) {
        console.error('❌ [CRON/REPORT] Erro ao enviar e-mail via SMTP:', smtpErr);
        emailStatus = 'Falha no envio via SMTP';
        smtpErrorDetails = smtpErr?.message || String(smtpErr);
      }
    } else {
      console.warn('⚠️ [CRON/REPORT] Credenciais SMTP ausentes. E-mail simulado com sucesso em logs. Configure SMTP_* no .env do servidor para disparar e-mails reais no horário agendado.');
    }

    // 7. Retornar um JSON executivo descritivo e transparente ao solicitador (útil para acionar via Cloud Scheduler)
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      execTime: '16:30',
      dataBaseDate: todayStr,
      metrics: {
        totalActions,
        counts,
      },
      recipients: recipients.map((r) => ({ name: r.name, email: r.email, role: r.role })),
      emailStatus,
      smtpErrorDetails,
      instructions: {
        howToAutomate: 'Configure um job cronológico no GCP Google Cloud Scheduler para disparar uma requisição GET diária à URL de produção /api/cron/daily-report às 16:30 local.',
        configurationRequired: 'Certifique-se de configurar as chaves SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM nas configurações de variáveis de ambiente no painel de controle.',
        manualDownloadTest: 'Você pode testar a renderização do PDF no navegador a qualquer momento acessando esta rota com o parâmetro: ?download=true',
      },
    });
  } catch (error: any) {
    console.error('❌ [CRON/REPORT] Erro crítico ao compilar o relatório diário:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Erro desconhecido',
      },
      { status: 500 }
    );
  }
}
