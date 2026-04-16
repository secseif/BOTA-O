import { PrismaClient } from '@prisma/client'

function stripQuotes(str: string | undefined): string | undefined {
    if (!str) return undefined;
    // Remove quotes if present
    let cleaned = str.trim();
    if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
        cleaned = cleaned.slice(1, -1);
    }
    if (cleaned.startsWith("'") && cleaned.endsWith("'")) {
        cleaned = cleaned.slice(1, -1);
    }
    // Remove spaces and newlines
    return cleaned.replace(/[\r\n\s]/g, '');
}

function validateAndEncodeUrl(url: string): string {
    try {
        // Parse the URL to check if it's valid
        const urlObj = new URL(url);
        
        // Check if password contains special characters
        if (urlObj.password) {
            const specialChars = /[@:#/]/;
            if (specialChars.test(urlObj.password)) {
                console.warn('AVISO: Sua DATABASE_URL contém caracteres especiais na senha (@, :, #, /) que não estão codificados.');
                console.warn('Codificando a senha automaticamente...');
                
                // Encode the password
                const encodedPassword = encodeURIComponent(urlObj.password);
                urlObj.password = encodedPassword;
                
                return urlObj.toString();
            }
        }
        
        return url;
    } catch (error) {
        console.error('Erro ao validar URL:', error);
        return url;
    }
}

const globalForPrisma = global as unknown as { prisma: PrismaClient | undefined }

// Função para criar o cliente Prisma
function createPrismaClient(): PrismaClient {
    const databaseUrl = stripQuotes(process.env.DATABASE_URL);
    const directUrl = stripQuotes(process.env.DIRECT_URL);

    if (!databaseUrl) {
        throw new Error('DATABASE_URL não está definida no arquivo .env');
    }

    // Valida e codifica a URL se necessário
    const validatedUrl = validateAndEncodeUrl(databaseUrl);
    
    console.log('Conectando ao banco de dados...');
    
    return new PrismaClient({
        datasources: {
            db: {
                url: validatedUrl
            }
        },
        log: ['query', 'info', 'warn', 'error'],
        errorFormat: 'pretty'
    });
}

// Singleton para o Prisma Client
export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = prisma;
}

// Função para verificar a conexão
export async function checkDatabaseConnection(): Promise<boolean> {
    try {
        await prisma.$connect();
        console.log('✅ Conexão com o banco de dados estabelecida com sucesso!');
        return true;
    } catch (error) {
        console.error('❌ Erro ao conectar ao banco de dados:', error);
        return false;
    }
}
