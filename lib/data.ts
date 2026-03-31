export type Role = 'Operação' | 'Laboratório' | 'Carregamento' | 'Engenharia' | 'Gestão' | 'Manutenção';

export const TEAM_POSITIONS = [
  'Gerente', 'Supervisor', 'Coordenador', 'Líder', 
  'Aux. de Operação', 'Operador I', 'Operador II', 'Operador III', 
  'Aux. de Laboratório', 'Laboratorista I', 'Laboratorista II', 'Laboratorista III', 'Técnico de lab', 
  'Aux. de Carregamento', 'Carregador I', 'Carregador II', 'Carregador III', 
  'Mecânico', 'Eletricista', 'Instrumentista', 'Tec. de Automação'
] as const;

export type TeamPosition = typeof TEAM_POSITIONS[number];

export interface Team {
  id: string;
  name: string;
  sector: Role;
  coordinatorId?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  role: Role;
  position: TeamPosition | string;
  age?: number;
  whatsapp?: string;
  email?: string;
  birthday?: string;
  admissionDate?: string;
  avatarUrl?: string;
  teamId?: string;
}

export const initialTeams: Team[] = [
  { id: 't1', name: 'Equipe Industrial', sector: 'Operação', coordinatorId: 'eng1' },
  { id: 't2', name: 'Equipe Laboratório', sector: 'Laboratório', coordinatorId: 'eng1' },
  { id: 't3', name: 'Equipe Carregamento', sector: 'Carregamento', coordinatorId: 'eng1' },
];

export const initialTeam: TeamMember[] = [
  // Operação
  { 
    id: 'op1', 
    name: 'Operador 1', 
    firstName: 'Operador',
    lastName: '1',
    role: 'Operação', 
    position: 'Operador I',
    age: 28,
    whatsapp: '11999999999',
    email: 'op1@botacao.com',
    birthday: '1995-05-15',
    admissionDate: '2022-01-10',
    teamId: 't1'
  },
  { 
    id: 'op2', 
    name: 'Operador 2', 
    firstName: 'Operador',
    lastName: '2',
    role: 'Operação', 
    position: 'Operador II',
    age: 32,
    whatsapp: '11988888888',
    email: 'op2@botacao.com',
    birthday: '1991-08-20',
    admissionDate: '2021-03-15',
    teamId: 't1'
  },
  { 
    id: 'op3', 
    name: 'Operador 3', 
    firstName: 'Operador',
    lastName: '3',
    role: 'Operação', 
    position: 'Operador III',
    age: 35,
    whatsapp: '11977777777',
    email: 'op3@botacao.com',
    birthday: '1988-12-10',
    admissionDate: '2020-06-01',
    teamId: 't1'
  },
  { 
    id: 'op-aux', 
    name: 'Auxiliar de Operações', 
    firstName: 'Auxiliar',
    lastName: 'de Operações',
    role: 'Operação', 
    position: 'Aux. de Operação',
    age: 24,
    whatsapp: '11966666666',
    email: 'opaux@botacao.com',
    birthday: '1999-02-28',
    admissionDate: '2023-05-20',
    teamId: 't1'
  },
  
  // Laboratório
  { 
    id: 'lab1', 
    name: 'Técnico de Laboratório 1', 
    firstName: 'Técnico',
    lastName: 'de Laboratório 1',
    role: 'Laboratório', 
    position: 'Laboratorista I',
    age: 30,
    whatsapp: '11955555555',
    email: 'lab1@botacao.com',
    birthday: '1993-07-12',
    admissionDate: '2021-11-05',
    teamId: 't2'
  },
  
  // Engenharia / Gestão
  { 
    id: 'eng1', 
    name: 'Eng. Marcos', 
    firstName: 'Marcos',
    lastName: 'Engenheiro',
    role: 'Engenharia', 
    position: 'Gerente',
    age: 45,
    whatsapp: '11944444444',
    email: 'marcos@botacao.com',
    birthday: '1978-03-24',
    admissionDate: '2015-01-01',
    teamId: 't1'
  },
];

export interface ActionPlan {
  id: string;
  what: string;
  why: string;
  where: string;
  when: string;
  who: string;
  category: string;
  participants: string[];
  how: string;
  priority: 'BAIXO' | 'MÉDIO' | 'URGENTE';
  status: 'ABERTA' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'ATRASADA';
  attachments?: string[];
  organizationId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export const initialPlans: ActionPlan[] = [
  { 
    id: '1', 
    what: 'beber cerveja', 
    category: 'Plano Social Interno',
    why: 'Comemoração de metas batidas', 
    where: 'Buteco da Esquina', 
    when: '2026-03-24', 
    who: 'Eng. Marcos', 
    participants: ['op1', 'op2', 'op3'], 
    how: 'Reunião informal pós-expediente', 
    priority: 'URGENTE', 
    status: 'ABERTA' 
  },
  { 
    id: '2', 
    what: 'Limpar reator 163-v2', 
    category: 'Manutenção Preventiva',
    why: 'Manutenção preventiva semestral', 
    where: 'Área de Reatores', 
    when: '2026-03-15', 
    who: 'Eng. Marcos', 
    participants: ['op-aux', 'lab1'], 
    how: 'Procedimento padrão de limpeza química', 
    priority: 'URGENTE', 
    status: 'CONCLUIDA' 
  },
  { 
    id: '3', 
    what: 'Limpar reator 163-v1', 
    category: 'Manutenção Preventiva',
    why: 'Manutenção preventiva semestral', 
    where: 'Área de Reatores', 
    when: '2026-03-31', 
    who: 'Eng. Marcos', 
    participants: ['op-aux', 'lab2'], 
    how: 'Procedimento padrão de limpeza química', 
    priority: 'MÉDIO', 
    status: 'CONCLUIDA' 
  },
];
