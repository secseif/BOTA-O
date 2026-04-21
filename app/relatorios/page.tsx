
'use client'

import { useState, useEffect } from 'react'
import { getPerformanceReport } from '@/app/actions/reports'
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, Legend, LineChart, Line
} from 'recharts'
import { 
  FileText, Download, TrendingUp, Users, Target, Shield, 
  Calendar, ChevronLeft, ChevronRight, Loader2, Award, Zap
} from 'lucide-react'
import { motion, AnimatePresence } from 'motion/react'
import { cn } from '@/lib/utils'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import * as XLSX from 'xlsx'

export default function ReportsPage() {
  const [reportData, setReportData] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())

  useEffect(() => {
    const loadReport = async () => {
      setIsLoading(true)
      try {
        const data = await getPerformanceReport(month, year)
        setReportData(data)
      } catch (error) {
        console.error('Error loading report:', error)
      } finally {
        setIsLoading(false)
      }
    }
    loadReport()
  }, [month, year])

  const exportToPDF = () => {
    if (!reportData) return
    
    const doc = new jsPDF()
    const primaryColor = '#3b82f6'
    
    // Header
    doc.setFillColor(15, 17, 21)
    doc.rect(0, 0, 210, 40, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(22)
    doc.text('Relatório de Desempenho Mensal', 20, 25)
    doc.setFontSize(10)
    doc.text(`Período: ${month}/${year}`, 20, 32)
    
    // Stats Summary
    doc.setTextColor(30, 30, 30)
    doc.setFontSize(14)
    doc.text('Resumo Executivo', 20, 50)
    
    const statsData = [
      ['Ações Totais', reportData.stats.totalActions],
      ['Ações Concluídas', reportData.stats.completedActions],
      ['Taxa de Eficiência', `${reportData.stats.completionRate.toFixed(1)}%`],
      ['Ações em Atraso', reportData.stats.overdueActions]
    ]

    ;(doc as any).autoTable({
      startY: 55,
      head: [['Métrica', 'Valor']],
      body: statsData,
      theme: 'striped',
      headStyles: { fillOffset: 20, fillColor: [59, 130, 246] }
    })

    // Ranking Table
    doc.text('Ranking de Performance (Gamificação)', 20, (doc as any).lastAutoTable.finalY + 15)
    
    const rankingData = reportData.collaborators.map((c: any, index: number) => [
      index + 1,
      c.name,
      c.role,
      c.setor,
      c.points,
      c.completedThisMonth
    ])

    ;(doc as any).autoTable({
      startY: (doc as any).lastAutoTable.finalY + 20,
      head: [['#', 'Colaborador', 'Cargo', 'Setor', 'Pontos', 'Concluídas']],
      body: rankingData,
      theme: 'grid',
      headStyles: { fillColor: [59, 130, 246] }
    })

    doc.save(`Relatorio_Performance_${month}_${year}.pdf`)
  }

  const exportToExcel = () => {
    if (!reportData) return
    
    const wb = XLSX.utils.book_new()
    
    // Planilha de Colaboradores
    const collabsData = reportData.collaborators.map((c: any) => ({
      Nome: c.name,
      Cargo: c.role,
      Setor: c.setor,
      Pontos: c.points,
      XP: c.xp,
      'Ações Concluídas no Mês': c.completedThisMonth
    }))
    const ws1 = XLSX.utils.json_to_sheet(collabsData)
    XLSX.utils.book_append_sheet(wb, ws1, "Colaboradores")
    
    // Planilha de Setores
    const sectorWs = XLSX.utils.json_to_sheet(reportData.sectorStats)
    XLSX.utils.book_append_sheet(wb, sectorWs, "Setores")
    
    XLSX.writeFile(wb, `Performance_Botacao_${month}_${year}.xlsx`)
  }

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']

  return (
    <div className="min-h-screen bg-background pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-24">
        {/* Header Profissional */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10">
          <div>
            <h1 className="text-3xl font-black text-white uppercase tracking-tighter italic">
              Relatórios de <span className="text-primary italic">Performance</span>
            </h1>
            <p className="text-white/40 text-xs font-bold uppercase tracking-[0.2em] mt-1">
              Geração de dados para diretoria e análise SaaS
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center bg-white/5 border border-white/5 rounded-2xl p-1">
              <button 
                onClick={() => setMonth(prev => prev === 1 ? 12 : prev - 1)}
                className="p-2 hover:bg-white/5 rounded-xl transition-all text-white/60"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-4 py-2 flex items-center gap-2 min-w-[140px] justify-center">
                <Calendar className="w-4 h-4 text-primary" />
                <span className="text-xs font-black text-white uppercase tracking-widest">
                  {new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1))}
                </span>
              </div>
              <button 
                onClick={() => setMonth(prev => prev === 12 ? 1 : prev + 1)}
                className="p-2 hover:bg-white/5 rounded-xl transition-all text-white/60"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button 
              onClick={exportToPDF}
              className="bg-white/5 hover:bg-white/10 text-white/80 p-3 rounded-2xl border border-white/10 transition-all active:scale-95 group"
              title="Baixar PDF"
            >
              <FileText className="w-5 h-5 group-hover:text-primary transition-colors" />
            </button>
            <button 
              onClick={exportToExcel}
              className="bg-primary hover:bg-primary/90 text-white p-3 rounded-2xl shadow-lg shadow-primary/20 transition-all active:scale-95 flex items-center gap-2"
            >
              <Download className="w-5 h-5" />
              <span className="text-xs font-black uppercase tracking-widest hidden sm:inline">Exportar Excel</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="h-[60vh] flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="text-[10px] font-black text-white/20 uppercase tracking-[0.3em] animate-pulse">Sincronizando Metadados...</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Cards de Resumo Executivo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard 
                icon={<TrendingUp className="text-emerald-500" />} 
                label="Eficiência Mensal" 
                value={`${reportData.stats.completionRate.toFixed(1)}%`}
                trend="+8.2% vs mês anterior"
              />
              <StatCard 
                icon={<Target className="text-primary" />} 
                label="Ações Concluídas" 
                value={reportData.stats.completedActions}
                trend={`${reportData.stats.totalActions} totais`}
              />
              <StatCard 
                icon={<Zap className="text-yellow-500" />} 
                label="Total XP Gerado" 
                value={reportData.collaborators.reduce((acc: any, c: any) => acc + (c.points || 0), 0)}
                trend="Engajamento em alta"
              />
              <StatCard 
                icon={<Users className="text-purple-500" />} 
                label="Setor Líder" 
                value={reportData.sectorStats[0]?.sector || 'N/D'}
                trend="Maior produtividade"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Gráfico de Eficiência por Setor */}
              <div className="bg-white/[0.02] border border-white/5 p-6 rounded-3xl">
                <div className="flex items-center justify-between mb-8">
                  <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                    Produtividade por Setor
                  </h3>
                </div>
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportData.sectorStats}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                      <XAxis dataKey="sector" stroke="#ffffff40" fontSize={10} axisLine={false} tickLine={false} />
                      <YAxis stroke="#ffffff40" fontSize={10} axisLine={false} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#0f1115', border: '1px solid #ffffff10', borderRadius: '12px' }}
                        itemStyle={{ color: '#fff', fontSize: '10px' }}
                      />
                      <Bar dataKey="points" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Status das Ações */}
              <div className="bg-white/[0.02] border border-white/5 p-6 rounded-3xl">
                <div className="flex items-center justify-between mb-8">
                  <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Status de Entregas
                  </h3>
                </div>
                <div className="h-80 w-full flex flex-col md:flex-row items-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: 'Concluídas', value: reportData.stats.completedActions },
                          { name: 'Atrasadas', value: reportData.stats.overdueActions },
                          { name: 'Em Andamento', value: reportData.stats.inProgressActions }
                        ]}
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {COLORS.map((color, index) => (
                          <Cell key={`cell-${index}`} fill={color} />
                        ))}
                      </Pie>
                      <Tooltip 
                         contentStyle={{ backgroundColor: '#0f1115', border: '1px solid #ffffff10', borderRadius: '12px' }}
                      />
                      <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '10px', textTransform: 'uppercase' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Tabela de Ranking (Gamificação) */}
            <div className="bg-[#0f1115] border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
              <div className="p-6 border-b border-white/5 flex items-center justify-between bg-white/[0.01]">
                <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-3">
                  <Award className="w-5 h-5 text-yellow-500" />
                  Ranking Mensal de Performance
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-white/[0.02]">
                      <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Colaborador</th>
                      <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Cargo/Setor</th>
                      <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest text-center">Ações</th>
                      <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest text-center">XP</th>
                      <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest text-right">Pontos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {reportData.collaborators.map((c: any) => (
                      <tr key={c.id} className="hover:bg-white/[0.02] transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                              {c.name.substring(0, 2).toUpperCase()}
                            </div>
                            <span className="text-sm font-bold text-white group-hover:text-primary transition-colors">{c.name}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-[10px] font-black text-white/30 uppercase tracking-widest">{c.role}</span>
                          <p className="text-[9px] text-primary font-bold uppercase">{c.setor}</p>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className="bg-emerald-500/10 text-emerald-500 text-[10px] font-black px-2 py-1 rounded">
                            {c.completedThisMonth}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                           <div className="w-24 h-1 bg-white/5 rounded-full overflow-hidden mx-auto">
                              <div className="h-full bg-primary" style={{ width: `${c.xp ?? 0}%` }} />
                           </div>
                        </td>
                        <td className="px-6 py-4 text-right font-black text-white tabular-nums">
                          {c.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, trend }: any) {
  return (
    <div className="bg-white/[0.02] border border-white/5 p-6 rounded-3xl hover:border-white/10 transition-all group">
      <div className="w-10 h-10 rounded-2xl bg-white/5 flex items-center justify-center mb-4 group-hover:scale-110 transition-all">
        {icon}
      </div>
      <p className="text-[10px] font-black text-white/30 uppercase tracking-[0.2em] mb-1">{label}</p>
      <div className="flex items-baseline gap-2">
        <h4 className="text-2xl font-black text-white italic">{value}</h4>
        <span className="text-[9px] font-bold text-emerald-500/60 uppercase">{trend}</span>
      </div>
    </div>
  )
}
