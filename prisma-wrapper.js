// prisma.wrapper.js
const { spawnSync } = require('child_process');
const path = require('path');

function stripQuotes(str) {
  if (!str) return str;
  // Remove quotes and trim
  let cleaned = str.trim();
  // Remove double quotes
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1);
  }
  // Remove single quotes
  if (cleaned.startsWith("'") && cleaned.endsWith("'")) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned;
}

function validateAndEncodeUrl(url) {
  if (!url) return url;
  
  try {
    // Tenta parsear a URL
    const urlObj = new URL(url);
    
    // Se tem senha, verifica se precisa codificar
    if (urlObj.password) {
      const specialChars = /[@:#/]/;
      if (specialChars.test(urlObj.password)) {
        console.warn('⚠️  AVISO: A senha contém caracteres especiais não codificados. Codificando automaticamente...');
        const encodedPassword = encodeURIComponent(urlObj.password);
        urlObj.password = encodedPassword;
        return urlObj.toString();
      }
    }
    
    return url;
  } catch (error) {
    // Se não for uma URL válida, retorna como está
    console.warn('⚠️  AVISO: URL não pôde ser validada:', error.message);
    return url;
  }
}

// Preparar ambiente
const env = { ...process.env };

// Processar DATABASE_URL
if (env.DATABASE_URL) {
  const cleaned = stripQuotes(env.DATABASE_URL);
  env.DATABASE_URL = validateAndEncodeUrl(cleaned);
  console.log('✅ DATABASE_URL configurada');
}

// Processar DIRECT_URL
if (env.DIRECT_URL) {
  const cleaned = stripQuotes(env.DIRECT_URL);
  env.DIRECT_URL = validateAndEncodeUrl(cleaned);
  console.log('✅ DIRECT_URL configurada');
}

// Verificar se o Prisma está instalado
try {
  require.resolve('prisma');
} catch (e) {
  console.error('❌ Prisma não está instalado. Execute: npm install prisma --save-dev');
  process.exit(1);
}

// Obter argumentos
const args = process.argv.slice(2);

if (args.length === 0) {
  console.log('Uso: node prisma.wrapper.js [comando]');
  console.log('Exemplo: node prisma.wrapper.js generate');
  console.log('Exemplo: node prisma.wrapper.js db push');
  process.exit(0);
}

console.log(`🚀 Executando: npx prisma ${args.join(' ')}`);

// Executar comando Prisma
const result = spawnSync('npx', ['prisma', ...args], {
  env,
  stdio: 'inherit',
  shell: true,
  cwd: process.cwd()
});

// Tratar resultado
if (result.error) {
  console.error('❌ Erro ao executar Prisma:', result.error.message);
  process.exit(1);
}

if (result.status !== 0) {
  console.error(`❌ Comando Prisma falhou com código: ${result.status}`);
  process.exit(result.status);
}

console.log('✅ Comando Prisma executado com sucesso!');
process.exit(0);