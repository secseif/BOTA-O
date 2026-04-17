'use client';

import { useState, useEffect } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Modal } from '@/components/Modal';
import { 
  Search, 
  Trash2, 
  Edit2, 
  Briefcase, 
  Tag, 
  Phone, 
  Mail, 
  Calendar, 
  UserMinus, 
  LayoutGrid, 
  ListFilter, 
  Loader2, 
  Camera, 
  ChevronLeft, 
  Lock 
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TeamMember, TEAM_POSITIONS } from '@/lib/data';
import { FormattedDate } from '@/components/FormattedDate';
import { getTeamStats } from '@/app/actions/stats';
import { upsertTeamMember, deleteTeamMember } from '@/app/actions/users';
import { getTeamsWithMembers, createTeam, assignUserToTeam, getOrganizationUsers } from '@/app/actions/teams';
import { getShifts, updateShiftImage } from '@/app/actions/shifts';
import { getAvailableActions, assignActionToTeam } from '@/app/actions/plans';
import { getLoggedBadgeUser, logoutBadge } from '@/app/actions/auth';
import Image from 'next/image';
import { useRouter } from 'next/navigation';

export default function TeamPage() {
  const router = useRouter();
  const [team, setTeam] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [selectedShift, setSelectedShift] = useState<any | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSector, setActiveSector] = useState<string>('Todos');
  const [view, setView] = useState<'shifts' | 'directory'>('shifts');
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [badgeUser, setBadgeUser] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamSetor, setNewTeamSetor] = useState('');
  const [availableActions, setAvailableActions] = useState<any[]>([]);
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [selectedTeamForAction, setSelectedTeamForAction] = useState<any | null>(null);
  const [isAssigningAction, setIsAssigningAction] = useState(false);
  const [formData, setFormData] = useState<Partial<TeamMember>>({
    name: '',
    badgeNumber: '',
    role: 'Operador I',
    setor: 'Operação',
    whatsapp: '',
    email: '',
    image: '',
    shift: ''
  });

  const isGlobalManagement = (user: any) => {
    if (!user) return false;
    const globalRoles = ['ADMIN', 'GERENTE', 'DIRETOR', 'COORDENADOR', 'COORDENACAO', 'SUPERVISOR', 'ANALISTA'];
    const role = (user.role || '').toUpperCase();
    return globalRoles.includes(role);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const loggedBadgeUser = await getLoggedBadgeUser();
      setBadgeUser(loggedBadgeUser);

      const [members, orgTeams, allShifts] = await Promise.all([
        getOrganizationUsers().catch(() => []),
        getTeamsWithMembers().catch(() => []),
        getShifts().catch(() => [])
      ]);
      
      setTeam(members.sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')));
      setTeams(orgTeams.sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')));
      setShifts(allShifts);

      if (loggedBadgeUser) {
        setCurrentUser(loggedBadgeUser);
        if (!isGlobalManagement(loggedBadgeUser) && loggedBadgeUser.shift) {
          const userShift = allShifts.find(s => s.name.replace('Turno ', '').trim().toUpperCase() === loggedBadgeUser.shift.trim().toUpperCase());
          if (userShift) {
            setSelectedShift(userShift);
          }
        }
      } else {
        // Regular session check
        const res = await fetch('/api/auth/session');
        if (res.ok) {
          const session = await res.json();
          if (session?.user) {
            const current = members.find(m => m.id === session.user.id);
            setCurrentUser(current);
          }
        }
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const canAccessShift = (shiftName: string) => {
    if (!badgeUser) return true;
    const globalRoles = ['ADMIN', 'GERENTE', 'DIRETOR', 'COORDENADOR', 'COORDENACAO', 'SUPERVISOR', 'ANALISTA'];
    const userRole = (badgeUser.role || '').toUpperCase();
    if (globalRoles.includes(userRole)) return true;
    if (!badgeUser.shift) return true;
    
    const targetShift = (shiftName || '').toString().toUpperCase().replace(/TURNO/g, '').replace(/\s+/g, '').trim();
    const currentUserShift = (badgeUser.shift || '').toString().toUpperCase().replace(/TURNO/g, '').replace(/\s+/g, '').trim();
    return currentUserShift === targetShift;
  };

  const handleLogout = async () => {
    await logoutBadge();
    window.location.href = '/login-cracha';
  };

  const handleSaveMember = async () => {
    try {
      await upsertTeamMember({ id: editingMember?.id, ...formData });
      setIsModalOpen(false);
      loadData();
    } catch (error) {
      console.error('Error saving member:', error);
    }
  };

  const handleAssignToTeam = async (userId: string, teamId: string | null) => {
    try {
      await assignUserToTeam(userId, teamId);
      loadData();
    } catch (error) {
      console.error('Error assigning user to team:', error);
    }
  };

  const handleOpenActionModal = async (team: any) => {
    setSelectedTeamForAction(team);
    setIsActionModalOpen(true);
    setIsAssigningAction(true);
    try {
      const actions = await getAvailableActions();
      setAvailableActions(actions);
    } catch (error) {
      console.error('Error loading actions:', error);
    } finally {
      setIsAssigningAction(false);
    }
  };

  const handleAssignAction = async (actionId: string) => {
    if (!selectedTeamForAction) return;
    try {
      await assignActionToTeam(actionId, selectedTeamForAction.id);
      setIsActionModalOpen(false);
      loadData();
    } catch (error) {
      console.error('Error assigning action:', error);
    }
  };

  const handleShiftImageUpload = async (shiftId: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        await updateShiftImage(shiftId, reader.result as string);
        loadData();
      } catch (error) {
        console.error('Error updating shift image:', error);
      }
    };
    reader.readAsDataURL(file);
  };

  const filteredUnassigned = team.filter(m => !m.teamId && (activeSector === 'Todos' || m.setor === activeSector) && (selectedShift && m.shift === selectedShift.name.replace('Turno ', '')));
  const filteredTeams = teams.filter(t => (activeSector === 'Todos' || t.setor === activeSector) && (selectedShift && t.shift === selectedShift.name.replace('Turno ', '')));

  if (isLoading) return <div className="flex h-screen items-center justify-center bg-background"><Loader2 className="w-10 h-10 animate-spin text-blue-600" /></div>;

  return (
    <MainLayout>
      {!selectedShift ? (
        <div className="space-y-12">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="flex-1">
              <div className="flex items-center gap-4 mb-4">
                <h2 className="text-[3.5rem] font-black tracking-tighter text-on-surface leading-none uppercase italic">Produção</h2>
                {badgeUser && (
                  <div className="flex items-center gap-3 bg-blue-600/10 border border-blue-600/20 px-4 py-2 rounded-2xl">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                    <div className="flex flex-col">
                      <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest leading-none mb-1">{badgeUser.name}</span>
                      <span className="text-[8px] font-bold text-white/40 uppercase tracking-tighter">{badgeUser.role} {badgeUser.shift ? `— TURNO ${badgeUser.shift}` : '— SEM TURNO'}</span>
                    </div>
                    <button onClick={handleLogout} className="ml-4 px-3 py-1 bg-error/10 hover:bg-error/20 text-error text-[9px] font-black uppercase rounded-lg border border-error/20 transition-all">Sair</button>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex gap-4">
                  <button onClick={() => setView('shifts')} className={cn("px-6 py-2 rounded-xl font-bold text-sm uppercase transition-all", view === 'shifts' ? "bg-blue-600 text-white shadow-lg" : "bg-white/5 text-white/40 hover:text-white border border-white/10")}>Mapeamento de Produção</button>
                  <button onClick={() => setView('directory')} className={cn("px-6 py-2 rounded-xl font-bold text-sm uppercase transition-all", view === 'directory' ? "bg-blue-600 text-white shadow-lg" : "bg-white/5 text-white/40 hover:text-white border border-white/10")}>Diretório</button>
                </div>
                {view === 'shifts' && (
                  <div className="bg-black/40 border border-white/5 p-1 rounded-2xl flex gap-1 items-center">
                    <span className="px-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Turnos Laboratório</span>
                    {['A', 'B', 'C'].map(s => {
                      const shiftObj = shifts.find(sh => sh.name.includes(s));
                      const restricted = shiftObj && !canAccessShift(shiftObj.name);
                      return (
                        <button key={s} disabled={restricted} onClick={() => { setActiveSector('Laboratório'); setSelectedShift(shiftObj); }} className={cn("px-4 py-2 rounded-[0.9rem] text-xs font-black uppercase transition-all", restricted ? "opacity-20 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-500 text-white shadow-lg")}>Turno {s}</button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            {view === 'directory' && (
              <div className="relative w-full md:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                <input type="text" placeholder="Pesquisar..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full bg-black/40 border border-white/5 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-white/20 outline-none focus:ring-1 focus:ring-blue-600/30" />
              </div>
            )}
          </div>

          {/* Grid View */}
          {view === 'shifts' ? (
            <div className="space-y-12">
              <div>
                <div className="flex items-center gap-3 mb-6"><div className="w-1 h-8 bg-blue-600 rounded-full"></div><h3 className="text-2xl font-black text-white uppercase italic">Mapeamento de Produção</h3></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                  {shifts.map(shift => (
                    <div key={shift.id} className="group relative bg-[#0f1115] rounded-[2.5rem] border border-white/5 p-8 transition-all overflow-hidden text-center hover:border-blue-600/30">
                      <div className="relative w-24 h-24 mx-auto mb-8">
                         {shift.image ? <Image src={shift.image} alt={shift.name} fill className="object-cover rounded-3xl" referrerPolicy="no-referrer" /> : <div className="w-full h-full bg-white/5 rounded-3xl flex items-center justify-center text-blue-500 text-2xl font-black">{shift.name.split(' ').pop()?.charAt(0)}</div>}
                         <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-all rounded-3xl flex items-center justify-center cursor-pointer backdrop-blur-sm"><Camera className="w-6 h-6 text-white" /><input type="file" className="hidden" onChange={e => handleShiftImageUpload(shift.id, e)} /></label>
                      </div>
                      <h3 className="text-xl font-black text-white uppercase mb-6">{shift.name}</h3>
                      {canAccessShift(shift.name) ? (
                        <button onClick={() => { setActiveSector(shift.name.includes('ADM') ? 'Todos' : 'Operação'); setSelectedShift(shift); }} className="w-full bg-blue-600/10 text-blue-500 py-3 rounded-xl font-black uppercase text-xs border border-blue-600/20 hover:bg-blue-600 hover:text-white transition-all">Acessar Turno</button>
                      ) : <div className="py-3 bg-black/40 text-white/20 rounded-xl text-[10px] font-black uppercase border border-white/5 flex items-center justify-center gap-2"><Lock className="w-3 h-3" /> Restrito</div>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-8 animate-in fade-in duration-500">
               <div className="flex gap-2 overflow-x-auto pb-4 no-scrollbar">
                 {['Todos', 'Operação', 'Laboratório', 'Carregamento', 'Manutenção', 'Gestão'].map(s => (
                   <button key={s} onClick={() => setActiveSector(s)} className={cn("px-6 py-2.5 rounded-xl font-bold text-xs uppercase border transition-all", activeSector === s ? "bg-blue-600 border-blue-500 text-white shadow-lg" : "bg-white/5 border-white/10 text-white/40 hover:text-white")}>{s === 'Operação' ? 'Produção' : s}</button>
                 ))}
               </div>
               <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                 {team.filter(u => (activeSector === 'Todos' || u.setor === activeSector) && (!searchTerm || u.name?.toLowerCase().includes(searchTerm.toLowerCase()))).map(u => (
                   <div key={u.id} className="bg-[#0f1115] p-6 rounded-3xl border border-white/5 hover:border-blue-600/30 transition-all group flex items-center gap-4 cursor-pointer" onClick={() => setSelectedUser(u)}>
                     <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center font-bold text-blue-500 shrink-0">{u.name?.charAt(0)}</div>
                     <div className="min-w-0 flex-1">
                       <h4 className="text-sm font-black text-white truncate uppercase tracking-tighter">{u.name}</h4>
                       <p className="text-[10px] font-bold text-white/30 uppercase truncate">{u.role}</p>
                     </div>
                   </div>
                 ))}
               </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-8 animate-in fade-in slide-in-from-left-4 duration-500">
          <div>
            <button onClick={() => setSelectedShift(null)} className="flex items-center gap-2 text-blue-500 font-bold text-xs uppercase tracking-widest mb-4 hover:gap-3 transition-all"><ChevronLeft className="w-4 h-4" /> Voltar</button>
            <h2 className="text-[2.75rem] font-extrabold tracking-tight text-on-surface uppercase leading-none mb-1">
              {activeSector === 'Todos' ? 'Gestão Geral' : (activeSector === 'Operação' ? 'Produção' : activeSector)} <span className="text-blue-500 italic">— {selectedShift.name}</span>
            </h2>
            <p className="text-[10px] font-black text-white/20 uppercase tracking-[0.2em] mb-8">Setor Ativo: {activeSector === 'Operação' ? 'Produção' : activeSector}</p>
            <div className="flex gap-4 mb-8">
              <button onClick={() => setIsTeamModalOpen(true)} className="bg-white/5 text-white px-6 py-2.5 rounded-xl font-bold text-xs uppercase border border-white/10 hover:bg-white/10 transition-all">Criar Equipe</button>
              <button onClick={() => { setEditingMember(null); setFormData({ name: '', role: 'Operador I', setor: activeSector === 'Laboratório' ? 'Laboratório' : 'Operação', shift: selectedShift.name.replace('Turno ', '') }); setIsModalOpen(true); }} className="bg-blue-600 text-white px-6 py-2.5 rounded-xl font-bold text-xs uppercase shadow-lg shadow-blue-600/20 hover:bg-blue-500 transition-all">Cadastrar Membro</button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <aside className="lg:col-span-4 bg-[#0f1115] rounded-3xl border border-white/5 p-8 h-fit">
              <h3 className="text-sm font-black text-white uppercase tracking-widest mb-6 flex items-center gap-3"><UserMinus className="w-4 h-4 text-blue-500" /> Sem Equipe ({filteredUnassigned.length})</h3>
              <div className="space-y-3">
                {filteredUnassigned.map(u => (
                  <div key={u.id} className="bg-white/5 p-4 rounded-2xl border border-white/5 flex items-center justify-between group hover:border-blue-600/20 transition-all">
                    <div className="min-w-0 pr-4" onClick={() => setSelectedUser(u)}><p className="text-sm font-bold text-white truncate">{u.name}</p><p className="text-[10px] font-bold text-white/20 uppercase">{u.role}</p></div>
                    <select onChange={e => handleAssignToTeam(u.id, e.target.value)} className="bg-black/60 text-[10px] font-black text-white/40 border-none rounded-lg px-2 py-1 outline-none cursor-pointer hover:text-white transition-all"><option value="">Vincular...</option>{teams.filter(t => t.shift === selectedShift.name.replace('Turno ', '')).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                  </div>
                ))}
              </div>
            </aside>
            <main className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredTeams.map(t => (
                <div key={t.id} className="bg-[#0f1115] rounded-3xl border border-white/5 p-8 hover:border-white/10 transition-all">
                  <div className="flex items-center justify-between mb-8">
                    <div><h4 className="text-xl font-black text-white uppercase tracking-tighter">{t.name}</h4><p className="text-[10px] font-bold text-white/20 uppercase">Setor: {t.setor === 'Operação' ? 'Produção' : t.setor}</p></div>
                    <div className="flex items-center gap-2">
                       {t.actionPlans?.[0] && <div className="px-3 py-1 bg-blue-500/10 border border-blue-500/20 text-blue-500 text-[9px] font-black rounded-lg uppercase truncate max-w-[120px]">{t.actionPlans[0].what}</div>}
                       <button onClick={() => handleOpenActionModal(t)} className="p-2 bg-white/5 rounded-lg text-white/40 hover:text-white transition-all"><ListFilter className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {t.members?.map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between p-3 bg-white/5 rounded-2xl border border-white/5 group hover:border-blue-600/20 transition-all">
                        <div className="flex items-center gap-3 cursor-pointer" onClick={() => setSelectedUser(m)}><div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center font-bold text-blue-500 text-xs">{m.name?.charAt(0)}</div><div><p className="text-xs font-bold text-white">{m.name}</p><p className="text-[9px] font-bold text-white/20 uppercase">{m.role}</p></div></div>
                        <button onClick={() => handleAssignToTeam(m.id, null)} className="opacity-0 group-hover:opacity-100 p-2 text-error/40 hover:text-error transition-all"><UserMinus className="w-4 h-4" /></button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </main>
          </div>
        </div>
      )}

      {/* Modals */}
      <Modal isOpen={!!selectedUser} onClose={() => setSelectedUser(null)} title="Detalhes do Colaborador">
        {selectedUser && (
          <div className="space-y-8 p-2">
            <div className="flex items-center gap-6">
              <div className="w-20 h-20 rounded-3xl bg-white/5 flex items-center justify-center text-blue-500 text-3xl font-black border border-white/10">{selectedUser.name?.charAt(0)}</div>
              <div><h3 className="text-2xl font-black text-white uppercase tracking-tighter">{selectedUser.name}</h3><p className="text-blue-500 font-bold uppercase tracking-widest text-[10px]">{selectedUser.role}</p></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white/5 p-4 rounded-2xl border border-white/5"><p className="text-[9px] font-black text-white/20 uppercase mb-1">E-mail</p><p className="text-sm font-bold text-white truncate">{selectedUser.email || '—'}</p></div>
              <div className="bg-white/5 p-4 rounded-2xl border border-white/5"><p className="text-[9px] font-black text-white/20 uppercase mb-1">Setor</p><p className="text-sm font-bold text-white">{selectedUser.setor || '—'}</p></div>
            </div>
            {isGlobalManagement(currentUser) && (
              <div className="pt-6 border-t border-white/10">
                <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-4">Mudar Turno</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {['A', 'B', 'C', 'ADM'].map(s => (
                    <button key={s} onClick={() => { upsertTeamMember({ id: selectedUser.id, shift: s }).then(loadData); setSelectedUser(prev => ({ ...prev, shift: s })); }} className={cn("py-3 rounded-xl font-black text-xs transition-all border", selectedUser.shift === s ? "bg-blue-600 border-blue-500 text-white" : "bg-white/5 border-white/10 text-white/40 hover:text-white")}>{s}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-between pt-4">
               <button onClick={() => { setSelectedUser(null); openEditModal(selectedUser); }} className="px-6 py-2 text-xs font-bold text-blue-500 hover:text-blue-400">Editar Perfil</button>
               <button onClick={() => setSelectedUser(null)} className="bg-white/5 px-8 py-2 rounded-xl text-xs font-bold text-white/60 hover:text-white transition-all">Fechar</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingMember ? "Editar Membro" : "Novo Colaborador"}>
        <div className="space-y-4">
           <div><p className="text-[10px] font-black text-white/20 uppercase mb-2 pl-1">Nome Completo</p><input value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full bg-black/40 border border-white/5 p-4 rounded-2xl text-white outline-none active:ring-1 active:ring-blue-600 focus:ring-1 focus:ring-blue-600 transition-all font-bold" /></div>
           <div className="grid grid-cols-2 gap-4">
              <div><p className="text-[10px] font-black text-white/20 uppercase mb-2 pl-1">Cargo</p><select value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})} className="w-full bg-black/40 border border-white/5 p-4 rounded-2xl text-white outline-none font-bold accent-blue-600">{TEAM_POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}</select></div>
              <div><p className="text-[10px] font-black text-white/20 uppercase mb-2 pl-1">Setor</p><select value={formData.setor} onChange={e => setFormData({...formData, setor: e.target.value})} className="w-full bg-black/40 border border-white/5 p-4 rounded-2xl text-white outline-none font-bold">{['Operação', 'Laboratório', 'Carregamento', 'Manutenção', 'Gestão', 'Engenharia'].map(s => <option key={s} value={s}>{s === 'Operação' ? 'Produção' : s}</option>)}</select></div>
           </div>
           <div className="flex gap-4 pt-6"><button onClick={() => setIsModalOpen(false)} className="flex-1 py-4 text-white/40 font-bold uppercase text-[10px] tracking-widest">Cancelar</button><button onClick={handleSaveMember} className="flex-1 py-4 bg-blue-600 text-white font-black rounded-2xl shadow-lg shadow-blue-600/20 uppercase text-[10px] tracking-widest hover:bg-blue-500 transition-all">Salvar Registro</button></div>
        </div>
      </Modal>

      <Modal isOpen={isTeamModalOpen} onClose={() => setIsTeamModalOpen(false)} title="Nova Equipe">
         <div className="space-y-4">
            <input placeholder="Nome da Equipe (Ex: Britagem, Forno...)" value={newTeamName} onChange={e => setNewTeamName(e.target.value)} className="w-full bg-black/40 border border-white/5 p-4 rounded-2xl text-white outline-none font-bold" />
            <select value={newTeamSetor} onChange={e => setNewTeamSetor(e.target.value)} className="w-full bg-black/40 border border-white/5 p-4 rounded-2xl text-white outline-none font-bold"><option value="">Vincular ao Setor...</option>{['Operação', 'Laboratório', 'Carregamento', 'Manutenção', 'Gestão', 'Engenharia'].map(s => <option key={s} value={s}>{s === 'Operação' ? 'Produção' : s}</option>)}</select>
            <button onClick={() => { if(newTeamName && newTeamSetor) createTeam(newTeamName, selectedShift.name.replace('Turno ', ''), newTeamSetor).then(() => { setIsTeamModalOpen(false); loadData(); setNewTeamName(''); }); }} className="w-full py-4 bg-blue-600 text-white font-black rounded-2xl shadow-xl shadow-blue-600/20 uppercase text-xs tracking-widest mt-4">Criar Equipe</button>
         </div>
      </Modal>

      <Modal isOpen={isActionModalOpen} onClose={() => setIsActionModalOpen(false)} title={`Ação — ${selectedTeamForAction?.name}`}>
         <div className="space-y-3">
            {isAssigningAction ? <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div> : (
              availableActions.length === 0 ? <p className="text-center py-8 text-white/20 uppercase font-black text-[10px]">Nenhuma ação disponível</p> : 
              availableActions.map(a => (
                <button key={a.id} onClick={() => handleAssignAction(a.id)} className="w-full text-left bg-white/5 p-4 rounded-2xl border border-white/5 hover:border-blue-600/30 transition-all group"><h4 className="text-sm font-bold text-white group-hover:text-blue-500 transition-colors uppercase truncate">{a.what}</h4><div className="flex gap-2 mt-2"><span className="text-[9px] font-black text-white/20 uppercase tracking-widest bg-white/5 px-2 py-0.5 rounded">{a.category}</span></div></button>
              ))
            )}
         </div>
      </Modal>
    </MainLayout>
  );
}

const openEditModalPlaceholder = (member: TeamMember) => {};
