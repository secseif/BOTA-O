'use client';

import { useState, useEffect } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { initialTeam, TeamMember, TEAM_POSITIONS } from '@/lib/data';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Clock, Maximize2, X, Plus, Trash2, UserPlus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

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
  'DIRETOR': 'border-red-500/50 bg-red-500/10 text-red-400',
  'GERENTE': 'border-orange-500/50 bg-orange-500/10 text-orange-400',
  'SUPERVISOR': 'border-yellow-500/50 bg-yellow-500/10 text-yellow-400',
  'COORDENADOR': 'border-green-500/50 bg-green-500/10 text-green-400',
  'LIDER': 'border-blue-500/50 bg-blue-500/10 text-blue-400',
  'OPERADOR III': 'border-purple-500/50 bg-purple-500/10 text-purple-400',
  'OPERADOR II': 'border-purple-500/30 bg-purple-500/5 text-purple-300',
  'OPERADOR I': 'border-purple-500/20 bg-purple-500/5 text-purple-200',
  'AUXILIAR': 'border-gray-500/50 bg-gray-500/10 text-gray-400',
};

interface OrganogramNodeProps {
  member: TeamMember;
  onRemove?: (id: string) => void;
  isCompact?: boolean;
}

function OrganogramNode({ member, onRemove, isCompact }: OrganogramNodeProps) {
  const pos = (member.position || 'AUXILIAR').toUpperCase();
  
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "relative flex flex-col items-center justify-center border rounded-xl transition-all duration-300 group",
        ROLE_COLORS[pos] || 'border-white/10 bg-white/5 text-white/70',
        isCompact ? "p-2 min-w-[100px]" : "p-4 min-w-[180px] shadow-xl"
      )}
    >
      {!isCompact && onRemove && (
        <button
          onClick={() => onRemove(member.id)}
          className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg z-10"
        >
          <X className="w-3 h-3" />
        </button>
      )}
      
      <div className={cn(
        "font-black uppercase tracking-tighter mb-1",
        isCompact ? "text-[7px]" : "text-[10px]"
      )}>
        {pos}
      </div>
      <div className={cn(
        "font-bold truncate w-full text-center text-white",
        isCompact ? "text-[9px]" : "text-sm"
      )}>
        {member.name}
      </div>
      {!isCompact && (
        <div className="text-[8px] opacity-50 font-medium mt-1 uppercase tracking-widest">
          {member.role}
        </div>
      )}
    </motion.div>
  );
}

