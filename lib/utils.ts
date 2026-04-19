// /lib/utils-server.ts
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getCurrentOrgId(): Promise<string | null> {
  let session;
  try {
    session = await auth();
  } catch (e) {
    console.error('[ORG_HELPER] Failed to get session:', e);
  }

  const FALLBACK_ORG_ID = 'cmnenuh3z0000s6at7vf62i7b';

  // 1. Tenta pela sessão
  if (session?.user && (session.user as any).organizationId) {
    return (session.user as any).organizationId;
  }

  // 2. Busca no banco se tiver o ID do usuário
  if (session?.user?.id) {
    try {
      const user = await prisma.user.findFirst({
        where: { id: session.user.id },
        select: { organizationId: true }
      });
      if (user?.organizationId) return user.organizationId;
    } catch (error) {
      console.error("[ORG_HELPER] Error fetching orgId from DB:", error);
    }
  }

  // 3. Fallback de segurança (o ID da sua organização padrão)
  return FALLBACK_ORG_ID;
}
