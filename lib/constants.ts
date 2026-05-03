export const COMPANY_AREAS = [
  { id: 'INDUSTRIAL', name: 'Área Industrial' },
  { id: 'MANUTENCAO', name: 'Manutenção' },
  { id: 'INSTRUMENTACAO', name: 'Instrumentação' },
  { id: 'ELETRICA', name: 'Elétrica' },
  { id: 'BIODIESEL', name: 'Biodiesel' },
  { id: 'OPERACAO', name: 'Operação' },
  { id: 'LABORATORIO', name: 'Laboratório' },
  { id: 'CARREGAMENTO', name: 'Carregamento' },
  { id: 'ENGENHARIA', name: 'Engenharia' },
  { id: 'GESTAO', name: 'Gestão' },
] as const;

export type CompanyArea = typeof COMPANY_AREAS[number]['id'];
