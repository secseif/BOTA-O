export type Role = 
  | 'GERENTE' 
  | 'SUPERVISOR' 
  | 'COORDENADOR' 
  | 'COORDENACAO' 
  | 'LIDER' 
  | 'ANALISTA' 
  | 'DIRETOR' 
  | 'OPERADOR_I' 
  | 'OPERADOR_II' 
  | 'OPERADOR_III' 
  | 'AUXILIAR_OPERACAO'
  | 'AUXILIAR_LABORATORIO'
  | 'LABORATORISTA_I'
  | 'LABORATORISTA_II'
  | 'LABORATORISTA_III'
  | 'TECNICO_QUIMICO'
  | 'ADMIN';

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