export default function TurnosPage() {
  const [team, setTeam] = useState<TeamMember[]>(initialTeam);
  const [expandedShift, setExpandedShift] = useState<string | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPosition, setNewMemberPosition] = useState('OPERADOR I');

  const getShiftMembers = (shift: string) => {
    const members = team.filter(m => m.shift === shift);
    const levels: Record<string, TeamMember[]> = {};
    members.forEach(m => {
      const pos = (m.position || 'AUXILIAR').toUpperCase();
      if (!levels[pos]) levels[pos] = [];
      levels[pos].push(m);
    });
    const sortedPositions = Object.keys(levels).sort((a, b) => (ROLE_RANK[a] || 99) - (ROLE_RANK[b] || 99));
    return { levels, sortedPositions, count: members.length };
  };

  const handleRemoveMember = (id: string) => {
    setTeam(prev => prev.filter(m => m.id !== id));
  };

  const handleAddMember = () => {
    if (!newMemberName || !expandedShift) return;
    const newMember: TeamMember = {
      id: Math.random().toString(36).substr(2, 9),
      name: newMemberName,
      position: newMemberPosition,
      shift: expandedShift,
      role: 'Operação'
    };
    setTeam(prev => [...prev, newMember]);
    setNewMemberName('');
    setIsAddingMember(false);
  };

  const shifts = [
    { id: 'ADM', title: 'Administrativo' },
    { id: 'A', title: 'Turno A' },
    { id: 'B', title: 'Turno B' },
    { id: 'C', title: 'Turno C' }
  ];

  return (
    <MainLayout>
      <div className="space-y-8 pb-12">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-black text-white tracking-tighter uppercase italic">
              Gestão de <span className="text-blue-500">Turnos</span>
            </h1>
            <p className="text-white/40 font-medium text-sm">Organograma hierárquico e escala operacional</p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {shifts.map((shift) => {
            const { levels, sortedPositions, count } = getShiftMembers(shift.id);
            return (
              <motion.div
                key={shift.id}
                layoutId={`shift-${shift.id}`}
                onClick={() => setExpandedShift(shift.id)}
                className="bg-[#0f1115] border border-white/5 rounded-[2rem] p-6 h-[380px] flex flex-col cursor-pointer group hover:border-blue-500/30 transition-all overflow-hidden relative shadow-2xl"
              >
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-black text-white uppercase flex items-center gap-2">
                    <div className="w-1.5 h-6 bg-blue-600 rounded-full" />
                    {shift.title}
                  </h3>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-bold text-white/20 bg-white/5 px-2 py-1 rounded-md uppercase">
                      {count} Membros
                    </span>
                    <Maximize2 className="w-4 h-4 text-white/20 group-hover:text-blue-500 transition-colors" />
                  </div>
                </div>

                <div className="flex-1 flex flex-col items-center justify-start gap-4 scale-[0.65] origin-top overflow-hidden pointer-events-none">
                  {sortedPositions.map((pos, idx) => (
                    <div key={pos} className="flex flex-col items-center w-full">
                      {idx > 0 && <div className="w-px h-4 bg-white/10 mb-2" />}
                      <div className="flex flex-wrap justify-center gap-2">
                        {levels[pos].map(m => (
                          <OrganogramNode key={m.id} member={m} isCompact />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Fullscreen Modal */}
      <AnimatePresence>
        {expandedShift && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl flex flex-col p-8"
          >
            <div className="flex items-center justify-between mb-12">
              <div className="flex items-center gap-6">
                <button 
                  onClick={() => setExpandedShift(null)}
                  className="p-3 bg-white/5 hover:bg-white/10 rounded-2xl text-white transition-all"
                >
                  <X className="w-6 h-6" />
                </button>
                <div>
                  <h2 className="text-3xl font-black text-white uppercase italic tracking-tighter">
                    {shifts.find(s => s.id === expandedShift)?.title}
                  </h2>
                  <p className="text-blue-500 font-bold text-xs uppercase tracking-widest">Organograma Detalhado</p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  onClick={() => setIsAddingMember(true)}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all active:scale-95"
                >
                  <UserPlus className="w-4 h-4" />
                  Incluir Membro
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto custom-scrollbar flex flex-col items-center p-12">
              <div className="min-w-max flex flex-col items-center gap-12">
                {getShiftMembers(expandedShift).sortedPositions.map((pos, idx) => (
                  <div key={pos} className="flex flex-col items-center relative w-full">
                    {/* Vertical Connector Line */}
                    {idx > 0 && (
                      <div className="absolute -top-12 w-px h-12 bg-gradient-to-b from-white/5 to-blue-500/50" />
                    )}
                    
                    <div className="flex flex-wrap justify-center gap-6">
                      {getShiftMembers(expandedShift).levels[pos].map(m => (
                        <OrganogramNode 
                          key={m.id} 
                          member={m} 
                          onRemove={handleRemoveMember}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Member Modal */}
      <AnimatePresence>
        {isAddingMember && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-[#1a1c20] border border-white/10 rounded-[2.5rem] p-8 w-full max-w-md shadow-2xl"
            >
              <h3 className="text-xl font-black text-white uppercase mb-6">Novo Integrante</h3>
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-black text-white/30 uppercase mb-2 block">Nome Completo</label>
                  <input 
                    type="text" 
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    className="w-full bg-black/40 border border-white/5 rounded-xl p-4 text-white outline-none focus:border-blue-500 transition-all"
                    placeholder="Ex: João Silva"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-white/30 uppercase mb-2 block">Cargo / Posição</label>
                  <select 
                    value={newMemberPosition}
                    onChange={(e) => setNewMemberPosition(e.target.value)}
                    className="w-full bg-black/40 border border-white/5 rounded-xl p-4 text-white outline-none focus:border-blue-500 transition-all appearance-none"
                  >
                    {Object.keys(ROLE_RANK).map(pos => (
                      <option key={pos} value={pos}>{pos}</option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-3 pt-4">
                  <button 
                    onClick={() => setIsAddingMember(false)}
                    className="flex-1 py-4 rounded-xl font-bold text-white/40 hover:bg-white/5 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={handleAddMember}
                    className="flex-1 py-4 bg-blue-600 rounded-xl font-bold text-white hover:bg-blue-500 transition-all shadow-lg shadow-blue-600/20"
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(59, 130, 246, 0.5); }
      `}</style>
    </MainLayout>
  );
}
