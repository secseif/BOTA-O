export type Role = string;

export const TEAM_POSITIONS = [
  'DIRETOR', 'GERENTE', 'SUPERVISOR DE PRODUÇÃO DE BIODIESEL', 
  'COORDENADOR DE PRODUÇÃO DE BIODIESEL', 'ANALISTA DE PRODUÇÃO DE BIODIESEL', 
  'LÍDER DE PRODUÇÃO DE BIODIESEL', 
  'Aux. de Operação', 'Operador I', 'Operador II', 'Operador III', 
  'Aux. de Laboratório', 'Laboratorista I', 'Laboratorista II', 'Laboratorista III', 'Técnico de lab', 
  'Aux. de Carregamento', 'Carregador I', 'Carregador II', 'Carregador III', 
  'Mecânico', 'Eletricista', 'Instrumentista', 'Tec. de Automação'
] as const;

export type TeamPosition = typeof TEAM_POSITIONS[number];

export interface TeamMember {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  role: string; // Cargo / Função
  setor?: string; // Setor
  age?: number;
  whatsapp?: string;
  email?: string;
  birthday?: string;
  admissionDate?: string;
  shift?: string;
  teamId?: string | null;
  image?: string | null;
}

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
    shift: 'A',
    setor: 'Produção'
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
    shift: 'B',
    setor: 'Produção'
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
    admissionDate: '2020-06-01'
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
    admissionDate: '2023-05-20'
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
    admissionDate: '2021-11-05'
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
    shift: 'ADM',
    team: 'Engenharia',
    setor: 'Industrial'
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
  status: 'ABERTA' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'ATRASADA' | 'CANCELADA' | 'ADIADA' | 'AGUARDANDO_EQUIPE' | 'EQUIPE_INSTRUMENTACAO' | 'EQUIPE_CALDEIRARIA' | 'EQUIPE_MECANICA' | 'EQUIPE_ELETRICISTA' | 'AGUARDANDO_LIBERACAO' | 'AGUARDANDO_OS';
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
