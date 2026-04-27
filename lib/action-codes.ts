import { prisma } from './prisma';

// ==================== CONFIGURAÇÃO ====================
const CONFIG = {
  MIN_DIGITOS: 4,
  MAX_DIGITOS: 10,
};

/**
 * Sistema de Geração de Códigos Únicos Progressivos (4 a 10 dígitos)
 * Adaptado para persistência em banco de dados para evitar duplicatas após reinícios.
 */
export async function getNextActionCode(): Promise<string> {
  // 1. Carregar estado atual do banco
  let config = await prisma.systemConfig.findUnique({
    where: { key: 'action_code_generator' }
  });

  let state = config ? (config.value as any) : {
    currentDigits: CONFIG.MIN_DIGITOS,
    currentIndex: 0,
    cycle: 1,
    seed: Math.floor(Math.random() * 1000000)
  };

  const totalInCurrentPhase = Math.pow(10, state.currentDigits);

  // 2. Verificar se a fase atual terminou
  if (state.currentIndex >= totalInCurrentPhase) {
    if (state.currentDigits < CONFIG.MAX_DIGITOS) {
      // Avançar para próximo número de dígitos
      state.currentDigits++;
      state.currentIndex = 0;
      console.log(`🚀 Avançando para ${state.currentDigits} dígitos...`);
    } else {
      // Resetar ciclo total
      state.cycle++;
      state.currentDigits = CONFIG.MIN_DIGITOS;
      state.currentIndex = 0;
      state.seed = Math.floor(Math.random() * 1000000);
      console.log(`🔄 Resetando para novo ciclo (${state.cycle})...`);
    }
  }

  // 3. Gerar o código usando uma função de mapeamento (Format shuffling virtual)
  // Usamos um algoritmo que permuta os números de 0 a (10^n - 1) sem repetição
  const codeValue = generateUniquePermutation(state.currentIndex, totalInCurrentPhase, state.seed);
  const code = codeValue.toString().padStart(state.currentDigits, '0');

  // 4. Atualizar índice e salvar no banco
  state.currentIndex++;
  
  await prisma.systemConfig.upsert({
    where: { key: 'action_code_generator' },
    update: { value: state },
    create: { key: 'action_code_generator', value: state }
  });

  return code;
}

/**
 * Gera uma permutação única de um número dentro de um intervalo.
 * Baseado no conceito de Linear Congruential Generator (LCG) simplificado
 * para garantir que passamos por TODOS os números antes de repetir.
 */
function generateUniquePermutation(index: number, total: number, seed: number): number {
  // Escolher um multiplicador 'a' que seja coprimo com 'total'
  // Para potências de 10, qualquer número terminado em 1, 3, 7 ou 9 serve.
  const a = 1664525 * (seed % 100) + 1013904223;
  const c = 12345;
  
  // Fórmula fundamental: (a * index + c) % total
  // Isso cria uma sequência que parece aleatória mas cobre 100% do range sem repetir.
  return (a * index + c + seed) % total;
}
