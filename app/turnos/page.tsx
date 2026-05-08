'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { TeamMember } from '@/lib/data';
import { getAllTeamMembers, upsertTeamMember } from '@/app/actions/users';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Clock, Maximize2, X, UserPlus, Search, Award, ShieldCheck } from 'lucide-react';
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

// Detecção precisa de cargo
const getRankKey = (role: any) => {
  const r = (String(role || '')).toUpperCase().replace(/_/g, ' ');
  
  const mappings = [
    { pattern: 'DIRETOR', key: 'DIRETOR' },
    { pattern: 'GERENTE', key: 'GERENTE' },
    { pattern: 'SUPERVISOR', key: 'SUPERVISOR' },
    { pattern: 'COORDENADOR', key: 'COORDENADOR' },
    { pattern: 'LIDER', key: 'LIDER' },
    { pattern: 'LÍDER', key: 'LIDER' },
    { pattern: 'ANALISTA', key: 'ANALISTA' },
    { pattern: 'OPERADOR III', key: 'OPERADOR_III' },
    { pattern: 'OPERADOR II', key: 'OPERADOR_II' },
    { pattern: 'OPERADOR I', key: 'OPERADOR_I' },
    { pattern: 'TECNICO QUIMICO', key: 'TECNICO_QUIMICO' },
    { pattern: 'TECNICO', key: 'TECNICO_QUIMICO' },
    { pattern: 'TÉCNICO', key: 'TECNICO_QUIMICO' },
    { pattern: 'LABORATORISTA III', key: 'LABORATORISTA_III' },
    { pattern: 'LABORATORISTA II', key: 'LABORATORISTA_II' },
    { pattern: 'LABORATORISTA I', key: 'LABORATORISTA_I' },
    { pattern: 'AUXILIAR LABORATORIO', key: 'AUXILIAR_LABORATORIO' },
    { pattern: 'AUXILIAR OPERACAO', key: 'AUXILIAR_OPERACAO' },
  ];
  
  for (const mapping of mappings) {
    if (r.includes(mapping.pattern)) {
      return mapping.key;
    }
  }
  
  return 'AUXILIAR_OPERACAO';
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
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "relative flex border transition-all duration-200 group",
        "bg-surface-container-high border-outline/10 rounded-xl",
        isCompact ? "p-2 min-w-[140px]" : "p-4 min-w-[280px]"
      )}
    >
      <div className={cn(
        "absolute -top-2.5 left-3 px-2 py-0.5 rounded-full text-[9px] font-bold text-on-surface uppercase tracking-wider border border-outline/20 flex items-center gap-2 shadow-sm",
        "bg-surface-container-highest"
      )}>
        {rankKey}
      </div>

      {!isCompact && onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(member.id); }}
          className="absolute -top-2 -right-2 w-6 h-6 bg-error hover:bg-error/90 text-on-error rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-md z-10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      
      <div className={cn(
        "flex-shrink-0 rounded-lg overflow-hidden bg-surface border border-outline/10",
        isCompact ? "w-8 h-8" : "w-14 h-14"
      )}>
        {member.image && member.image.length > 0 ? (
          <Image 
            src={member.image} 
            alt={member.name || ''} 
            width={56} 
            height={56} 
            className="object-cover w-full h-full"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-primary/10 text-primary font-bold text-base">
            {member.name?.charAt(0) || '?'}
          </div>
        )}
      </div>

      <div className="ml-3 flex flex-col justify-center overflow-hidden">
        <div className={cn(
          "font-semibold text-on-surface truncate",
          isCompact ? "text-[11px]" : "text-sm"
        )}>
          {member.name || 'Sem Nome'}
        </div>
        {!isCompact && (
          <>
            <div className="text-[10px] text-on-surface-variant font-medium uppercase tracking-tight truncate">
              {member.role || 'Sem Cargo'}
            </div>
            {member.admissionDate && (
              <div className="flex items-center gap-1.5 mt-2">
                <ShieldCheck className="w-3 h-3 text-primary" />
                <span className="text-[10px] text-on-surface-variant font-medium">
                  {(() => {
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

  // Função getShiftHierarchy CORRIGIDA
  const getShiftHierarchy = useCallback((shift: string | null, sectorFilter: string) => {
    if (!shift) return { levels: [], count: 0 };
    
    const baseShift = shift.startsWith('LAB_') ? shift.replace('LAB_', '') : shift;
    
    const members = team.filter(m => {
      if (!m) return false;
      
      const mShift = m.shift || '';
      const mSetor = (m.setor || '').toLowerCase();
      const sFilter = sectorFilter.toLowerCase();
      
      // Se o membro não tem setor definido, NÃO incluir
      if (!m.setor || m.setor.trim() === '') return false;
      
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
  }, [team]);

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
    const targetSector = isLab ? 'laboratório' : 'produção';
    
    return team.filter(m => 
      m.shift !== expandedShift && 
      (
        !m.setor ||
        (m.setor?.toLowerCase() || '').includes(targetSector)
      ) &&
      ((m.name || '').toLowerCase().includes(searchQuery.toLowerCase()) || 
       (m.role || '').toLowerCase().includes(searchQuery.toLowerCase()))
    );
  }, [team, searchQuery, expandedShift]);

  const productionShifts = [
    { id: 'ADM', title: 'Administrativo' },
    { id: 'A', title: 'Turno A' },
    { id: 'B', title: 'Turno B' },
    { id: 'C', title: 'Turno C' }
  ];

  const labShifts = [
    { id: 'LAB_A', title: 'Turno A' },
    { id: 'LAB_B', title: 'Turno B' },
    { id: 'LAB_C', title: 'Turno C' }
  ];

  const getShiftTitle = (id: string) => {
    const all = [...productionShifts, ...labShifts];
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
      <div className="space-y-10 pb-12 px-4 sm:px-6">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-outline/10 pb-8">
          <div className="space-y-1">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-primary font-bold text-[10px] uppercase tracking-[0.2em] bg-primary/10 px-2 py-0.5 rounded">SaaS Ops</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold text-on-surface tracking-tight">
              Escalas de Turnos
            </h1>
            <p className="text-on-surface-variant font-medium text-sm">Gerencie a distribuição da força de trabalho por setores.</p>
          </div>
          
          <div className="bg-surface-container rounded-xl border border-outline/10 p-1 flex gap-1">
            <button className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-semibold shadow-sm transition-all hover:bg-primary/90">
              Produção
            </button>
            <button className="px-4 py-2 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-semibold transition-all">
              Logística
            </button>
          </div>
        </header>

        <div className="flex flex-col xl:flex-row gap-8">
          <div className="flex-1 space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {productionShifts.map((shift) => {
                const { levels, count } = getShiftHierarchy(shift.id, 'produção');
                return (
                  <motion.div
                    key={shift.id}
                    onClick={() => setExpandedShift(shift.id)}
                    whileHover={{ y: -4 }}
                    className="bg-surface-container-low border border-outline/10 rounded-3xl p-6 h-[400px] flex flex-col cursor-pointer group hover:border-primary/40 transition-all relative overflow-hidden"
                  >
                    <div className="flex items-center justify-between mb-6 relative z-10">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                          <Clock className="w-5 h-5 text-primary" />
                        </div>
                        <h3 className="text-lg font-bold text-on-surface">{shift.title}</h3>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-full uppercase tracking-wider">
                          {count} Membros
                        </span>
                        <Maximize2 className="w-4 h-4 text-outline group-hover:text-primary transition-colors" />
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col items-center justify-start gap-4 scale-[0.65] origin-top pt-8 pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity">
                      {levels.map((level) => (
                        <div key={level.rank} className="flex flex-col items-center w-full">
                          <div className="flex flex-wrap justify-center gap-3">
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
                      {count === 0 && (
                        <div className="mt-20 flex flex-col items-center gap-2 opacity-30">
                          <Users className="w-12 h-12" />
                          <span className="text-xs font-bold uppercase tracking-widest text-on-surface">Vazio</span>
                        </div>
                      )}
                    </div>
                    
                    {/* Subtle background glow on hover */}
                    <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-primary/5 blur-[60px] rounded-full group-hover:bg-primary/10 transition-all duration-500" />
                  </motion.div>
                );
              })}
            </div>
          </div>

          <div className="w-full xl:w-96 space-y-6">
            <div className="bg-surface-container-low border border-outline/10 rounded-3xl p-6 shadow-sm overflow-hidden relative">
              <div className="flex items-center gap-3 mb-6 relative z-10">
                <div className="w-8 h-8 bg-tertiary/10 rounded-lg flex items-center justify-center">
                  <Award className="w-4 h-4 text-tertiary" />
                </div>
                <h2 className="text-base font-bold text-on-surface uppercase tracking-tight">
                  Suporte <span className="text-tertiary">Laboratório</span>
                </h2>
              </div>
              
              <div className="space-y-4 relative z-10">
                {labShifts.map((shift) => {
                  const { levels, count } = getShiftHierarchy(shift.id, 'laboratório');
                  return (
                    <motion.div
                      key={shift.id}
                      onClick={() => setExpandedShift(shift.id)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="bg-surface-container border border-outline/5 rounded-2xl p-4 cursor-pointer hover:border-tertiary/30 transition-all group"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">{shift.title}</span>
                        <span className="text-[9px] font-bold text-tertiary bg-tertiary/10 px-2 py-0.5 rounded-full uppercase">
                          {count} Ativos
                        </span>
                      </div>
                      
                      <div className="flex -space-x-2 overflow-hidden">
                        {levels.flatMap(l => l.members).slice(0, 5).map(m => (
                          <div key={m.id} className="w-7 h-7 rounded-lg bg-surface-container-high border border-surface-container-low flex items-center justify-center text-[10px] font-bold text-tertiary overflow-hidden ring-2 ring-surface-container-low">
                            {m.image ? (
                              <Image src={m.image} alt="" width={28} height={28} className="object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              m.name?.charAt(0)
                            )}
                          </div>
                        ))}
                        {count > 5 && (
                          <div className="w-7 h-7 rounded-lg bg-surface-container-high border border-surface-container-low flex items-center justify-center text-[8px] font-bold text-on-surface-variant ring-2 ring-surface-container-low">
                            +{count - 5}
                          </div>
                        )}
                        {count === 0 && (
                          <span className="text-[10px] text-on-surface-variant/40 font-medium uppercase tracking-widest pl-1">A definir</span>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
              
              <div className="absolute -top-12 -right-12 w-32 h-32 bg-tertiary/5 blur-3xl rounded-full" />
            </div>
            
            <div className="bg-surface-container-low border border-outline/10 p-5 rounded-2xl">
              <p className="text-[10px] text-on-surface-variant font-medium leading-relaxed">
                As escalas são sincronizadas automaticamente. Alterações impactam em tempo real os dashboards operacionais.
              </p>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {expandedShift && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setExpandedShift(null)}
              className="absolute inset-0 bg-background/80 backdrop-blur-sm"
            />
            
            <motion.div
              key={`modal-${expandedShift}`}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-6xl h-[90vh] bg-surface-container rounded-[2rem] shadow-2xl border border-outline/10 flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between p-6 bg-surface-container-high border-b border-outline/10">
                <div className="flex items-center gap-6">
                  <button 
                    onClick={() => setExpandedShift(null)}
                    className="p-2.5 bg-surface-container hover:bg-surface-container-highest rounded-xl text-on-surface-variant transition-all border border-outline/10"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <div>
                    <div className="flex items-center gap-2 mb-0.5">
                      <Clock className="w-3.5 h-3.5 text-primary" />
                      <span className="text-[10px] font-bold text-primary uppercase tracking-[0.2em]">Escala Detalhada</span>
                    </div>
                    <h2 className="text-2xl font-bold text-on-surface">
                      {getShiftTitle(expandedShift)}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right mr-2 hidden sm:block">
                    <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">Capacidade Atual</p>
                    <p className="text-sm font-bold text-on-surface">
                      {getShiftHierarchy(expandedShift, expandedShift.startsWith('LAB_') ? 'laboratório' : 'produção').count} Membros
                    </p>
                  </div>
                  <button
                    onClick={() => setIsAddingMember(true)}
                    className="bg-primary hover:bg-primary/90 text-on-primary px-6 py-3 rounded-xl font-bold uppercase tracking-widest text-[11px] flex items-center gap-2.5 shadow-lg shadow-primary/20 transition-all active:scale-95"
                  >
                    <UserPlus className="w-4 h-4" />
                    Gerenciar Equipe
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-auto custom-scrollbar bg-surface/30 p-12">
                <div className="min-w-max mx-auto flex flex-col items-center gap-20 relative pt-10">
                  {getShiftHierarchy(expandedShift, expandedShift.startsWith('LAB_') ? 'laboratório' : 'produção').levels.map((level, idx, allLevels) => (
                    <div key={level.rank} className="flex flex-col items-center relative w-full">
                      {/* Hierarchical Connecting Lines */}
                      {idx < allLevels.length - 1 && (
                        <div className="absolute top-full left-1/2 w-px h-20 bg-gradient-to-b from-outline/20 to-transparent -translate-x-1/2" />
                      )}
                      
                      <div className="flex flex-wrap justify-center gap-10">
                        {level.members.map((m) => (
                          <div key={m.id} className="relative flex flex-col items-center">
                            {idx > 0 && (
                              <div className="absolute -top-20 w-px h-20 bg-outline/10" />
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
                  
                  {getShiftHierarchy(expandedShift, expandedShift.startsWith('LAB_') ? 'laboratório' : 'produção').count === 0 && (
                    <div className="flex flex-col items-center gap-4 py-32 opacity-20">
                      <Users className="w-20 h-20" />
                      <p className="text-lg font-bold uppercase tracking-widest">Nenhum membro escalado</p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isAddingMember && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddingMember(false)}
              className="absolute inset-0 bg-background/90 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-surface-container-high border border-outline/10 rounded-3xl p-8 w-full max-w-xl shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="space-y-1">
                  <h3 className="text-xl font-bold text-on-surface">Escalar no {getShiftTitle(expandedShift || '')}</h3>
                  <p className="text-on-surface-variant text-xs font-medium">Selecione colaboradores disponíveis para este turno.</p>
                </div>
                <button onClick={() => setIsAddingMember(false)} className="p-2 text-on-surface-variant hover:text-on-surface transition-colors bg-surface-container rounded-lg">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant/40 w-4 h-4" />
                <input 
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar por nome ou cargo..."
                  className="w-full bg-surface-container border border-outline/10 rounded-xl py-4 pl-12 pr-4 text-on-surface text-sm outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                {availableMembers.length === 0 ? (
                  <div className="text-center py-16 opacity-30">
                    <Users className="w-12 h-12 mx-auto mb-4" />
                    <p className="font-bold uppercase tracking-widest text-[10px]">Busca sem resultados</p>
                  </div>
                ) : (
                  availableMembers.map(member => (
                    <motion.div 
                      key={member.id}
                      onClick={() => handleAddMember(member)}
                      whileHover={{ x: 4 }}
                      className="flex items-center justify-between p-4 bg-surface-container border border-outline/5 hover:border-primary/30 rounded-xl cursor-pointer transition-all group"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-surface border border-outline/10 flex items-center justify-center text-primary font-bold overflow-hidden ring-primary/10 group-hover:ring-2">
                          {member.image ? (
                            <Image src={member.image} alt="" width={40} height={40} className="object-cover w-full h-full" referrerPolicy="no-referrer" />
                          ) : (
                            member.name.charAt(0)
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-on-surface text-sm">{member.name}</div>
                          <div className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">{member.role}</div>
                          {member.shift && (
                            <div className="flex items-center gap-1.5 text-[9px] font-bold text-orange-400 mt-1 uppercase">
                              <span className="w-1 h-1 rounded-full bg-orange-400 animate-pulse" />
                              Atualmente no Turno {member.shift}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center transition-all",
                        member.shift ? "bg-orange-400/10 text-orange-400 group-hover:bg-orange-400 group-hover:text-white" : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-white"
                      )}>
                        <UserPlus className="w-4 h-4" />
                      </div>
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; height: 5px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(130, 140, 160, 0.1); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(37, 99, 235, 0.3); }
      `}</style>
    </MainLayout>
  );
}
