'use client';

import { MainLayout } from '@/components/MainLayout';
import { initialTeam, TeamMember } from '@/lib/data';
import { motion } from 'motion/react';
import { Users, ChevronDown } from 'lucide-react';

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
  // Sort members by role rank
  const sortedMembers = [...members].sort((a, b) => {
    const rankA = ROLE_RANK[a.position as string] || 99;
    const rankB = ROLE_RANK[b.position as string] || 99;
    return rankA - rankB;
  });

  // Group by position to show hierarchy levels
  const levels: Record<string, TeamMember[]> = {};
  sortedMembers.forEach(m => {
    const pos = m.position as string;
    if (!levels[pos]) levels[pos] = [];
    levels[pos].push(m);
  });

  const uniquePositions = Object.keys(levels).sort((a, b) => (ROLE_RANK[a] || 99) - (ROLE_RANK[b] || 99));

  return (
    <div className="bg-[#0f1115] border border-white/5 rounded-3xl p-6 flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between mb-8">
        <h3 className="text-xl font-bold text-white flex items-center gap-3">
          <div className="w-2 h-8 bg-blue-600 rounded-full" />
          {title}
        </h3>
        <span className="text-xs font-bold text-white/20 uppercase tracking-widest bg-white/5 px-3 py-1 rounded-full">
          {members.length} Colaboradores
        </span>
      </div>

      <div className="flex-1 overflow-y-auto pr-2 space-y-6 custom-scrollbar">
        {uniquePositions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-white/20 py-12">
            <Users className="w-12 h-12 mb-4 opacity-20" />
            <p className="text-sm font-medium">Nenhum colaborador escalado</p>
          </div>
        ) : (
          uniquePositions.map((pos, idx) => (
            <div key={pos} className="relative">
              {/* Hierarchy Line */}
              {idx < uniquePositions.length - 1 && (
                <div className="absolute left-1/2 bottom-[-24px] w-px h-6 bg-white/10 -translate-x-1/2" />
              )}
              
              <div className="flex flex-col items-center">
                <div className={`px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter mb-3 ${ROLE_COLORS[pos] || 'bg-white/5 text-white/40 border-white/10'} border`}>
                  {pos}
                </div>
                
                <div className="flex flex-wrap justify-center gap-3 w-full">
                  {levels[pos].map((member) => (
                    <motion.div
                      key={member.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-white/5 border border-white/5 rounded-2xl p-4 min-w-[160px] flex flex-col items-center text-center group hover:bg-white/10 hover:border-blue-500/30 transition-all duration-300"
                    >
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-600 to-blue-400 flex items-center justify-center text-white font-bold text-sm mb-3 shadow-lg shadow-blue-600/20">
                        {member.name.charAt(0)}
                      </div>
                      <span className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors">{member.name}</span>
                      <span className="text-[10px] text-white/40 font-medium mt-1">{member.role}</span>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function TurnosPage() {
  const admMembers = initialTeam.filter(m => m.shift === 'ADM');
  const turnoAMembers = initialTeam.filter(m => m.shift === 'A');
  const turnoBMembers = initialTeam.filter(m => m.shift === 'B');
  const turnoCMembers = initialTeam.filter(m => m.shift === 'C');

  return (
    <MainLayout>
      <div className="max-w-[1600px] mx-auto space-y-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-4xl font-black text-white tracking-tighter uppercase">
            Gestão de <span className="text-blue-500">Turnos</span>
          </h1>
          <p className="text-white/40 font-medium">Visualização hierárquica por escala de trabalho</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-[calc(100vh-250px)] min-h-[800px]">
          {/* Quadrante Superior Esquerdo: ADM */}
          <OrganogramQuadrant title="Administrativo" members={admMembers} />
          
          {/* Quadrante Superior Direito: Turno A */}
          <OrganogramQuadrant title="Turno A" members={turnoAMembers} />
          
          {/* Quadrante Inferior Esquerdo: Turno B */}
          <OrganogramQuadrant title="Turno B" members={turnoBMembers} />
          
          {/* Quadrante Inferior Direito: Turno C */}
          <OrganogramQuadrant title="Turno C" members={turnoCMembers} />
        </div>
      </div>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.1);
        }
      `}</style>
    </MainLayout>
  );
}
