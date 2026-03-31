import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';

export default async function Page() {
  const session = await auth();
  
  if (!session) {
    redirect('/login');
  }
  
  redirect('/planos-5wlh');
}
