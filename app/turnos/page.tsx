'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { TeamMember } from '@/lib/data';
import { getAllTeamMembers, upsertTeamMember } from '@/app/actions/users';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Clock, Maximize2, X, UserPlus, Search, ShieldCheck, Factory, FlaskConical, Truck } from 'lucide-react';
import { cn } from '@/lib/utils';
import Image from 'next/image';

const ROLE_RANK: Record<string, number> = {
  'ADMIN': 1,
  'DIRETOR': 2,
  'GERENTE': 3,
  'SUPERVISOR': 4,
  'COORDENADOR': 5,
  'ANALISTA': 6,
  'LIDER': 7,
  'OPERADOR_III': 8,
  'OPERADOR_II': 9,
  'OPERADOR_I': 10,
  'TECNICO_QUIMICO': 11,
  'LABORATORISTA_III': 12,
  'LABORATORISTA_II': 13,
  'LABORATORISTA_I': 14,
  'AUXILIAR_OPERACAO': 15,
  'AUXILIAR_LABORATORIO': 16
};

// SIMPLIFICADO - Mapeamento direto
const getRankKey = (role: string | undefined) => {
  if (!role) return 'AUXILIAR_OPERACAO';
  
  const rankMap: Record<string, string> = {
    'ADMIN': 'ADMIN',
    'DIRETOR': 'DIRETOR',
    'GERENTE': 'GERENTE',
    'SUPERVISOR': 'SUPERVISOR',
    'COORDENADOR': 'COORDENADOR',
    'COORDENACAO': 'COORDENADOR',
    'ANALISTA': 'ANALISTA',
    'LIDER': 'LIDER',
    'OPERADOR_III': 'OPERADOR_III',
    'OPERADOR_II': 'OPERADOR_II',
    'OPERADOR_I': 'OPERADOR_I',
    'TECNICO_QUIMICO': 'TECNICO_QUIMICO',
    'LABORATORISTA_III': 'LABORATORISTA_III',
    'LABORATORISTA_II': 'LABORATORISTA_II',
    'LABORATORISTA_I': 'LABORATORISTA_I',
    'AUXILIAR_OPERACAO': 'AUXILIAR_OPERACAO',
    'AUXILIAR_LABORATORIO': 'AUXILIAR_LABORATORIO'
  };
  
  return rankMap[role] || role;
};

interface OrganogramNodeProps {
  member: TeamMember;
  onRemove?: (id: string) => void;
  isCompact?: boolean;
}

