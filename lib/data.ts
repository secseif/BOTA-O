export type Role = string;

export const TEAM_POSITIONS = [
  // Produção / Operação
  'DIRETOR', 'GERENTE', 'SUPERVISOR DE PRODUÇÃO DE BIODIESEL', 
  'COORDENADOR DE PRODUÇÃO DE BIODIESEL', 'ANALISTA DE PRODUÇÃO DE BIODIESEL', 
  'LÍDER DE PRODUÇÃO DE BIODIESEL', 
  'Auxiliar de produção', 'Operador I', 'Operador II', 'Operador III', 
  
  // Laboratório
  'Auxiliar de laboratório', 'Laboratorista I', 'Laboratorista II', 'Laboratorista III', 'Técnico_Químico',
  
  // Carregamento
  'Auxiliar de Carregamento', 'Carregador I', 'Carregador II', 'Carregador III', 
  
  // Manutenção / Automação
  'Mecânico', 'Eletricista', 'Instrumentista', 'Tec. de Automação',
  
  // Administrativo / Admin
  'ADMIN'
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
  position?: string;
  teamId?: string | null;
  image?: string | null;
}

export const initialTeam: TeamMember[] = [
  // ADM
  { id: 'adm1', name: 'Carlos Alberto', role: 'Diretoria', position: 'DIRETOR', shift: 'ADM' },
  { id: 'adm2', name: 'Ana Paula', role: 'Gerência', position: 'GERENTE', shift: 'ADM' },
  { id: 'adm3', name: 'Roberto Silva', role: 'Supervisão', position: 'SUPERVISOR', shift: 'ADM' },
  
  // Turno A
  { id: 'a1', name: 'Ricardo Souza', role: 'Coordenação', position: 'COORDENADOR', shift: 'A' },
  { id: 'a2', name: 'Marcos Oliveira', role: 'Liderança', position: 'LIDER', shift: 'A' },
  { id: 'a3', name: 'João Santos', role: 'Operação', position: 'OPERADOR III', shift: 'A' },
  { id: 'a4', name: 'Pedro Lima', role: 'Operação', position: 'OPERADOR II', shift: 'A' },
  { id: 'a5', name: 'Lucas Ferreira', role: 'Operação', position: 'OPERADOR I', shift: 'A' },
  { id: 'a6', name: 'Gabriel Costa', role: 'Operação', position: 'AUXILIAR', shift: 'A' },

  // Turno B
  { id: 'b1', name: 'Fernando Dias', role: 'Supervisão', position: 'SUPERVISOR', shift: 'B' },
  { id: 'b2', name: 'André Rocha', role: 'Liderança', position: 'LIDER', shift: 'B' },
  { id: 'b3', name: 'Bruno Alves', role: 'Operação', position: 'OPERADOR III', shift: 'B' },
  { id: 'b4', name: 'Tiago Mendes', role: 'Operação', position: 'OPERADOR II', shift: 'B' },
  { id: 'b5', name: 'Hugo Silva', role: 'Operação', position: 'OPERADOR I', shift: 'B' },
  { id: 'b6', name: 'Igor Pereira', role: 'Operação', position: 'AUXILIAR', shift: 'B' },

  // Turno C
  { id: 'c1', name: 'Sérgio Ramos', role: 'Liderança', position: 'LIDER', shift: 'C' },
  { id: 'c2', name: 'Daniel Gomes', role: 'Operação', position: 'OPERADOR III', shift: 'C' },
  { id: 'c3', name: 'Rafael Viana', role: 'Operação', position: 'OPERADOR II', shift: 'C' },
  { id: 'c4', name: 'Vitor Hugo', role: 'Operação', position: 'OPERADOR I', shift: 'C' },
  { id: 'c5', name: 'Samuel Lima', role: 'Operação', position: 'AUXILIAR', shift: 'C' },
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
  status: 'EM_ANDAMENTO' | 'CONCLUIDA' | 'ATRASADA' | 'CANCELADA';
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
    status: 'EM_ANDAMENTO' 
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
