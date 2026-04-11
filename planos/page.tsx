'use client';

import { MainLayout } from '@/components/MainLayout';
import { initialTeam, TeamMember } from '@/lib/data';
import { motion } from 'motion/react';
import { Users, Clock } from 'lucide-react';

// Definição da hierarquia (Quanto menor o número, mais alto o cargo)
const ROLE_RANK: Record<string, number> = {
  'DIRETOR': 1,
  'GERENTE': 2,
  'SUPERVISOR': 3,
  'COORDENADOR': 4,
  'LIDER': 5,
  'OPERADOR III': 6,
  'OPERADOR II': 7,
  'OPERADOR I': 8,
  'AUXILIAR': 9
};

// Cores baseadas na paleta do sistema
const ROLE_COLORS: Record<string, string> = {
  'DIRETOR': 'bg-red-500/20 text-red-400 border-red-500/30',
  'GERENTE': 'bg-orange-500/20 text-orange-400 border-orange-500/30',
  'SUPERVISOR': 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  'COORDENADOR': 'bg-green-500/20 text-green-400 border-green-500/30',
  'LIDER': 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  'OPERADOR III': 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  'OPERADOR II': 'bg-purple-500/10 text-purple-300 border-purple-500/20',
  'OPERADOR I': 'bg-purple-500/5 text-purple-200 border-purple-500/10',
  'AUXILIAR': 'bg-gray-500/20 text-gray-400 border-gray-500/30',
};

function OrganogramQuadrant({ title, members }: { title: string, members: TeamMember[] }) {
  // Agrupa por posição e ordena pela hierarquia
  const levels: Record<string, TeamMember[]> = {};
  members.forEach(m => {
    const pos = (m.position || 'AUXILIAR').toUpperCase();
    if (!levels[pos]) levels[pos] = [];
    levels[pos].push(m);
  });

  const sortedPositions = Object.keys(levels).sort((a, b) => 
    (ROLE_RANK[a] || 99) - (ROLE_RANK[b] || 99)
  );

  return (
    <div className="bg-[#0f1115] border border-white/5 rounded-[2rem] p-6 flex flex-col h-full overflow-hidden shadow-2xl">
      <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
        <h3 className="text-lg font-black text-white flex items-center gap-3 uppercase tracking-tighter">
          <Clock className="w-5 h-5 text-blue-500" />
          {title}
        </h3>
        <span className="text-[10px] font-bold text-white/20 bg-white/5 px-3 py-1 rounded-full uppercase">
          {members.length} Integrantes
        </span>
      </div>

      <div className="flex-1 overflow-y-auto pr-2 space-y-8 custom-scrollbar pb-4">
        {sortedPositions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-white/10 py-12">
            <Users className="w-12 h-12 mb-4 opacity-10" />
            <p className="text-xs font-bold uppercase tracking-widest">Nenhum colaborador escalado</p>
          </div>
        ) : (
          sortedPositions.map((pos, idx) => (
            <div key={pos} className="relative flex flex-col items-center">
              {/* Linha Conectora Vertical */}
              {idx > 0 && (
                <div className="absolute -top-8 w-px h-8 bg-gradient-to-b from-white/5 to-white/20" />
              )}
              
              <div className={`px-4 py-1 rounded-full text-[9px] font-black uppercase tracking-widest mb-4 border ${ROLE_COLORS[pos] || 'bg-white/5 text-white/40 border-white/10'}`}>
                {pos}
              </div>
              
              <div className="flex flex-wrap justify-center gap-3 w-full">
                {levels[pos].map((member) => (
                  <motion.div
                    key={member.id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-white/5 border border-white/5 rounded-2xl p-3 min-w-[140px] flex flex-col items-center text-center group hover:bg-white/10 hover:border-blue-500/30 transition-all duration-300 shadow-lg"
                  >
                    <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black text-sm mb-2 shadow-lg shadow-blue-600/20 group-hover:scale-110 transition-transform">
                      {member.name.charAt(0)}
                    </div>
                    <span className="text-xs font-bold text-white truncate w-full">{member.name}</span>
                    <span className="text-[9px] text-white/30 font-bold uppercase mt-1">{member.role}</span>
                  </motion.div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function TurnosPage() {
  const adm = initialTeam.filter(m => m.shift === 'ADM');
  const turnoA = initialTeam.filter(m => m.shift === 'A');
  const turnoB = initialTeam.filter(m => m.shift === 'B');
  const turnoC = initialTeam.filter(m => m.shift === 'C');

  return (
    <MainLayout>
      <div className="space-y-8">
        <header>
          <h1 className="text-4xl font-black text-white tracking-tighter uppercase italic">
            Organograma de <span className="text-blue-500">Turnos</span>
          </h1>
          <p className="text-white/40 font-medium text-sm">Hierarquia operacional por escala de trabalho</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[calc(100vh-220px)] min-h-[700px]">
          <OrganogramQuadrant title="Administrativo" members={adm} />
          <OrganogramQuadrant title="Turno A" members={turnoA} />
          <OrganogramQuadrant title="Turno B" members={turnoB} />
          <OrganogramQuadrant title="Turno C" members={turnoC} />
        </div>
      </div>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.05); border-radius: 10px; }
      `}</style>
    </MainLayout>
  );
}
