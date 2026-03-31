// app/page.tsx
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { DashboardContent } from '@/components/DashboardContent';
import { PlanosContent } from '@/components/PlanosContent';

export default async function Page() {
  const session = await auth();
  
  if (!session) {
    redirect('/login');
  }
  
  // Mostra ambos na mesma página
  return (
    <div>
      <DashboardContent />
      <PlanosContent />
    </div>
  );
}
