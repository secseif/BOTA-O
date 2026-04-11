'use client';

import { useState, useEffect, useMemo } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { TeamMember } from '@/lib/data';
import { getAllTeamMembers, upsertTeamMember } from '@/app/actions/users';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Clock, Maximize2, X, UserPlus, Search, ChevronDown, Award } from 'lucide-react';
import { cn } from '@/lib/utils';
import Image from 'next/image';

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

const ROLE_COLORS: Record<string, { border: string, bg: string, text: string, ribbon: string }> = {
  'DIRETOR': { border: 'border-red-500/50', bg: 'bg-red-500/10', text: 'text-red-400', ribbon: 'bg-gradient-to-r from-red-600 to-red-400' },
  'GERENTE': { border: 'border-orange-500/50', bg: 'bg-orange-500/10', text: 'text-orange-400', ribbon: 'bg-gradient-to-r from-orange-600 to-orange-400' },
  'SUPERVISOR': { border: 'border-yellow-500/50', bg: 'bg-yellow-500/10', text: 'text-yellow-400', ribbon: 'bg-gradient-to-r from-yellow-600 to-yellow-400' },
  'COORDENADOR': { border: 'border-green-500/50', bg: 'bg-green-500/10', text: 'text-green-400', ribbon: 'bg-gradient-to-r from-green-600 to-green-400' },
  'LIDER': { border: 'border-blue-500/50', bg: 'bg-blue-500/10', text: 'text-blue-400', ribbon: 'bg-gradient-to-r from-blue-600 to-blue-400' },
  'OPERADOR III': { border: 'border-purple-500/50', bg: 'bg-purple-500/10', text: 'text-purple-400', ribbon: 'bg-gradient-to-r from-purple-600 to-purple-400' },
  'OPERADOR II': { border: 'border-purple-500/30', bg: 'bg-purple-500/5', text: 'text-purple-300', ribbon: 'bg-gradient-to-r from-purple-500 to-purple-300' },
  'OPERADOR I': { border: 'border-purple-500/20', bg: 'bg-purple-500/5', text: 'text-purple-200', ribbon: 'bg-gradient-to-r from-purple-400 to-purple-200' },
  'AUXILIAR': { border: 'border-gray-500/50', bg: 'bg-gray-500/10', text: 'text-gray-400', ribbon: 'bg-gradient-to-r from-gray-600 to-gray-400' },
};

interface OrganogramNodeProps {
  member: TeamMember;
  onRemove?: (id: string) => void;
  isCompact?: boolean;
  isSenior?: boolean;
}

