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
  User
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { initialTeam, TeamMember, Role, TEAM_POSITIONS } from '@/lib/data';
import { FormattedDate } from '@/components/FormattedDate';
import { getTeamStats } from '@/app/actions/stats';

export default function TeamPage() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [teamStats, setTeamStats] = useState<any[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [formData, setFormData] = useState<Partial<TeamMember>>({
    firstName: '',
    lastName: '',
    name: '',
    role: 'Operação',
    position: '',
    age: undefined,
    whatsapp: '',
    email: '',
    birthday: '',
    admissionDate: ''
  });

  const calculateAge = (birthDate: string) => {
    if (!birthDate) return undefined;
    const today = new Date();
    const birth = new Date(birthDate);
    if (isNaN(birth.getTime())) return undefined;
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age;
  };

  useEffect(() => {
    const loadTeam = async () => {
      const savedTeam = localStorage.getItem('botacao_team');
      if (savedTeam) {
        setTeam(JSON.parse(savedTeam));
      } else {
        setTeam(initialTeam);
        localStorage.setItem('botacao_team', JSON.stringify(initialTeam));
      }
      
      const stats = await getTeamStats();
      setTeamStats(stats);
    };
    loadTeam();
  }, []);

  const saveTeam = (newTeam: TeamMember[]) => {
    setTeam(newTeam);
    localStorage.setItem('botacao_team', JSON.stringify(newTeam));
  };

  const openCreateModal = () => {
    setEditingMember(null);
    setFormData({
      firstName: '', lastName: '', name: '', role: 'Operação', position: '', age: undefined,
      whatsapp: '', email: '', birthday: '', admissionDate: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (member: TeamMember) => {
    setEditingMember(member);
    setFormData(member);
    setIsModalOpen(true);
  };

  const handleSaveMember = () => {
    if (!formData.firstName || !formData.lastName || !formData.position) return;
    
    const fullName = `${formData.firstName} ${formData.lastName}`;
    
    if (editingMember) {
      const updatedTeam = team.map(m => m.id === editingMember.id ? { ...editingMember, ...formData, name: fullName } as TeamMember : m);
      saveTeam(updatedTeam);
    } else {
      const member: TeamMember = {
        id: Math.random().toString(36).substr(2, 9),
        firstName: formData.firstName,
        lastName: formData.lastName,
        name: fullName,
        role: (formData.role as Role) || 'Operação',
        position: formData.position!,
        age: formData.age,
        whatsapp: formData.whatsapp,
        email: formData.email,
        birthday: formData.birthday,
        admissionDate: formData.admissionDate
      };
      saveTeam([...team, member]);
    }
    
    setIsModalOpen(false);
  };

  const handleDeleteMember = (id: string) => {
    if (confirm('Tem certeza que deseja excluir este membro?')) {
      const updatedTeam = team.filter(m => m.id !== id);
      saveTeam(updatedTeam);
    }
  };

  const filteredTeam = team.filter(m => 
    m.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    m.role.toLowerCase().includes(searchTerm.toLowerCase()) ||
    m.position.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <MainLayout>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-[2.75rem] font-extrabold tracking-tight text-on-surface leading-none mb-2">Gestão de Equipe</h2>
          <p className="text-on-surface-variant text-sm max-w-2xl font-medium opacity-80">Cadastre e gerencie os membros da equipe industrial, laboratório e carregamento.</p>
        </div>
        <button 
          onClick={openCreateModal}
          className="bg-blue-600 text-white px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 shadow-lg shadow-blue-600/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
        >
          <UserPlus className="w-5 h-5" />
          Cadastrar Membro
        </button>
      </div>

      {teamStats.length > 0 && (
        <div className="mb-8 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-widest text-white/40 px-1">Desempenho por Equipe (Concluídas)</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teamStats.filter(s => s.year > 0 || s.role === 'OPERADOR_I').map((stat, i) => (
              <div key={i} className="bg-[#0f1115] p-4 rounded-2xl border border-white/5 hover:border-blue-600/20 transition-all">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-black text-blue-500 uppercase tracking-tighter">{stat.role.replace('_', ' ')}</span>
                  <div className="flex gap-2">
                    <span className="text-[10px] font-bold text-white/20">Total Ano: {stat.year}</span>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: 'Hoje', val: stat.today },
                    { label: 'Sem', val: stat.week },
                    { label: 'Mês', val: stat.month },
                    { label: '3M', val: stat.threeMonths }
                  ].map((item, j) => (
                    <div key={j} className="flex flex-col items-center p-2 bg-white/5 rounded-xl">
                      <span className="text-[8px] font-bold text-white/40 uppercase">{item.label}</span>
                      <span className="text-sm font-black text-white">{item.val}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="relative mb-6">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/20" />
        <input 
          type="text" 
          placeholder="Buscar por nome, cargo ou setor..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-[#0f1115] border border-white/5 rounded-xl py-4 pl-12 pr-4 text-white placeholder:text-white/20 focus:ring-2 focus:ring-blue-600/30 transition-shadow outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredTeam.map((member) => (
          <div key={member.id} className="bg-[#0f1115] p-5 rounded-2xl border border-white/5 hover:border-blue-600/30 transition-all group relative">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-blue-500 font-bold text-lg">
                {member.name.charAt(0)}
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
                <span>{member.position}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-white/40">
                <Tag className="w-3.5 h-3.5" />
                <span className={cn(
                  "px-2 py-0.5 rounded-full font-bold uppercase tracking-tighter text-[9px]",
                  member.role === 'Operação' ? "bg-blue-500/10 text-blue-500" :
                  member.role === 'Laboratório' ? "bg-purple-500/10 text-purple-500" :
                  member.role === 'Carregamento' ? "bg-orange-500/10 text-orange-500" :
                  member.role === 'Engenharia' ? "bg-blue-400/10 text-blue-400" :
                  member.role === 'Gestão' ? "bg-emerald-500/10 text-emerald-500" :
                  "bg-white/5 text-white/40"
                )}>
                  {member.role}
                </span>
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
        ))}
      </div>

      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title={editingMember ? "Editar Membro" : "Cadastrar Novo Membro"}
      >
        <div className="space-y-6">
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
                value={formData.position}
                onChange={(e) => setFormData({...formData, position: e.target.value})}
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
                value={formData.role}
                onChange={(e) => setFormData({...formData, role: e.target.value as Role})}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Data de Nascimento</label>
              <input 
                type="date" 
                value={formData.birthday}
                onChange={(e) => {
                  const birthDate = e.target.value;
                  const age = calculateAge(birthDate);
                  setFormData({...formData, birthday: birthDate, age});
                }}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Idade (Automática)</label>
              <input 
                type="number" 
                value={formData.age || ''}
                readOnly
                className="w-full bg-black/10 border border-white/5 rounded-xl text-white/40 text-sm p-4 outline-none cursor-not-allowed" 
                placeholder="Calculada..." 
              />
            </div>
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
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">Data de Admissão</label>
              <input 
                type="date" 
                value={formData.admissionDate}
                onChange={(e) => setFormData({...formData, admissionDate: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl text-white text-sm p-4 focus:ring-2 focus:ring-blue-600/40 outline-none" 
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
    </MainLayout>
  );
}