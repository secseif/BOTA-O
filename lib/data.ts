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
  id?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  badgeNumber?: string;
  isManagement?: boolean;
  role?: string;
  setor?: string;
  age?: number;
  whatsapp?: string;
  email?: string;
  birthday?: string;
  admissionDate?: string;
  image?: string;
  shift?: string;
  teamId?: string | null;
}

export const TEAM_POSITIONS = [
  'OPERADOR_I',
  'OPERADOR_II',
  'OPERADOR_III',
  'AUXILIAR_OPERACAO',
  'AUXILIAR_LABORATORIO',
  'LABORATORISTA_I',
  'LABORATORISTA_II',
  'LABORATORISTA_III',
  'TECNICO_QUIMICO',
  'LIDER',
  'COORDENADOR',
  'SUPERVISOR',
  'ANALISTA',
  'GERENTE',
  'DIRETOR',
  'ADMIN'
];