function OrganogramNode({ member, onRemove, isCompact, isSenior }: OrganogramNodeProps) {
  const pos = (member.role || 'AUXILIAR').toUpperCase();
  // Find the closest matching rank
  const rankKey = Object.keys(ROLE_RANK).find(key => pos.includes(key)) || 'AUXILIAR';
  const colors = ROLE_COLORS[rankKey] || ROLE_COLORS['AUXILIAR'];
  
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "relative flex bg-white border rounded-lg transition-all duration-300 group shadow-lg",
        colors.border,
        isCompact ? "p-1 min-w-[120px]" : "p-3 min-w-[240px]",
        isSenior && !isCompact && "translate-y-[-8px] z-10 scale-[1.02] border-blue-500/50 shadow-blue-500/20"
      )}
    >
      {/* Ribbon for Position */}
      <div className={cn(
        "absolute top-0 right-0 px-3 py-0.5 rounded-bl-lg rounded-tr-lg text-[8px] font-black text-white uppercase tracking-widest shadow-sm",
        colors.ribbon
      )}>
        {rankKey}
      </div>

      {/* Seniority Indicator */}
      {isSenior && !isCompact && (
        <div className="absolute -top-2 -left-2 bg-blue-600 text-white p-1 rounded-full shadow-lg z-20">
          <Award className="w-3 h-3" />
        </div>
      )}

      {!isCompact && onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(member.id); }}
          className="absolute -bottom-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg z-10"
        >
          <X className="w-3 h-3" />
        </button>
      )}
      
      <div className={cn(
        "flex-shrink-0 rounded-md overflow-hidden bg-gray-100 border border-gray-200",
        isCompact ? "w-8 h-8" : "w-16 h-16"
      )}>
        {member.image ? (
          <Image 
            src={member.image} 
            alt={member.name} 
            width={64} 
            height={64} 
            className="object-cover w-full h-full"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-blue-50 text-blue-500 font-bold">
            {member.name.charAt(0)}
          </div>
        )}
      </div>

      <div className="ml-3 flex flex-col justify-center overflow-hidden">
        <div className={cn(
          "font-bold text-gray-900 truncate",
          isCompact ? "text-[10px]" : "text-sm"
        )}>
          {member.name}
        </div>
        {!isCompact && (
          <>
            <div className="text-[9px] text-gray-500 font-medium uppercase tracking-tight truncate">
              {member.role}
            </div>
            {member.admissionDate && (
              <div className="text-[8px] text-blue-500 font-bold mt-1">
                Desde: {new Date(member.admissionDate).toLocaleDateString()}
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}

export default function TurnosPage() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedShift, setExpandedShift] = useState<string | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const loadData = async () => {
    setLoading(true);
    const members = await getAllTeamMembers();
    setTeam(members as any);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const getShiftHierarchy = (shift: string) => {
    const members = team.filter(m => m.shift === shift);
    if (members.length === 0) return { levels: [], count: 0 };

    // Group by rank
    const rankGroups: Record<number, TeamMember[]> = {};
    members.forEach(m => {
      const pos = (m.role || 'AUXILIAR').toUpperCase();
      const rankKey = Object.keys(ROLE_RANK).find(key => pos.includes(key)) || 'AUXILIAR';
      const rank = ROLE_RANK[rankKey];
      if (!rankGroups[rank]) rankGroups[rank] = [];
      rankGroups[rank].push(m);
    });

    // Sort each group by admissionDate (seniority)
    Object.keys(rankGroups).forEach(rank => {
      rankGroups[Number(rank)].sort((a, b) => {
        const dateA = a.admissionDate ? new Date(a.admissionDate).getTime() : Infinity;
        const dateB = b.admissionDate ? new Date(b.admissionDate).getTime() : Infinity;
        return dateA - dateB;
      });
    });

    // Get sorted ranks present
    const sortedRanks = Object.keys(rankGroups).map(Number).sort((a, b) => a - b);
    
    return { 
      levels: sortedRanks.map(rank => ({
        rank,
        members: rankGroups[rank]
      })),
      count: members.length 
    };
  };

  const handleRemoveMember = async (id: string) => {
    const member = team.find(m => m.id === id);
    if (!member) return;
    
    // Set shift to null in DB
    await upsertTeamMember({ ...member, shift: null });
    loadData();
  };

  const handleAddMember = async (member: TeamMember) => {
    if (!expandedShift) return;
    await upsertTeamMember({ ...member, shift: expandedShift });
    setIsAddingMember(false);
    setSearchQuery('');
    loadData();
  };

  const availableMembers = useMemo(() => {
    return team.filter(m => !m.shift && m.name.toLowerCase().includes(searchQuery.toLowerCase()));
  }, [team, searchQuery]);

  const shifts = [
    { id: 'ADM', title: 'Administrativo' },
    { id: 'A', title: 'Turno A' },
    { id: 'B', title: 'Turno B' },
    { id: 'C', title: 'Turno C' }
  ];

  if (loading) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-screen">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-8 pb-12">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-black text-white tracking-tighter uppercase italic">
              Gestão de <span className="text-blue-500">Turnos</span>
            </h1>
            <p className="text-white/40 font-medium text-sm">Organograma hierárquico baseado em dados reais</p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {shifts.map((shift) => {
            const { levels, count } = getShiftHierarchy(shift.id);
            return (
              <motion.div
                key={shift.id}
                layoutId={`shift-${shift.id}`}
                onClick={() => setExpandedShift(shift.id)}
                className="bg-[#0f1115] border border-white/5 rounded-[2rem] p-6 h-[400px] flex flex-col cursor-pointer group hover:border-blue-500/30 transition-all overflow-hidden relative shadow-2xl"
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

                <div className="flex-1 flex flex-col items-center justify-start gap-6 scale-[0.6] origin-top overflow-hidden pointer-events-none">
                  {levels.map((level, idx) => (
                    <div key={level.rank} className="flex flex-col items-center w-full">
                      {idx > 0 && <div className="w-px h-6 bg-white/10 mb-2" />}
                      <div className="flex flex-wrap justify-center gap-4">
                        {level.members.map((m, mIdx) => (
                          <OrganogramNode 
                            key={m.id} 
                            member={m} 
                            isCompact 
                            isSenior={mIdx === 0 && level.members.length > 1}
                          />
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
            className="fixed inset-0 z-[100] bg-[#f3f4f6] flex flex-col p-8 overflow-hidden"
          >
            <div className="flex items-center justify-between mb-8 bg-white p-6 rounded-3xl shadow-sm border border-gray-200">
              <div className="flex items-center gap-6">
                <button 
                  onClick={() => setExpandedShift(null)}
                  className="p-3 bg-gray-100 hover:bg-gray-200 rounded-2xl text-gray-600 transition-all"
                >
                  <X className="w-6 h-6" />
                </button>
                <div>
                  <h2 className="text-3xl font-black text-gray-900 uppercase italic tracking-tighter">
                    {shifts.find(s => s.id === expandedShift)?.title}
                  </h2>
                  <p className="text-blue-600 font-bold text-xs uppercase tracking-widest">Organograma em Árvore</p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  onClick={() => setIsAddingMember(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all active:scale-95"
                >
                  <UserPlus className="w-4 h-4" />
                  Incluir Membro
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto custom-scrollbar-light flex flex-col items-center p-12 bg-white rounded-[3rem] shadow-inner border border-gray-100">
              <div className="min-w-max flex flex-col items-center gap-16 relative">
                {getShiftHierarchy(expandedShift).levels.map((level, idx, allLevels) => (
                  <div key={level.rank} className="flex flex-col items-center relative w-full">
                    {/* Vertical Connector Line to Next Level */}
                    {idx < allLevels.length - 1 && (
                      <div className="absolute top-full left-1/2 w-px h-16 bg-gray-300 -translate-x-1/2" />
                    )}
                    
                    {/* Horizontal Connector Line for same level */}
                    {level.members.length > 1 && (
                      <div className="absolute top-1/2 left-0 right-0 h-px bg-gray-200 -z-10" />
                    )}

                    <div className="flex flex-wrap justify-center gap-12">
                      {level.members.map((m, mIdx) => (
                        <div key={m.id} className="relative flex flex-col items-center">
                          {/* Line connecting to parent level */}
                          {idx > 0 && (
                            <div className="absolute -top-16 w-px h-16 bg-gray-300" />
                          )}
                          
                          <OrganogramNode 
                            member={m} 
                            onRemove={handleRemoveMember}
                            isSenior={mIdx === 0 && level.members.length > 1}
                          />
                        </div>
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
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white border border-gray-200 rounded-[2.5rem] p-8 w-full max-w-2xl shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-black text-gray-900 uppercase">Incluir no {expandedShift}</h3>
                <button onClick={() => setIsAddingMember(false)} className="text-gray-400 hover:text-gray-600">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="relative mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input 
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar colaborador sem turno..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl py-4 pl-12 pr-4 text-gray-900 outline-none focus:border-blue-500 transition-all"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar-light">
                {availableMembers.length === 0 ? (
                  <div className="text-center py-12 text-gray-400 font-medium">
                    Nenhum colaborador disponível encontrado.
                  </div>
                ) : (
                  availableMembers.map(member => (
                    <div 
                      key={member.id}
                      onClick={() => handleAddMember(member)}
                      className="flex items-center justify-between p-4 bg-gray-50 hover:bg-blue-50 border border-gray-100 rounded-2xl cursor-pointer transition-all group"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">
                          {member.name.charAt(0)}
                        </div>
                        <div>
                          <div className="font-bold text-gray-900">{member.name}</div>
                          <div className="text-xs text-gray-500 uppercase font-bold">{member.role}</div>
                        </div>
                      </div>
                      <Plus className="w-5 h-5 text-gray-300 group-hover:text-blue-600 transition-colors" />
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 10px; }
        
        .custom-scrollbar-light::-webkit-scrollbar { width: 6px; height: 6px; }
        .custom-scrollbar-light::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar-light::-webkit-scrollbar-thumb { background: rgba(0, 0, 0, 0.05); border-radius: 10px; }
        .custom-scrollbar-light::-webkit-scrollbar-thumb:hover { background: rgba(59, 130, 246, 0.5); }
      `}</style>
    </MainLayout>
  );
}
