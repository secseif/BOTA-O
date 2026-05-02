export type Role = string;

export const TEAM_POSITIONS = [
  'ADMIN',
  'DIRETOR', 
  'GERENTE', 
  'SUPERVISOR', 
  'COORDENADOR', 
  'COORDENACAO',
  'ANALISTA', 
  'LIDER', 
  'OPERADOR_III', 
  'OPERADOR_II', 
  'OPERADOR_I', 
  'AUXILIAR_OPERACAO', 
  'AUXILIAR_LABORATORIO', 
  'LABORATORISTA_I', 
  'LABORATORISTA_II', 
  'LABORATORISTA_III', 
  'TECNICO_QUIMICO',
  'OPERADOR_CARREGAMENTO_I',
  'OPERADOR_CARREGAMENTO_II',
  'OPERADOR_CARREGAMENTO_III',
  'AUXILIAR_CARREGAMENTO'
] as const;

export type TeamPosition = typeof TEAM_POSITIONS[number];

export interface TeamMember {
  id: string;
  name: string;
  firstName?: string | null;
  lastName?: string | null;
  role: string; // Cargo / Função (deve corresponder ao enum do Prisma)
  setor?: string | null; // Setor
  age?: number | null;
  whatsapp?: string | null;
  email?: string | null;
  birthday?: string | null;
  admissionDate?: string | null;
  shift?: string | null;
  position?: string | null;
  teamId?: string | null;
  image?: string | null;
  isManagement?: boolean;
  badgeNumber?: string | null;
}

export const initialTeam: TeamMember[] = [
  // ADM
  { id: 'adm1', name: 'Carlos Alberto', role: 'DIRETOR', setor: 'administrativo', shift: 'ADM' },
  { id: 'adm2', name: 'Ana Paula', role: 'GERENTE', setor: 'administrativo', shift: 'ADM' },
  { id: 'adm3', name: 'Roberto Silva', role: 'SUPERVISOR', setor: 'administrativo', shift: 'ADM' },
  
  // Turno A - Produção
  { id: 'a1', name: 'Ricardo Souza', role: 'COORDENADOR', setor: 'produção', shift: 'A' },
  { id: 'a2', name: 'Marcos Oliveira', role: 'LIDER', setor: 'produção', shift: 'A' },
  { id: 'a3', name: 'João Santos', role: 'OPERADOR_III', setor: 'produção', shift: 'A' },
  { id: 'a4', name: 'Pedro Lima', role: 'OPERADOR_II', setor: 'produção', shift: 'A' },
  { id: 'a5', name: 'Lucas Ferreira', role: 'OPERADOR_I', setor: 'produção', shift: 'A' },
  { id: 'a6', name: 'Gabriel Costa', role: 'AUXILIAR_OPERACAO', setor: 'produção', shift: 'A' },

  // Turno B - Produção
  { id: 'b1', name: 'Fernando Dias', role: 'SUPERVISOR', setor: 'produção', shift: 'B' },
  { id: 'b2', name: 'André Rocha', role: 'LIDER', setor: 'produção', shift: 'B' },
  { id: 'b3', name: 'Bruno Alves', role: 'OPERADOR_III', setor: 'produção', shift: 'B' },
  { id: 'b4', name: 'Tiago Mendes', role: 'OPERADOR_II', setor: 'produção', shift: 'B' },
  { id: 'b5', name: 'Hugo Silva', role: 'OPERADOR_I', setor: 'produção', shift: 'B' },
  { id: 'b6', name: 'Igor Pereira', role: 'AUXILIAR_OPERACAO', setor: 'produção', shift: 'B' },

  // Turno C - Produção
  { id: 'c1', name: 'Sérgio Ramos', role: 'LIDER', setor: 'produção', shift: 'C' },
  { id: 'c2', name: 'Daniel Gomes', role: 'OPERADOR_III', setor: 'produção', shift: 'C' },
  { id: 'c3', name: 'Rafael Viana', role: 'OPERADOR_II', setor: 'produção', shift: 'C' },
  { id: 'c4', name: 'Vitor Hugo', role: 'OPERADOR_I', setor: 'produção', shift: 'C' },
  { id: 'c5', name: 'Samuel Lima', role: 'AUXILIAR_OPERACAO', setor: 'produção', shift: 'C' },
  
  // Laboratório
  { id: 'lab1', name: 'Camila Santos', role: 'LABORATORISTA_I', setor: 'laboratório', shift: 'LAB_A' },
  { id: 'lab2', name: 'Joana Costa', role: 'LABORATORISTA_II', setor: 'laboratório', shift: 'LAB_B' },
  { id: 'lab3', name: 'Luiz Felipe', role: 'LABORATORISTA_III', setor: 'laboratório', shift: 'LAB_C' },
  { id: 'lab4', name: 'Marcos De Jesus', role: 'AUXILIAR_LABORATORIO', setor: 'laboratório', shift: 'LAB_B' },
  { id: 'lab5', name: 'Rubens Faxo', role: 'AUXILIAR_LABORATORIO', setor: 'laboratório', shift: 'LAB_B' },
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
