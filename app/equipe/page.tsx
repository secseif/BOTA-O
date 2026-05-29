'use client';

import { useState, useEffect } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Modal } from '@/components/Modal';
import { 
  Plus, 
  Search, 
  UserPlus, 
  Trash2, 
  Edit2, 
  Users,
  Briefcase,
  Tag,
  Phone,
  Mail,
  Calendar,
  User,
  UserCheck,
  UserMinus,
  LayoutGrid,
  ListFilter,
  ArrowRight,
  Loader2,
  Camera,
  Upload,
  ChevronLeft,
  Lock,
  ShieldCheck
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TeamMember, Role, TEAM_POSITIONS } from '@/lib/data';
import { FormattedDate } from '@/components/FormattedDate';
import { getTeamStats } from '@/app/actions/stats';
import { getAllTeamMembers, upsertTeamMember, deleteTeamMember } from '@/app/actions/users';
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
  const [teamStats, setTeamStats] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [selectedShift, setSelectedShift] = useState<any | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeShift, setActiveShift] = useState<string>('A');
  const [activeSector, setActiveSector] = useState<string>('Todos');
  const [view, setView] = useState<'shifts' | 'directory'>('shifts');
  const [isUrlLoaded, setIsUrlLoaded] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const search_q = params.get('q');
      const shift_q = params.get('shift');
      const sector_q = params.get('sector');
      const view_q = params.get('view');

      if (search_q !== null) setSearchTerm(search_q);
      if (shift_q !== null) setActiveShift(shift_q);
      if (sector_q !== null) setActiveSector(sector_q);
      if (view_q === 'shifts' || view_q === 'directory') setView(view_q);
    }
    setIsUrlLoaded(true);
  }, []);

  useEffect(() => {
    if (!isUrlLoaded) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams();
      if (searchTerm) params.set('q', searchTerm);
      if (activeShift && activeShift !== 'A') params.set('shift', activeShift);
      if (activeSector && activeSector !== 'Todos') params.set('sector', activeSector);
      if (view && view !== 'shifts') params.set('view', view);

      const qs = params.toString();
      const newUrl = window.location.pathname + (qs ? `?${qs}` : '');
      window.history.replaceState({ ...window.history.state, as: newUrl, url: newUrl }, '', newUrl);
    }
  }, [searchTerm, activeShift, activeSector, view, isUrlLoaded]);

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
  const [actionSearchQuery, setActionSearchQuery] = useState('');
  const [formData, setFormData] = useState<Partial<TeamMember>>({
    firstName: '',
    lastName: '',
    name: '',
    badgeNumber: '',
    isManagement: false,
    role: 'Operador I',
    setor: 'Operação',
    age: undefined,
    whatsapp: '',
    email: '',
    birthday: '',
    admissionDate: '',
    image: '',
    area: '',
    shift: ''
  });

  const isGlobalManagement = (user: any) => {
    if (!user) return false;
    const globalRoles = ['GERENTE', 'DIRETOR', 'COORDENADOR', 'COORDENACAO', 'SUPERVISOR', 'ANALISTA'];
    const role = (user.role || '').toUpperCase();
    return globalRoles.includes(role);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const loggedBadgeUser = await getLoggedBadgeUser();
      console.log('Logged Badge User:', loggedBadgeUser);
      setBadgeUser(loggedBadgeUser);

      const [members, orgTeams, allShifts] = await Promise.all([
        getOrganizationUsers().catch(err => { console.error('Users error:', err); return []; }),
        getTeamsWithMembers().catch(err => { console.error('Teams error:', err); return []; }),
        getShifts().catch(err => { console.error('Shifts error:', err); return []; })
      ]);
      
      setTeam(members);
      setTeams(orgTeams);
      setShifts(allShifts);

      if (!loggedBadgeUser) {
        try {
          const res = await fetch('/api/auth/session');
          if (res.ok) {
            const session = await res.json();
            if (session?.user) {
              const current = members.find(m => m.id === session.user.id);
              setCurrentUser(current);
            }
          }
        } catch (sErr) {
          console.warn('Session check failed');
        }
      } else {
        setCurrentUser(loggedBadgeUser);
        setBadgeUser(loggedBadgeUser);
        
        if (!isGlobalManagement(loggedBadgeUser) && loggedBadgeUser.shift) {
          const userShift = allShifts.find(s => s.name.replace('Turno ', '').trim().toUpperCase() === loggedBadgeUser.shift.trim().toUpperCase());
          if (userShift) {
            setSelectedShift(userShift);
          }
        }
      }

      getTeamStats()
        .then(stats => setTeamStats(stats))
        .catch(err => console.warn('Could not load stats:', err));

    } catch (error) {
      console.error('Error loading team data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingMember(null);
    setFormData({
      firstName: '',
      lastName: '',
      name: '',
      badgeNumber: '',
      isManagement: false,
      role: 'Operador I',
      setor: 'Operação',
      age: undefined,
      whatsapp: '',
      email: '',
      birthday: '',
      admissionDate: '',
      image: '',
      area: '',
      shift: selectedShift?.name.replace('Turno ', '') || 'A'
    });
    setIsModalOpen(true);
  };

  const openEditModal = (member: any) => {
    setEditingMember(member);
    setFormData({
      firstName: member.firstName || '',
      lastName: member.lastName || '',
      name: member.name || '',
      badgeNumber: member.badgeNumber || '',
      isManagement: member.isManagement || false,
      role: member.role || 'Operador I',
      setor: member.setor || 'Operação',
      age: member.age,
      whatsapp: member.whatsapp || '',
      email: member.email || '',
      birthday: member.birthday || '',
      admissionDate: member.admissionDate || '',
      image: member.image || '',
      area: member.area || '',
      shift: member.shift || 'A'
    });
    setIsModalOpen(true);
  };

  const handleSaveMember = async () => {
    try {
      await upsertTeamMember({
        id: editingMember?.id,
        ...formData
      });
      setIsModalOpen(false);
      loadData();
    } catch (error) {
      console.error('Error saving member:', error);
    }
  };

  const handleDeleteMember = async (id: string) => {
    if (confirm('Tem certeza que deseja excluir este membro?')) {
      try {
        await deleteTeamMember(id);
        loadData();
      } catch (error) {
        console.error('Error deleting member:', error);
      }
    }
  };

  const handleCreateTeam = async () => {
    if (!newTeamName || !selectedShift) return;
    try {
      await createTeam(newTeamName, selectedShift.name.replace('Turno ', ''), newTeamSetor);
      setNewTeamName('');
      setNewTeamSetor('');
      setIsTeamModalOpen(false);
      loadData();
    } catch (error) {
      console.error('Error creating team:', error);
    }
  };

  const handleOpenActionModal = async (team: any) => {
    setSelectedTeamForAction(team);
    setActionSearchQuery('');
    setIsActionModalOpen(true);
    setIsAssigningAction(true);
    try {
      const actions = await getAvailableActions();
      setAvailableActions(actions);
    } catch (error) {
      console.error('Error loading available actions:', error);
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

  const handleRemoveAction = async (actionId: string) => {
    if (!confirm('Deseja desvincular esta ação da equipe?')) return;
    try {
      await assignActionToTeam(actionId, null);
      loadData();
    } catch (error) {
      console.error('Error removing action:', error);
    }
  };

  const handleAssignToTeam = async (userId: string, teamId: string | null) => {
    try {
      await assignUserToTeam(userId, teamId);
      loadData();
    } catch (error) {
      console.error('Error assigning user:', error);
    }
  };

  const handleAssignShift = async (userId: string, shiftName: string | null) => {
    try {
      await upsertTeamMember({ id: userId, shift: shiftName });
      loadData();
      if (selectedUser?.id === userId) {
        setSelectedUser(prev => prev ? { ...prev, shift: shiftName } : null);
      }
    } catch (error) {
      console.error('Error assigning shift:', error);
    }
  };

  const handleShiftImageUpload = async (shiftId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      try {
        await updateShiftImage(shiftId, base64String);
        loadData();
      } catch (error) {
        console.error('Error uploading shift image:', error);
      }
    };
    reader.readAsDataURL(file);
  };

  const unassignedUsers = team.filter(m => !m.teamId);

  const filteredUnassigned = unassignedUsers.filter(m => {
    const matchesSearch = (m.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.role && m.role.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (m.setor && m.setor.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesSector = activeSector === 'Todos' || m.setor === activeSector;
    const matchesShift = selectedShift && m.shift === selectedShift.name.replace('Turno ', '');
    return matchesSearch && matchesSector && matchesShift;
  });

  const filteredTeams = teams.filter(t => {
    const matchesSector = activeSector === 'Todos' || t.setor === activeSector;
    const matchesShift = selectedShift && t.shift === selectedShift.name.replace('Turno ', '');
    return matchesSector && matchesShift;
  });

  const canAccessShift = (shiftName: string) => {
    if (!badgeUser) return true;
    const globalRoles = ['GERENTE', 'DIRETOR', 'COORDENADOR', 'COORDENACAO', 'SUPERVISOR', 'ANALISTA'];
    const userRole = badgeUser.role?.toUpperCase();
    if (globalRoles.includes(userRole)) return true;
    const userShift = badgeUser.shift;
    const targetShift = (shiftName || '').toString().toUpperCase().replace(/TURNO/g, '').replace(/\s+/g, '').trim();
    const currentUserShift = (userShift || '').toString().toUpperCase().replace(/TURNO/g, '').replace(/\s+/g, '').trim();
    if (!currentUserShift) return false;
    return currentUserShift === targetShift;
  };

  const handleLogout = async () => {
    try {
      await logoutBadge();
      window.location.href = '/login-cracha';
    } catch (error) {
      console.error('Logout error:', error);
      window.location.href = '/login-cracha';
    }
  };

  if (!selectedShift && !isLoading) {
    return (
      <MainLayout>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <div className="flex items-center gap-4 mb-4">
              <h2 className="text-[3.5rem] font-black tracking-tighter text-on-surface leading-none uppercase italic">Gestão de Equipes</h2>
              {badgeUser && (
                <div className="flex items-center gap-3 bg-blue-600/10 border border-blue-600/20 px-4 py-2 rounded-2xl">
                  <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest leading-none mb-1">{badgeUser.name}</span>
                    <span className="text-[8px] font-bold text-white/40 uppercase tracking-tighter">
                      {badgeUser.role} {badgeUser.role === 'LIDER' ? `— TURNO ${badgeUser.shift}` : '— ACESSO GLOBAL'}
                    </span>
                  </div>
                  <button 
                    onClick={handleLogout}
                    className="ml-4 px-3 py-1 bg-error/10 hover:bg-error/20 text-error text-[9px] font-black uppercase rounded-lg transition-all border border-error/20"
                  >
                    Sair
                  </button>
                </div>
              )}
            </div>
            <div className="flex gap-4">
              <button 
                onClick={() => setView('shifts')}
                className={cn(
                  "px-6 py-2 rounded-xl font-bold text-sm transition-all uppercase tracking-widest",
                  view === 'shifts' ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20" : "bg-white/5 text-white/40 hover:text-white border border-white/10"
                )}
              >
                Turnos
              </button>
              <button 
                onClick={() => setView('directory')}
                className={cn(
                  "px-6 py-2 rounded-xl font-bold text-sm transition-all uppercase tracking-widest",
                  view === 'directory' ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20" : "bg-white/5 text-white/40 hover:text-white border border-white/10"
                )}
              >
                Diretório de Usuários
              </button>
            </div>
          </div>
          {view === 'directory' && (
            <div className="relative w-full md:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
              <input 
                type="text" 
                placeholder="Pesquisar usuários..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-black/40 border border-white/5 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-white/20 focus:ring-1 focus:ring-blue-600/30 outline-none"
              />
            </div>
          )}
        </div>

        {view === 'shifts' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {shifts.map((shift) => (
              <div 
                key={shift.id}
                className="group relative bg-[#0f1115] rounded-[2.5rem] border border-white/5 p-8 hover:border-blue-600/30 transition-all duration-500 overflow-hidden"
              >
                <div className="relative z-10 flex flex-col items-center text-center">
                  <div className="relative w-32 h-32 mb-8 group/img">
                    <div className="absolute inset-0 bg-blue-600/20 blur-3xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                    <div className="relative w-full h-full rounded-[2rem] overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center text-blue-500 font-black text-4xl shadow-2xl">
                      {shift.image ? (
                        <Image 
                          src={shift.image} 
                          alt={shift.name} 
                          width={128}
                          height={128}
                          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        shift.name.split(' ').pop()?.charAt(0)
                      )}
                      <label className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover/img:opacity-100 transition-all cursor-pointer backdrop-blur-sm">
                        <Camera className="w-8 h-8 text-white" />
                        <input 
                          type="file" 
                          className="hidden" 
                          accept="image/*"
                          onChange={(e) => handleShiftImageUpload(shift.id, e)}
                        />
                      </label>
                    </div>
                  </div>

                  <h3 className="text-2xl font-black text-white uppercase tracking-tighter mb-6 group-hover:text-blue-500 transition-colors">
                    {shift.name}
                  </h3>

                  {canAccessShift(shift.name) ? (
                    <button 
                      onClick={() => setSelectedShift(shift)}
                      className="w-full bg-blue-600/10 hover:bg-blue-600 text-blue-500 hover:text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs transition-all duration-300 border border-blue-600/20 hover:border-blue-500 hover:shadow-lg hover:shadow-blue-600/20 active:scale-95"
                    >
                      Acessar Turno
                    </button>
                  ) : (
                    <div className="w-full bg-black/40 text-white/10 py-4 rounded-2xl font-black uppercase tracking-widest text-[9px] border border-white/5 flex flex-col items-center justify-center gap-1 cursor-not-allowed group-hover:border-error/20 transition-all">
                      <Lock className="w-3 h-3 mb-1" />
                      <span>Acesso Restrito</span>
                      <span className="text-[7px] opacity-50">Líder do Turno {badgeUser?.shift}</span>
                    </div>
                  )}
                </div>
                <div className="absolute -right-12 -bottom-12 w-48 h-48 bg-blue-600/5 rounded-full blur-3xl group-hover:bg-blue-600/10 transition-all duration-500"></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex gap-2 overflow-x-auto pb-4 no-scrollbar">
              {['Todos', 'Operação', 'Laboratório', 'Carregamento', 'Manutenção', 'Engenharia', 'Gestão'].map((sector) => (
                <button
                  key={sector}
                  onClick={() => setActiveSector(sector)}
                  className={cn(
                    "px-6 py-2.5 rounded-xl font-bold text-xs transition-all whitespace-nowrap uppercase tracking-widest border",
                    activeSector === sector 
                      ? "bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/20" 
                      : "bg-white/5 border-white/10 text-white/40 hover:text-white hover:border-white/20"
                  )}
                >
                  {sector}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {team.filter(u => {
                const matchesSearch = (u.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                  (u.email || '').toLowerCase().includes(searchTerm.toLowerCase());
                const matchesSector = activeSector === 'Todos' || u.setor === activeSector;
                const isGlobal = isGlobalManagement(badgeUser);
                const matchesShift = isGlobal || !badgeUser?.shift || u.shift === badgeUser.shift;
                return matchesSearch && matchesSector && matchesShift;
              }).map((user) => (
                <div 
                  key={user.id}
                  onClick={() => setSelectedUser(user)}
                  className="bg-[#0f1115] rounded-3xl border border-white/5 p-6 hover:border-blue-600/30 transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-4 mb-4">
                    <div className="relative w-14 h-14 rounded-2xl overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center text-blue-500 font-bold text-xl">
                      {user.image ? (
                        <Image 
                          src={user.image} 
                          alt={user.name || ''} 
                          width={56}
                          height={56}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (user.name || 'U').charAt(0)
                      )}
                      <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-[#0f1115] rounded-full shadow-lg"></div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-white font-black uppercase tracking-tighter truncate">{user.name}</h4>
                      <p className="text-white/40 text-[10px] font-bold uppercase tracking-widest truncate">{user.role}</p>
                    </div>
                    <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={(e) => { e.stopPropagation(); openEditModal(user); }}
                        className="p-2 hover:bg-blue-600/20 rounded-lg text-blue-500 transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); handleDeleteMember(user.id); }}
                        className="p-2 hover:bg-error/20 rounded-lg text-error transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[10px] text-white/30 font-bold uppercase">
                      <LayoutGrid className="w-3 h-3" />
                      Turno: <span className={cn(user.shift ? "text-blue-500" : "text-error")}>
                        {user.shift ? `Turno ${user.shift}` : 'Não Atribuído'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-white/30 font-bold uppercase">
                      <ShieldCheck className="w-3 h-3" />
                      Área: <span className="text-primary">{user.area || 'N/D'}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-white/30 font-bold uppercase">
                      <Briefcase className="w-3 h-3" />
                      Setor: <span className="text-white/60">{user.setor || 'Não Definido'}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* User Details Modal */}
        <Modal 
          isOpen={!!selectedUser} 
          onClose={() => setSelectedUser(null)} 
          title="Detalhes do Colaborador"
        >
          {selectedUser && (
            <div className="space-y-8">
              <div className="flex items-center gap-6">
                <div className="relative w-24 h-24 rounded-3xl overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center text-blue-500 font-black text-3xl">
                  {selectedUser.image ? (
                    <Image 
                      src={selectedUser.image} 
                      alt={selectedUser.name || ''} 
                      width={96}
                      height={96}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    (selectedUser.name || 'U').charAt(0)
                  )}
                  <div className="absolute bottom-1 right-1 w-5 h-5 bg-green-500 border-4 border-[#1a1c20] rounded-full"></div>
                </div>
                <div>
                  <h3 className="text-2xl font-black text-white uppercase tracking-tighter leading-none mb-2">{selectedUser.name}</h3>
                  <p className="text-blue-500 font-bold uppercase tracking-widest text-xs">{selectedUser.role}</p>
                  <div className="flex items-center gap-2 mt-2 text-green-500 text-[10px] font-black uppercase">
                    <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div>
                    Online Agora
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">E-mail</p>
                  <p className="text-sm font-bold text-white truncate">{selectedUser.email}</p>
                </div>
                <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">WhatsApp</p>
                  <p className="text-sm font-bold text-white">{selectedUser.whatsapp || 'Não informado'}</p>
                </div>
                <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Setor</p>
                  <p className="text-sm font-bold text-white">{selectedUser.setor || 'Não definido'}</p>
                </div>
                <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Área Estratégica</p>
                  <p className="text-sm font-bold text-primary">{selectedUser.area || 'Não definida'}</p>
                </div>
                <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-1">Status do Turno</p>
                  <p className={cn("text-sm font-bold", selectedUser.shift ? "text-blue-500" : "text-error")}>
                    {selectedUser.shift ? `Turno ${selectedUser.shift}` : 'Turno Não Atribuído'}
                  </p>
                </div>
              </div>

              {currentUser && ['LIDER', 'SUPERVISOR', 'ANALISTA', 'COORDENADOR', 'GERENTE', 'DIRETOR'].includes(currentUser.role) && (
                <div className="pt-6 border-t border-white/5">
                  <h4 className="text-xs font-black text-white/40 uppercase tracking-widest mb-4">Atribuir / Mudar Turno</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {['A', 'B', 'C', 'ADM'].map((s) => (
                      <button
                        key={s}
                        onClick={() => handleAssignShift(selectedUser.id, s)}
                        className={cn(
                          "py-3 rounded-xl font-black text-xs transition-all border",
                          selectedUser.shift === s 
                            ? "bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/20" 
                            : "bg-white/5 border-white/10 text-white/40 hover:text-white hover:border-white/20"
                        )}
                      >
                        Turno {s}
                      </button>
                    ))}
                    <button
                      onClick={() => handleAssignShift(selectedUser.id, null)}
                      className={cn(
                        "py-3 rounded-xl font-black text-xs transition-all border col-span-full",
                        !selectedUser.shift 
                          ? "bg-error/20 border-error/30 text-error shadow-lg shadow-error/10" 
                          : "bg-white/5 border-white/10 text-white/40 hover:text-error hover:border-error/20"
                      )}
                    >
                      Remover Turno
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-4 flex justify-end">
                <button 
                  onClick={() => setSelectedUser(null)}
                  className="px-8 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </Modal>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <button 
            onClick={() => setSelectedShift(null)}
            className="flex items-center gap-2 text-blue-500 font-bold text-xs uppercase tracking-widest mb-4 hover:gap-3 transition-all"
          >
            <ChevronLeft className="w-4 h-4" />
            Voltar para Turnos
          </button>
          <h2 className="text-[2.75rem] font-extrabold tracking-tight text-on-surface leading-none mb-2">
            Gestão de Equipe <span className="text-blue-500 italic">— {selectedShift?.name}</span>
          </h2>
          <p className="text-on-surface-variant text-sm max-w-2xl font-medium opacity-80">Gerencie as equipes e atribua usuários conforme a organização e setor.</p>
        </div>
        <div className="flex gap-4">
          <button 
            onClick={() => setIsTeamModalOpen(true)}
            className="bg-white/5 text-white px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 hover:bg-white/10 transition-all border border-white/10"
          >
            <Users className="w-5 h-5" />
            Criar Equipe
          </button>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="bg-blue-600 text-white px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 shadow-lg shadow-blue-600/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            <UserPlus className="w-5 h-5" />
            Cadastrar Membro
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar: Unassigned Users */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-[#0f1115] rounded-3xl border border-white/5 p-6 h-full min-h-[600px]">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-black text-white uppercase tracking-tighter flex items-center gap-2">
                <UserMinus className="w-5 h-5 text-blue-500" />
                Sem Equipe
              </h3>
              <span className="bg-blue-500/10 text-blue-500 text-[10px] font-black px-2 py-1 rounded-full">
                {unassignedUsers.length}
              </span>
            </div>

            <div className="flex flex-col md:flex-row gap-4 mb-6">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                <input 
                  type="text" 
                  placeholder="Filtrar usuários..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-black/40 border border-white/5 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-white/20 focus:ring-1 focus:ring-blue-600/30 outline-none"
                />
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0 no-scrollbar">
                {['Todos', 'Operação', 'Laboratório', 'Carregamento', 'Manutenção', 'Engenharia', 'Gestão'].map((sector) => (
                  <button
                    key={sector}
                    onClick={() => setActiveSector(sector)}
                    className={cn(
                      "px-4 py-2.5 rounded-xl font-bold text-xs transition-all whitespace-nowrap",
                      activeSector === sector 
                        ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20" 
                        : "bg-black/40 text-white/40 hover:text-white border border-white/5"
                    )}
                  >
                    {sector}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-white/10">
              {filteredUnassigned.length === 0 ? (
                <div className="text-center py-10 opacity-30">
                  <User className="w-10 h-10 mx-auto mb-2" />
                  <p className="text-xs font-bold">Nenhum usuário disponível</p>
                </div>
              ) : (
                filteredUnassigned.map((member) => (
                  <div key={member.id} className="bg-white/5 p-3 rounded-2xl border border-white/5 hover:border-blue-600/20 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-white/5 flex items-center justify-center text-blue-500 font-bold border border-white/10 shrink-0">
                        {member.image ? (
                          <Image 
                            src={member.image} 
                            alt={member.name || ''} 
                            width={40}
                            height={40}
                            className="w-full h-full object-cover" 
                            referrerPolicy="no-referrer" 
                          />
                        ) : (
                          (member.name || 'U').charAt(0)
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-bold text-white truncate">{member.name}</h4>
                        <p className="text-[10px] text-white/40 font-bold uppercase tracking-tighter">{member.role} • {member.setor}</p>
                      </div>
                    </div>
                    <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between">
                      <span className="text-[9px] font-bold text-white/20 uppercase">Mover para:</span>
                      <select 
                        onChange={(e) => handleAssignToTeam(member.id, e.target.value)}
                        className="bg-black/40 border border-white/10 rounded-lg text-[10px] text-white/60 px-2 py-1 outline-none focus:ring-1 focus:ring-blue-500"
                        defaultValue=""
                      >
                        <option value="" disabled>Selecionar Equipe</option>
                        {teams.map(t => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Main: Teams List */}
        <div className="lg:col-span-8 space-y-8">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
            </div>
          ) : teams.length === 0 ? (
            <div className="bg-[#0f1115] rounded-3xl border border-white/5 p-12 text-center">
              <Users className="w-16 h-16 text-white/10 mx-auto mb-4" />
              <h3 className="text-xl font-black text-white mb-2">Nenhuma equipe criada</h3>
              <p className="text-white/40 text-sm mb-6">Crie sua primeira equipe para começar a organizar seus usuários.</p>
              <button 
                onClick={() => setIsTeamModalOpen(true)}
                className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:scale-105 transition-all"
              >
                Criar Nova Equipe
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredTeams.map((team) => (
                <div key={team.id} className="bg-[#0f1115] rounded-3xl border border-white/5 p-6 hover:border-blue-600/20 transition-all flex flex-col">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h3 className="text-xl font-black text-white uppercase tracking-tighter">{team.name}</h3>
                      <span className="text-[10px] font-bold text-blue-500 uppercase tracking-widest">{team.setor || 'Geral'}</span>
                    </div>
                    <button 
                      className="p-2 hover:bg-white/5 rounded-xl text-white/20 hover:text-error transition-colors"
                      title="Excluir Equipe"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-3 mb-6">
                    <div className="mb-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">Ações Atribuídas</span>
                        <button 
                          onClick={() => handleOpenActionModal(team)}
                          className="text-[10px] font-black text-blue-500 hover:text-blue-400 uppercase flex items-center gap-1 transition-colors"
                        >
                          <Plus className="w-3 h-3" /> Atribuir
                        </button>
                      </div>
                      <div className="space-y-2">
                        {team.actionPlans && team.actionPlans.length > 0 ? (
                          team.actionPlans.map((action: any) => (
                            <div key={action.id} className="flex items-center justify-between bg-blue-600/5 p-2 rounded-xl border border-blue-600/10 group/action">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                                <p className="text-[10px] font-bold text-blue-200 truncate">{action.what}</p>
                              </div>
                              <button 
                                onClick={() => handleRemoveAction(action.id)}
                                className="p-1 hover:bg-blue-600/20 rounded-lg text-blue-500/40 hover:text-error transition-all opacity-0 group-hover/action:opacity-100"
                                title="Remover Ação"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))
                        ) : (
                          <p className="text-[9px] text-white/10 font-bold uppercase italic text-center py-2 border border-dashed border-white/5 rounded-xl">Nenhuma ação vinculada</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">Membros</span>
                      {team.members.length === 0 ? (
                        <div className="text-center py-6 border-2 border-dashed border-white/5 rounded-2xl opacity-20">
                          <p className="text-[10px] font-bold uppercase">Sem membros</p>
                        </div>
                      ) : (
                        team.members.map((member: any) => (
                          <div key={member.id} className="flex items-center justify-between bg-white/5 p-2 rounded-xl border border-white/5">
                            <div className="flex items-center gap-2">
                              <div className="relative w-8 h-8 rounded-lg overflow-hidden bg-white/5 flex items-center justify-center text-blue-500 font-bold text-xs border border-white/10 shrink-0">
                                {member.image ? (
                                  <Image 
                                    src={member.image} 
                                    alt={member.name || ''} 
                                    width={32}
                                    height={32}
                                    className="w-full h-full object-cover" 
                                    referrerPolicy="no-referrer" 
                                  />
                                ) : (
                                  (member.name || 'U').charAt(0)
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">{member.name}</p>
                                <p className="text-[8px] text-white/40 font-bold uppercase tracking-tighter">{member.role}</p>
                              </div>
                            </div>
                            <button 
                              onClick={() => handleAssignToTeam(member.id, null)}
                              className="p-1.5 hover:bg-white/10 rounded-lg text-white/20 hover:text-blue-500 transition-all"
                              title="Remover da Equipe"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/5 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-white/20 uppercase">{team.members.length} Membros</span>
                    <button className="text-[10px] font-black text-blue-500 uppercase flex items-center gap-1 hover:gap-2 transition-all">
                      Ver Detalhes <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Team Creation Modal */}
      <Modal 
        isOpen={isTeamModalOpen} 
        onClose={() => setIsTeamModalOpen(false)} 
        title="Criar Nova Equipe"
      >
        <div className="space-y-6">
          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2">Nome da Equipe</label>
            <input 
              type="text" 
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
              placeholder="Ex: Manutenção Mecânica" 
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-white/70 mb-2">Setor (Opcional)</label>
            <input 
              type="text" 
              value={newTeamSetor}
              onChange={(e) => setNewTeamSetor(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
              placeholder="Ex: Industrial" 
            />
          </div>
          <div className="pt-4 flex justify-end gap-4">
            <button 
              onClick={() => setIsTeamModalOpen(false)}
              className="px-8 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
            >
              Cancelar
            </button>
            <button 
              onClick={handleCreateTeam}
              disabled={!newTeamName}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-blue-600/20 transition-all active:scale-95"
            >
              Criar Equipe
            </button>
          </div>
        </div>
      </Modal>

      {/* Member Creation Modal */}
      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title={editingMember ? "Editar Membro" : "Cadastrar Novo Membro"}
      >
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Número do Crachá</label>
              <input 
                type="text" 
                value={formData.badgeNumber}
                onChange={(e) => setFormData({...formData, badgeNumber: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
                placeholder="Ex: 12345" 
              />
            </div>
            <div className="flex items-center gap-4 pt-8">
              <label className="flex items-center gap-3 cursor-pointer group">
                <div className="relative">
                  <input 
                    type="checkbox" 
                    className="sr-only"
                    checked={formData.isManagement}
                    onChange={(e) => setFormData({...formData, isManagement: e.target.checked})}
                  />
                  <div className={cn(
                    "w-12 h-6 rounded-full transition-all duration-300 border border-white/10",
                    formData.isManagement ? "bg-blue-600" : "bg-white/5"
                  )}></div>
                  <div className={cn(
                    "absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-all duration-300 shadow-lg",
                    formData.isManagement ? "translate-x-6" : "translate-x-0"
                  )}></div>
                </div>
                <span className="text-sm font-bold text-white/70 group-hover:text-white transition-colors uppercase tracking-widest">Faz parte da Gestão?</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Nome</label>
              <input 
                type="text" 
                value={formData.firstName}
                onChange={(e) => setFormData({...formData, firstName: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
                placeholder="Ex: João" 
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Sobrenome</label>
              <input 
                type="text" 
                value={formData.lastName}
                onChange={(e) => setFormData({...formData, lastName: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
                placeholder="Ex: Silva" 
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Cargo / Função</label>
              <select 
                value={formData.role}
                onChange={(e) => setFormData({...formData, role: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none appearance-none"
              >
                <option value="" className="bg-[#0f1115]">Selecione um cargo</option>
                {TEAM_POSITIONS.map(pos => (
                  <option key={pos} value={pos} className="bg-[#0f1115]">{pos}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Setor</label>
              <select 
                value={formData.setor}
                onChange={(e) => setFormData({...formData, setor: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none appearance-none"
              >
                <option value="Operação" className="bg-[#0f1115]">Operação</option>
                <option value="Laboratório" className="bg-[#0f1115]">Laboratório</option>
                <option value="Carregamento" className="bg-[#0f1115]">Carregamento</option>
                <option value="Manutenção" className="bg-[#0f1115]">Manutenção</option>
                <option value="Engenharia" className="bg-[#0f1115]">Engenharia</option>
                <option value="Gestão" className="bg-[#0f1115]">Gestão</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Área Estratégica</label>
              <select 
                value={formData.area}
                onChange={(e) => setFormData({...formData, area: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none appearance-none"
              >
                <option value="" className="bg-[#0f1115]">Selecionar Área</option>
                <option value="BIO" className="bg-[#0f1115]">BIO</option>
                <option value="INDUSTRIA" className="bg-[#0f1115]">INDÚSTRIA</option>
                <option value="TODOS" className="bg-[#0f1115]">TODOS</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Turno</label>
              <select 
                value={formData.shift}
                onChange={(e) => setFormData({...formData, shift: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none appearance-none"
              >
                <option value="A" className="bg-[#0f1115]">Turno A</option>
                <option value="B" className="bg-[#0f1115]">Turno B</option>
                <option value="C" className="bg-[#0f1115]">Turno C</option>
                <option value="ADM" className="bg-[#0f1115]">ADM</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Data de Nascimento</label>
              <input 
                type="date" 
                value={formData.birthday}
                onChange={(e) => setFormData({...formData, birthday: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">WhatsApp</label>
              <input 
                type="text" 
                value={formData.whatsapp}
                onChange={(e) => setFormData({...formData, whatsapp: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
                placeholder="Ex: 11999999999" 
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">E-mail</label>
              <input 
                type="email" 
                value={formData.email}
                onChange={(e) => setFormData({...formData, email: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
                placeholder="Ex: joao@empresa.com" 
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">URL da Foto de Perfil</label>
              <input 
                type="text" 
                value={formData.image || ''}
                onChange={(e) => setFormData({...formData, image: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
                placeholder="https://exemplo.com/foto.jpg" 
              />
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-4">
            <button 
              onClick={() => setIsModalOpen(false)}
              className="px-8 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
            >
              Cancelar
            </button>
            <button 
              onClick={handleSaveMember}
              className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-blue-600/20 transition-all active:scale-95"
            >
              {editingMember ? "Salvar Alterações" : "Salvar Membro"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Action Selection Modal */}
      <Modal 
        isOpen={isActionModalOpen} 
        onClose={() => { setIsActionModalOpen(false); setActionSearchQuery(''); }} 
        title={`Atribuir Ação — ${selectedTeamForAction?.name}`}
      >
        <div className="space-y-4">
          <p className="text-xs font-bold text-white/40 uppercase tracking-widest">
            Selecione uma ação disponível para esta equipe
          </p>

          {/* Barra de busca */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
            <input
              type="text"
              placeholder="Buscar por título ou código..."
              value={actionSearchQuery}
              onChange={(e) => setActionSearchQuery(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-white/20 focus:ring-1 focus:ring-blue-600/30 outline-none"
            />
          </div>

          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-white/10">
            {isAssigningAction ? (
              <div className="flex flex-col items-center justify-center py-12 opacity-30">
                <Loader2 className="w-8 h-8 animate-spin mb-2" />
                <p className="text-[10px] font-black uppercase">Carregando ações...</p>
              </div>
            ) : (() => {
              const filtered = availableActions.filter(a =>
                (a.what || '').toLowerCase().includes(actionSearchQuery.toLowerCase()) ||
                (a.code || '').toLowerCase().includes(actionSearchQuery.toLowerCase())
              );
              return filtered.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed border-white/5 rounded-3xl opacity-20">
                  <Briefcase className="w-10 h-10 mx-auto mb-2" />
                  <p className="text-[10px] font-black uppercase">
                    {actionSearchQuery ? 'Nenhuma ação encontrada' : 'Nenhuma ação disponível'}
                  </p>
                  {!actionSearchQuery && (
                    <p className="text-[8px] mt-1">Crie novas ações no Plano 5W1H primeiro.</p>
                  )}
                </div>
              ) : (
                filtered.map((action) => (
                  <button
                    key={action.id}
                    onClick={() => handleAssignAction(action.id)}
                    className="w-full text-left bg-white/5 p-4 rounded-2xl border border-white/5 hover:border-blue-600/30 hover:bg-blue-600/5 transition-all group"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-bold text-white group-hover:text-blue-500 transition-colors truncate">
                          {action.what}
                        </h4>
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          {action.code && (
                            <span className="text-[9px] font-black text-white/30 uppercase tracking-widest bg-white/5 px-2 py-0.5 rounded-md">
                              #{action.code}
                            </span>
                          )}
                          <span className="text-[9px] font-black text-white/20 uppercase tracking-widest bg-white/5 px-2 py-0.5 rounded-md">
                            {action.category}
                          </span>
                          <span className={cn(
                            "text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md",
                            action.status === 'ABERTA'
                              ? "bg-green-500/10 text-green-400"
                              : "bg-yellow-500/10 text-yellow-400"
                          )}>
                            {action.status === 'ABERTA' ? 'Aberta' : 'Em Andamento'}
                          </span>
                          <span className={cn(
                            "text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md",
                            (action.prioritySLA || '') === 'URGENTE_24H'
                              ? "bg-error/10 text-error"
                              : "bg-blue-500/10 text-blue-500"
                          )}>
                            {(action.prioritySLA || '').replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-white/10 group-hover:text-blue-500 group-hover:translate-x-1 transition-all shrink-0 mt-1" />
                    </div>
                  </button>
                ))
              );
            })()}
          </div>

          <div className="pt-4 flex justify-end">
            <button 
              onClick={() => { setIsActionModalOpen(false); setActionSearchQuery(''); }}
              className="px-8 py-3 text-sm font-bold text-white/60 hover:text-white bg-white/5 rounded-xl transition-all"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

    </MainLayout>
  );
}

function MemberCard({ member, openEditModal, handleDeleteMember }: { 
  member: TeamMember, 
  openEditModal: (m: TeamMember) => void, 
  handleDeleteMember: (id: string) => void 
}) {
  return (
    <div className="bg-[#0f1115] p-5 rounded-2xl border border-white/5 hover:border-blue-600/30 transition-all group relative">
      <div className="flex items-start justify-between mb-4">
        <div className="relative w-16 h-16 rounded-2xl overflow-hidden bg-white/5 flex items-center justify-center text-blue-500 font-bold text-2xl border border-white/10 shrink-0">
          {member.image ? (
            <Image 
              src={member.image} 
              alt={member.name || 'Membro'} 
              width={64}
              height={64}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            (member.name || 'U').charAt(0)
          )}
        </div>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button 
            onClick={() => openEditModal(member)}
            className="p-1.5 hover:bg-white/5 rounded text-white/40 hover:text-blue-500"
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button 
            onClick={() => handleDeleteMember(member.id)}
            className="p-1.5 hover:bg-error/10 rounded text-white/40 hover:text-error"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
      <h3 className="font-bold text-white text-lg mb-1">{member.name}</h3>
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-white/40">
          <Briefcase className="w-3.5 h-3.5" />
          <span className="font-semibold text-blue-500 uppercase tracking-wider">{member.role}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-white/40">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span className="uppercase tracking-tighter text-primary font-black">{member.area || 'N/D'}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-white/40">
          <Tag className="w-3.5 h-3.5" />
          <span className="uppercase tracking-tighter text-white/60">{member.setor || 'Geral'}</span>
        </div>
        {member.whatsapp && (
          <div className="flex items-center gap-2 text-xs text-white/40">
            <Phone className="w-3.5 h-3.5" />
            <span>{member.whatsapp}</span>
          </div>
        )}
        {member.email && (
          <div className="flex items-center gap-2 text-xs text-white/40">
            <Mail className="w-3.5 h-3.5" />
            <span className="truncate">{member.email}</span>
          </div>
        )}
        {member.admissionDate && (
          <div className="flex items-center gap-2 text-xs text-white/40">
            <Calendar className="w-3.5 h-3.5" />
            <span>Adm: <FormattedDate date={member.admissionDate} /></span>
          </div>
        )}
      </div>
    </div>
  );
}
