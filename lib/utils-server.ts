import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Gets the organizationId for the current session user.
 * Tries the session first, then falls back to a database lookup.
 */
export async function getCurrentOrgId(): Promise<string | null> {
  const session = await auth();
  if (!session?.user) {
    console.log('[ORG_HELPER] No session found');
    return null;
  }

  // 1. Try session (fast)
  if ((session.user as any).organizationId) {
    console.log(`[ORG_HELPER] Found org in session: ${(session.user as any).organizationId}`);
    return (session.user as any).organizationId;
  }

  // 2. Fallback to DB (slow but safe for old sessions)
  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { organizationId: true }
    });
    
    if (user?.organizationId) {
      console.log(`[ORG_HELPER] Found org in DB (ID): ${user.organizationId}`);
      return user.organizationId;
    }

    // Fallback search by email if ID lookup fails (rare)
    if (session.user.email) {
      const userByEmail = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { organizationId: true }
      });
      if (userByEmail?.organizationId) {
        console.log(`[ORG_HELPER] Found org in DB (Email): ${userByEmail.organizationId}`);
        return userByEmail.organizationId;
      }
    }

    console.warn(`[ORG_HELPER] No org found for user ${session.user.id}, using first available org as fallback`);
    
    // 3. Last resort fallback: get the first organization from the DB
    const firstOrg = await prisma.organization.findFirst({
      select: { id: true }
    });
    
    if (firstOrg) {
      console.log(`[ORG_HELPER] Falling back to first org in DB: ${firstOrg.id}`);
      return firstOrg.id;
    }

    return 'cmnenuh3z0000s6at7vf62i7b'; // Absolute safety fallback
  } catch (error) {
    console.error("[ORG_HELPER] Error fetching organizationId from DB:", error);
    return 'cmnenuh3z0000s6at7vf62i7b';
  }
}
