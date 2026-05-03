'use client'

import React, { useState, useEffect } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell
} from 'recharts'
import { getOperationalReporting } from '@/app/actions/stats'
import { Users, Shield, Clock, Calendar } from 'lucide-react'
import { cn } from '@/lib/utils'

export function OperationalReports() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'leaders' | 'shifts' | 'members'>('leaders')
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const report = await getOperationalReporting()
      setData(report)
      if (report?.leaders?.length > 0) {
        // Find most recent month in data
        const months = Array.from(new Set(report.leaders.map((l: any) => l.month))) as string[]
        setSelectedMonth(months[months.length - 1] || null)
      }
      setLoading(false)
    }
    load()
  }, [])

  if (loading) {
    return (
      <div className="bg-[#0f1115] rounded-[2.5rem] border border-white/5 p-8 flex items-center justify-center h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          <p className="text-white/40 text-[10px] font-black uppercase tracking-widest">Carregando relatórios operacionais...</p>
        </div>
      </div>
    )
  }

  if (!data) return null

  const months = Array.from(new Set([
    ...data.leaders.map((l: any) => l.month),
    ...data.shifts.map((s: any) => s.month),
    ...data.members.map((m: any) => m.month)
  ])) as string[]

  const filteredLeaders = data.leaders.filter((l: any) => l.month === selectedMonth)
  const filteredShifts = data.shifts.filter((s: any) => s.month === selectedMonth)
  const filteredMembers = data.members
    .filter((m: any) => m.month === selectedMonth)
    .sort((a: any, b: any) => b.count - a.count)
    .slice(0, 10) // Show top 10 for better UI

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex bg-white/5 p-1 rounded-2xl border border-white/10 self-start">
          {[
            { id: 'leaders', label: 'Líderes', icon: Shield },
            { id: 'shifts', label: 'Turnos', icon: Clock },
            { id: 'members', label: 'Membros', icon: Users },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                activeTab === tab.id 
                  ? "bg-blue-500 text-white shadow-lg shadow-blue-500/20" 
                  : "text-white/40 hover:text-white hover:bg-white/5"
              )}
            >
              <tab.icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0 scrollbar-hide">
          {months.map((month) => (
            <button
              key={month}
              onClick={() => setSelectedMonth(month)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all shrink-0",
                selectedMonth === month
                  ? "bg-white text-[#0f1115] border-white"
                  : "bg-transparent text-white/40 border-white/10 hover:border-white/30"
              )}
            >
              {month}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-[#0f1115] rounded-[2.5rem] border border-white/5 p-8 shadow-2xl relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none transition-transform group-hover:scale-110">
          {activeTab === 'leaders' && <Shield className="w-40 h-40 text-blue-500" />}
          {activeTab === 'shifts' && <Clock className="w-40 h-40 text-blue-500" />}
          {activeTab === 'members' && <Users className="w-40 h-40 text-blue-500" />}
        </div>

        <div className="mb-8">
          <h3 className="text-xl font-black text-white uppercase italic tracking-tighter">
            Relatório de {activeTab === 'leaders' ? 'Líderes' : activeTab === 'shifts' ? 'Turnos' : 'Participação'} - <span className="text-blue-500">{selectedMonth}</span>
          </h3>
          <p className="text-white/40 text-[10px] font-black uppercase tracking-widest mt-1">
            {activeTab === 'leaders' && "Distribuição de planos de ação abertos e concluídos por liderança."}
            {activeTab === 'shifts' && "Acompanhamento da eficiência operacional entre turnos de trabalho."}
            {activeTab === 'members' && "Quantidade total de atividades em que cada membro participou."}
          </p>
        </div>

        <div className="h-[400px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {activeTab === 'members' ? (
              <BarChart data={filteredMembers} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" horizontal={true} vertical={false} />
                <XAxis type="number" stroke="#4b5563" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" stroke="#4b5563" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} width={120} />
                <Tooltip 
                  cursor={{ fill: 'rgba(255,255,255,0.02)' }}
                  contentStyle={{ backgroundColor: '#111827', border: '1px solid #1f2937', borderRadius: '12px' }}
                  itemStyle={{ color: '#3b82f6', fontWeight: 'bold' }}
                />
                <Bar dataKey="count" name="Participações" radius={[0, 6, 6, 0]} barSize={24}>
                  {filteredMembers.map((entry: any, index: number) => (
                    <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#3b82f6' : '#1d4ed8'} />
                  ))}
                </Bar>
              </BarChart>
            ) : (
              <BarChart data={activeTab === 'leaders' ? filteredLeaders : filteredShifts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
                <XAxis 
                  dataKey={activeTab === 'leaders' ? "name" : "shift"} 
                  stroke="#4b5563" 
                  fontSize={10} 
                  fontWeight="bold" 
                  tickLine={false} 
                  axisLine={false} 
                />
                <YAxis stroke="#4b5563" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                <Tooltip 
                  cursor={{ fill: 'rgba(255,255,255,0.02)' }}
                  contentStyle={{ backgroundColor: '#111827', border: '1px solid #1f2937', borderRadius: '12px' }}
                  itemStyle={{ fontWeight: 'bold' }}
                />
                <Legend 
                  wrapperStyle={{ paddingTop: '20px' }} 
                  formatter={(value) => <span className="text-[10px] font-black uppercase text-white/60 tracking-widest">{value === 'opened' ? 'Abertos' : 'Concluídos'}</span>}
                />
                <Bar dataKey="opened" name="Abertos" fill="#3b82f6" radius={[6, 6, 0, 0]} barSize={24} />
                <Bar dataKey="closed" name="Concluídos" fill="#10b981" radius={[6, 6, 0, 0]} barSize={24} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
