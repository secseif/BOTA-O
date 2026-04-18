import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma, checkDatabaseConnection } from "@/lib/prisma";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "./auth.config";

// Função para verificar se o erro é de conexão com o banco
function isDatabaseConnectionError(error: any): boolean {
  const errorMessage = error?.message || error?.toString() || '';
  return (
    errorMessage.includes('PrismaClientInitializationError') ||
    errorMessage.includes('Authentication failed') ||
    errorMessage.includes('Can\'t reach database server') ||
    errorMessage.includes('Connection refused') ||
    errorMessage.includes('getaddrinfo ENOTFOUND') ||
    errorMessage.includes('P1001') || // Prisma: Can't reach database server
    errorMessage.includes('P1002') || // Prisma: Connection timed out
    errorMessage.includes('P1017')    // Prisma: Server closed connection
  );
}

// Função para obter mensagem de erro amigável
function getDatabaseErrorMessage(error: any): string {
  const errorMessage = error?.message || error?.toString() || '';
  
  if (errorMessage.includes('Authentication failed')) {
    return "Erro de autenticação no banco de dados. Verifique DATABASE_URL no arquivo .env";
  }
  if (errorMessage.includes('Can\'t reach database server') || errorMessage.includes('Connection refused')) {
    return "Não foi possível conectar ao servidor do banco de dados. Verifique se o serviço está rodando e as configurações de rede.";
  }
  if (errorMessage.includes('getaddrinfo ENOTFOUND')) {
    return "Host do banco de dados não encontrado. Verifique o endereço do servidor.";
  }
  if (errorMessage.includes('P1001')) {
    return "Timeout ao conectar ao banco de dados. Verifique se o servidor está acessível e as configurações de firewall.";
  }
  return "Erro de conexão com o banco de dados. Verifique as credenciais no menu Settings e as configurações no arquivo .env";
}

// Verificar conexão com o banco na inicialização
let dbConnectionChecked = false;
let dbConnectionOk = false;

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        // Verificar conexão com o banco antes de tentar autenticar
        if (!dbConnectionChecked) {
          try {
            dbConnectionOk = await checkDatabaseConnection();
            dbConnectionChecked = true;
            
            if (!dbConnectionOk) {
              console.error("Database connection failed during auth initialization");
              throw new Error("DATABASE_CONNECTION_ERROR");
            }
          } catch (error) {
            console.error("Database connection check error:", error);
            throw new Error("DATABASE_CONNECTION_ERROR");
          }
        }

        if (!credentials?.email || !credentials?.password) {
          console.log("Auth: Credenciais ausentes");
          return null;
        }

        try {
          console.log(`Auth: Tentando autenticar usuário: ${credentials.email}`);
          
          const user = await prisma.user.findUnique({
            where: { email: credentials.email as string },
          });

          if (!user) {
            console.log(`Auth: Usuário não encontrado: ${credentials.email}`);
            return null;
          }

          if (!user.password) {
            console.log(`Auth: Usuário sem senha configurada: ${credentials.email}`);
            return null;
          }

          const isPasswordValid = await bcrypt.compare(
            credentials.password as string,
            user.password
          );

          if (!isPasswordValid) {
            console.log(`Auth: Senha inválida para: ${credentials.email}`);
            return null;
          }

          console.log(`Auth: Usuário autenticado com sucesso: ${user.email}`);
          
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            organizationId: user.organizationId,
          };
        } catch (error: any) {
          console.error("Auth authorize error:", error);
          
          // Se for erro de conexão com banco, fornecer mensagem amigável
          if (isDatabaseConnectionError(error)) {
            const errorMessage = getDatabaseErrorMessage(error);
            throw new Error(errorMessage);
          }
          
          // Para outros erros, lançar com mensagem genérica
          throw new Error("Erro ao tentar autenticar. Tente novamente mais tarde.");
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.organizationId = (user as any).organizationId;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.organizationId = token.organizationId as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login", // Página de erro customizada
  },
  debug: process.env.NODE_ENV === "development",
});