function OrganogramNode({ member, onRemove, isCompact }: OrganogramNodeProps) {
  if (!member) return null;
  
  const rankKey = getRankKey(member.role);
  
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "relative flex border rounded-2xl transition-all duration-300 group shadow-2xl",
        "bg-[#1a1c20] border-white/5 z-10",
        isCompact ? "p-1.5 min-w-[130px]" : "p-4 min-w-[260px]"
      )}
    >
      <div className={cn(
        "absolute -top-2.5 left-4 px-3 py-1 rounded-full text-[8px] font-black text-white uppercase tracking-widest shadow-lg border border-white/10 flex items-center gap-2",
        "bg-zinc-800"
      )}>
        {rankKey}
      </div>

      {!isCompact && onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(member.id); }}
          className="absolute -bottom-2 -right-2 w-7 h-7 bg-red-500/20 hover:bg-red-500 text-red-500 hover:text-white border border-red-500/30 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-lg z-10"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      
      <div className={cn(
        "flex-shrink-0 rounded-xl overflow-hidden bg-zinc-900 border border-white/5",
        isCompact ? "w-10 h-10" : "w-16 h-16"
      )}>
        {member.image && member.image.length > 0 ? (
          <Image 
            src={member.image} 
            alt={member.name || ''} 
            width={64} 
            height={64} 
            className="object-cover w-full h-full"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-blue-600/20 text-blue-500 font-black text-lg">
            {member.name?.charAt(0) || '?'}
          </div>
        )}
      </div>

      <div className="ml-4 flex flex-col justify-center overflow-hidden">
        <div className={cn(
          "font-bold text-white truncate",
          isCompact ? "text-[11px]" : "text-sm"
        )}>
          {member.name || 'Sem Nome'}
        </div>
        {!isCompact && (
          <>
            <div className="text-[10px] text-white/40 font-bold uppercase tracking-tight truncate mt-0.5">
              {member.role || 'Sem Cargo'}
            </div>
            {member.admissionDate && (
              <div className="flex items-center gap-1.5 mt-2">
                <ShieldCheck className="w-3 h-3 text-blue-500" />
                <span className="text-[9px] text-blue-500/80 font-black uppercase tracking-tighter">
                  Admissão: {(() => {
                    const time = parseAdmissionDate(member.admissionDate);
                    return time === null ? 'N/D' : new Date(time).toLocaleDateString('pt-BR');
                  })()}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}

// Função robusta para comparar datas
const parseAdmissionDate = (dateStr: any) => {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return !isNaN(dateStr.getTime()) ? dateStr.getTime() : null;
  
  const str = String(dateStr);
  if (str.includes('/')) {
    const parts = str.split('/');
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) return d.getTime();
    }
  }
  
  const iso = new Date(str);
  return !isNaN(iso.getTime()) ? iso.getTime() : null;
};

export default function TurnosPage() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedShift, setExpandedShift] = useState<string | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeArea, setActiveArea] = useState<'biodiesel' | 'industria'>('biodiesel');

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const members = await getAllTeamMembers();
      if (mounted) {
        setTeam(members as any);
        setLoading(false);
      }
    };
    init();
    return () => { mounted = false; };
  }, []);

  // Filtrar membros por área
  const filteredTeam = useMemo(() => {
    if (activeArea === 'biodiesel') {
      return team.filter(m => m.area === 'BIODIESEL' || m.area === 'BIO' || m.area === null);
    } else {
      return team.filter(m => m.area === 'INDUSTRIA');
    }
  }, [team, activeArea]);

  // Função getShiftHierarchy - filtra por setor específico
  const getShiftHierarchy = useCallback((shift: string | null, sectorFilter: string) => {
    if (!shift) return { levels: [], count: 0 };
    
    const baseShift = shift.startsWith('LAB_') ? shift.replace('LAB_', '') : shift;
    
    const members = filteredTeam.filter(m => {
      if (!m) return false;
      
      const mShift = m.shift || '';
      const mSetor = (m.setor || '').toLowerCase();
      const sFilter = sectorFilter.toLowerCase();
      
      const shiftMatches = mShift === shift || mShift === baseShift;
      const sectorMatches = mSetor.includes(sFilter);
      
      return shiftMatches && sectorMatches;
    });
    
    if (members.length === 0) return { levels: [], count: 0 };
    
    const rankGroups: Record<number, TeamMember[]> = {};
    members.forEach(m => {
      if (!m) return;
      const rankKey = getRankKey(m.role);
      const rank = ROLE_RANK[rankKey] || 99;
      if (!rankGroups[rank]) rankGroups[rank] = [];
      rankGroups[rank].push(m);
    });
    
    Object.keys(rankGroups).forEach(rankStr => {
      const r = Number(rankStr);
      if (!isNaN(r)) {
        rankGroups[r].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      }
    });
    
    const sortedRanks = Object.keys(rankGroups)
      .map(Number)
      .filter(n => !isNaN(n))
      .sort((a, b) => a - b);
    
    return { 
      levels: sortedRanks.map(rank => ({
        rank,
        members: rankGroups[rank] || []
      })),
      count: members.length 
    };
  }, [filteredTeam]);

  const handleRemoveMember = async (id: string) => {
    const member = team.find(m => m.id === id);
    if (!member) return;
    setLoading(true);
    await upsertTeamMember({ ...member, shift: null });
    const members = await getAllTeamMembers();
    setTeam(members as any);
    setLoading(false);
  };

  const handleAddMember = async (member: TeamMember) => {
    if (!expandedShift) return;
    setLoading(true);
    await upsertTeamMember({ ...member, shift: expandedShift });
    setIsAddingMember(false);
    setSearchQuery('');
    const members = await getAllTeamMembers();
    setTeam(members as any);
    setLoading(false);
  };

  const availableMembers = useMemo(() => {
    if (!expandedShift) return [];
    
    const isLab = expandedShift.startsWith('LAB_');
    const isCarregamento = expandedShift === 'ADM';
    let targetSector = '';
    
    if (isLab) targetSector = 'laboratório';
    else if (isCarregamento) targetSector = 'carregamento';
    else targetSector = 'produção';
    
    return filteredTeam.filter(m => 
      m.shift !== expandedShift && 
      (m.setor?.toLowerCase() || '').includes(targetSector) &&
      ((m.name || '').toLowerCase().includes(searchQuery.toLowerCase()) || 
       (m.role || '').toLowerCase().includes(searchQuery.toLowerCase()))
    );
  }, [filteredTeam, searchQuery, expandedShift]);

  // Configuração dos turnos baseada na área ativa
  const getShiftsConfig = () => {
    if (activeArea === 'biodiesel') {
      return {
        productionShifts: [
          { id: 'A', title: 'Turno A', sector: 'produção' },
          { id: 'B', title: 'Turno B', sector: 'produção' },
          { id: 'C', title: 'Turno C', sector: 'produção' }
        ],
        labShifts: [
          { id: 'LAB_A', title: 'Turno A', sector: 'laboratório' },
          { id: 'LAB_B', title: 'Turno B', sector: 'laboratório' },
          { id: 'LAB_C', title: 'Turno C', sector: 'laboratório' }
        ],
        admShifts: [
          { id: 'ADM', title: 'Carregamento', sector: 'carregamento', icon: Truck }
        ]
      };
    } else {
      // Indústria
      return {
        productionShifts: [
          { id: 'A', title: 'Turno A', sector: 'destilaria' },
          { id: 'B', title: 'Turno B', sector: 'destilaria' },
          { id: 'C', title: 'Turno C', sector: 'destilaria' }
        ],
        labShifts: [
          { id: 'LAB_A', title: 'Turno A', sector: 'laboratorio_industria' },
          { id: 'LAB_B', title: 'Turno B', sector: 'laboratorio_industria' },
          { id: 'LAB_C', title: 'Turno C', sector: 'laboratorio_industria' }
        ],
        admShifts: [
          { id: 'ADM', title: 'Administrativo', sector: 'administrativo', icon: ShieldCheck }
        ]
      };
    }
  };

  const { productionShifts, labShifts, admShifts } = getShiftsConfig();

  const getShiftTitle = (id: string) => {
    const all = [...productionShifts, ...labShifts, ...admShifts];
    return all.find(s => s.id === id)?.title || id;
  };

  if (loading) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-[80vh]">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-8 pb-12">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-4xl font-black text-white tracking-tighter uppercase italic">
              Escala de Turnos
            </h1>
            <p className="text-white/40 font-bold text-xs uppercase tracking-[0.2em] mt-1">BIODIESEL | INDÚSTRIA</p>
          </div>
          
          {/* Seletor de Área */}
          <div className="bg-[#1a1c20] p-1.5 rounded-2xl border border-white/5 flex gap-1">
            <button
              onClick={() => setActiveArea('biodiesel')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                activeArea === 'biodiesel' 
                  ? "bg-blue-600 text-white" 
                  : "text-white/40 hover:text-white/80"
              )}
            >
              <Factory className="w-3 h-3" />
              BIODIESEL
            </button>
            <button
              onClick={() => setActiveArea('industria')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                activeArea === 'industria' 
                  ? "bg-blue-600 text-white" 
                  : "text-white/40 hover:text-white/80"
              )}
            >
              <ShieldCheck className="w-3 h-3" />
              INDÚSTRIA
            </button>
          </div>
        </header>

        <div className="flex flex-col xl:flex-row gap-8">
          {/* Main Production Section */}
          <div className="flex-1 space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {productionShifts.map((shift) => {
                const { levels, count } = getShiftHierarchy(shift.id, shift.sector);
                return (
                  <motion.div
                    key={shift.id}
                    onClick={() => setExpandedShift(shift.id)}
                    className="bg-[#0f1115] border border-white/5 rounded-[2.5rem] p-8 h-[420px] flex flex-col cursor-pointer group hover:border-blue-600/40 transition-all relative shadow-2xl"
                  >
                    <div className="flex items-center justify-between mb-8">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-blue-600/10 rounded-xl flex items-center justify-center">
                          <Clock className="w-5 h-5 text-blue-500" />
                        </div>
                        <h3 className="text-xl font-black text-white uppercase tracking-tight">{shift.title}</h3>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-black text-blue-500 bg-blue-600/10 px-3 py-1.5 rounded-full uppercase tracking-widest">
                          {count} Integrantes
                        </span>
                        <Maximize2 className="w-5 h-5 text-white/20 group-hover:text-blue-500 transition-colors" />
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col items-center justify-start gap-8 scale-[0.6] origin-top pt-16 pointer-events-none">
                      {levels.map((level) => (
                        <div key={level.rank} className="flex flex-col items-center w-full">
                          <div className="flex flex-wrap justify-center gap-4">
                            {level.members.map((m) => (
                              <OrganogramNode 
                                key={m.id} 
                                member={m} 
                                isCompact 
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

          {/* Right Sidebar - Laboratório e Carregamento */}
          <div className="w-full xl:w-96 space-y-6">
            {/* Laboratório */}
            <div className="bg-[#1a1c20] border border-white/5 rounded-[2.5rem] p-6 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 bg-purple-600/10 rounded-lg flex items-center justify-center">
                  <FlaskConical className="w-4 h-4 text-purple-500" />
                </div>
                <h2 className="text-lg font-black text-white uppercase tracking-tight italic">
                  Laboratório
                </h2>
              </div>
              
              <div className="space-y-4">
                {labShifts.map((shift) => {
                  const { levels, count } = getShiftHierarchy(shift.id, shift.sector);
                  return (
                    <motion.div
                      key={shift.id}
                      onClick={() => setExpandedShift(shift.id)}
                      className="bg-black/40 border border-white/5 rounded-2xl p-4 cursor-pointer hover:border-purple-600/40 transition-all group"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <span className="text-xs font-black text-white uppercase tracking-widest">{shift.title}</span>
                        <span className="text-[9px] font-black text-purple-500 bg-purple-600/10 px-2 py-1 rounded-full uppercase">
                          {count} Membros
                        </span>
                      </div>
                      
                      <div className="flex -space-x-2 overflow-hidden">
                        {levels.flatMap(l => l.members).slice(0, 5).map(m => (
                          <div key={m.id} className="w-8 h-8 rounded-lg bg-zinc-800 border-2 border-[#1a1c20] flex items-center justify-center text-[10px] font-black text-purple-500 overflow-hidden">
                            {m.image ? (
                              <Image src={m.image} alt="" width={32} height={32} className="object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              m.name?.charAt(0)
                            )}
                          </div>
                        ))}
                        {count > 5 && (
                          <div className="w-8 h-8 rounded-lg bg-zinc-800 border-2 border-[#1a1c20] flex items-center justify-center text-[8px] font-black text-white/40">
                            +{count - 4}
                          </div>
                        )}
                        {count === 0 && (
                          <span className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Vazio</span>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>

            {/* Carregamento / ADM */}
            <div className="bg-[#1a1c20] border border-white/5 rounded-[2.5rem] p-6 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 bg-green-600/10 rounded-lg flex items-center justify-center">
                  <Truck className="w-4 h-4 text-green-500" />
                </div>
                <h2 className="text-lg font-black text-white uppercase tracking-tight italic">
                  Carregamento
                </h2>
              </div>
              
              <div className="space-y-4">
                {admShifts.map((shift) => {
                  const Icon = shift.icon;
                  const { levels, count } = getShiftHierarchy(shift.id, shift.sector);
                  return (
                    <motion.div
                      key={shift.id}
                      onClick={() => setExpandedShift(shift.id)}
                      className="bg-black/40 border border-white/5 rounded-2xl p-4 cursor-pointer hover:border-green-600/40 transition-all group"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <span className="text-xs font-black text-white uppercase tracking-widest">{shift.title}</span>
                        <span className="text-[9px] font-black text-green-500 bg-green-600/10 px-2 py-1 rounded-full uppercase">
                          {count} Membros
                        </span>
                      </div>
                      
                      <div className="flex -space-x-2 overflow-hidden">
                        {levels.flatMap(l => l.members).slice(0, 5).map(m => (
                          <div key={m.id} className="w-8 h-8 rounded-lg bg-zinc-800 border-2 border-[#1a1c20] flex items-center justify-center text-[10px] font-black text-green-500 overflow-hidden">
                            {m.image ? (
                              <Image src={m.image} alt="" width={32} height={32} className="object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              m.name?.charAt(0)
                            )}
                          </div>
                        ))}
                        {count > 5 && (
                          <div className="w-8 h-8 rounded-lg bg-zinc-800 border-2 border-[#1a1c20] flex items-center justify-center text-[8px] font-black text-white/40">
                            +{count - 4}
                          </div>
                        )}
                        {count === 0 && (
                          <span className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Vazio</span>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Modal */}
      <AnimatePresence>
        {expandedShift && (
          <motion.div
            key={`modal-${expandedShift}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed inset-0 z-[100] bg-[#0f1115] flex flex-col p-8 overflow-hidden"
          >
            <div className="flex items-center justify-between mb-12 bg-[#1a1c20] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl">
              <div className="flex items-center gap-8">
                <button 
                  onClick={() => setExpandedShift(null)}
                  className="p-4 bg-white/5 hover:bg-white/10 rounded-2xl text-white transition-all border border-white/5"
                >
                  <X className="w-6 h-6" />
                </button>
                <div>
                  <h2 className="text-4xl font-black text-white uppercase italic tracking-tighter">
                    {getShiftTitle(expandedShift)}
                  </h2>
                  <p className="text-blue-500 font-black text-xs uppercase tracking-[0.3em] mt-1">Estrutura de Raízes Operacionais</p>
                </div>
              </div>

              <button
                onClick={() => setIsAddingMember(true)}
                className="bg-blue-600 hover:bg-blue-500 text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-3 shadow-xl shadow-blue-600/20 transition-all active:scale-95"
              >
                <UserPlus className="w-5 h-5" />
                Incluir no Turno
              </button>
            </div>

            <div className="flex-1 overflow-auto custom-scrollbar flex flex-col items-center p-20 bg-black/20 rounded-[4rem] border border-white/5 shadow-inner">
              <div className="min-w-max flex flex-col items-center gap-24 relative">
                {getShiftHierarchy(expandedShift, expandedShift.startsWith('LAB_') ? 'laboratório' : (expandedShift === 'ADM' ? 'carregamento' : 'produção')).levels.map((level, idx, allLevels) => (
                  <div key={level.rank} className="flex flex-col items-center relative w-full">
                    {idx < allLevels.length - 1 && (
                      <div className="absolute top-full left-1/2 w-px h-24 bg-gradient-to-b from-blue-600/50 to-transparent -translate-x-1/2" />
                    )}
                    
                    {level.members.length > 1 && (
                      <div className="absolute top-1/2 left-0 right-0 h-px bg-white/5 -z-10" />
                    )}

                    <div className="flex flex-wrap justify-center gap-16">
                      {level.members.map((m) => (
                        <div key={m.id} className="relative flex flex-col items-center">
                          {idx > 0 && (
                            <div className="absolute -top-24 w-px h-24 bg-white/10" />
                          )}
                          
                          <OrganogramNode 
                            member={m} 
                            onRemove={handleRemoveMember}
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

      {/* Modal de Busca */}
      <AnimatePresence>
        {isAddingMember && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-[#1a1c20] border border-white/10 rounded-[3rem] p-10 w-full max-w-2xl shadow-2xl flex flex-col max-h-[85vh]"
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-2xl font-black text-white uppercase tracking-tight">Escalar Colaborador</h3>
                <button onClick={() => setIsAddingMember(false)} className="text-white/20 hover:text-white transition-colors">
                  <X className="w-7 h-7" />
                </button>
              </div>

              <div className="relative mb-8">
                <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-white/20 w-6 h-6" />
                <input 
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome ou cargo..."
                  className="w-full bg-black/40 border border-white/5 rounded-2xl py-5 pl-14 pr-6 text-white outline-none focus:border-blue-600 transition-all font-medium"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-3 custom-scrollbar">
                {availableMembers.length === 0 ? (
                  <div className="text-center py-20">
                    <Users className="w-16 h-16 text-white/5 mx-auto mb-4" />
                    <p className="text-white/20 font-bold uppercase tracking-widest text-xs">Nenhum colaborador disponível</p>
                  </div>
                ) : (
                  availableMembers.map(member => (
                    <div 
                      key={member.id}
                      onClick={() => handleAddMember(member)}
                      className="flex items-center justify-between p-5 bg-white/5 hover:bg-blue-600/10 border border-white/5 hover:border-blue-600/30 rounded-2xl cursor-pointer transition-all group"
                    >
                      <div className="flex items-center gap-5">
                        <div className="w-12 h-12 rounded-xl bg-blue-600/20 flex items-center justify-center text-blue-500 font-black text-xl overflow-hidden">
                          {member.image ? (
                            <Image src={member.image} alt="" width={48} height={48} className="object-cover w-full h-full" referrerPolicy="no-referrer" />
                          ) : (
                            member.name.charAt(0)
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-white text-base">{member.name}</div>
                          <div className="text-[10px] text-white/40 uppercase font-black tracking-widest mt-0.5">{member.role}</div>
                          <div className="text-[9px] text-white/30 uppercase tracking-wider mt-0.5">{member.setor}</div>
                          {member.shift ? (
                            <div className="flex items-center gap-2 text-[9px] font-black text-orange-500 bg-orange-500/10 px-2 py-0.5 rounded mt-1 uppercase w-fit">
                              <Clock className="w-2.5 h-2.5" />
                              Turno {member.shift} - Trocar?
                            </div>
                          ) : (
                            <div className="text-[9px] text-green-500 font-black uppercase tracking-widest mt-1">Disponível</div>
                          )}
                        </div>
                      </div>
                      <div className={cn(
                        "w-10 h-10 rounded-full flex items-center justify-center transition-all",
                        member.shift ? "bg-orange-500/20 group-hover:bg-orange-500" : "bg-white/5 group-hover:bg-blue-600"
                      )}>
                        {member.shift ? <Clock className="w-5 h-5 text-orange-500 group-hover:text-white" /> : <UserPlus className="w-5 h-5 text-white/20 group-hover:text-white" />}
                      </div>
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
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.05); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(59, 130, 246, 0.5); }
      `}</style>
    </MainLayout>
  );
}
