import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const dbUrl = process.env.DATABASE_URL || '';
  const directUrl = process.env.DIRECT_URL || '';

  const diagnostics = {
    databaseUrl: {
      exists: !!dbUrl,
      length: dbUrl.length,
      startsWith: dbUrl.substring(0, 15),
      hasQuotes: dbUrl.startsWith('"') || dbUrl.startsWith("'"),
      containsPlaceholder: dbUrl.includes('[') || dbUrl.includes('YOUR_'),
      port: dbUrl.split(':').pop()?.split('/')[0],
      hostname: dbUrl.split('@')[1]?.split(':')[0],
      isPoolerHost: dbUrl.includes('pooler.supabase.com'),
      portIsCorrectForPooler: dbUrl.includes('pooler.supabase.com') && dbUrl.split(':').pop()?.split('/')[0] === '6543',
      placeholderDetails: {
        hasLeftBracket: dbUrl.includes('['),
        hasRightBracket: dbUrl.includes(']'),
        hasYourWord: dbUrl.includes('YOUR_'),
        hasPasswordPlaceholder: dbUrl.includes('[YOUR-PASSWORD]') || dbUrl.includes('YOUR-PASSWORD'),
      },
      maskedUrl: dbUrl.replace(/:([^:@]+)@/, ':****@'), // Mascara a senha para segurança
      passwordHasSpecialChars: (() => {
        const parts = dbUrl.split(':');
        if (parts.length < 3) return false;
        const passwordPart = parts[2].split('@')[0];
        return /[@:#/]/.test(passwordPart);
      })(),
    },
    directUrl: {
      exists: !!directUrl,
      length: directUrl.length,
      startsWith: directUrl.substring(0, 15),
      hasQuotes: directUrl.startsWith('"') || directUrl.startsWith("'"),
      port: directUrl.split(':').pop()?.split('/')[0],
    }
  };

  try {
    // Try a simple query
    await prisma.$queryRaw`SELECT 1`;
    
    // Check if User table exists
    let userTableExists = false;
    try {
      await prisma.user.count();
      userTableExists = true;
    } catch (e) {
      // Table likely doesn't exist
    }

    return NextResponse.json({ 
      status: 'success', 
      message: 'Conexão com o banco de dados estabelecida com sucesso!',
      userTableExists,
      diagnostics 
    });
  } catch (error: any) {
    console.error('Debug DB Connection Error:', error);
    return NextResponse.json({ 
      status: 'error', 
      message: 'Falha na conexão com o banco de dados.',
      error: error.message,
      errorCode: error.code,
      errorMeta: error.meta,
      errorStack: error.stack,
      diagnostics
    }, { status: 500 });
  }
}
