// Force sync comment
import { createClient } from '@/utils/supabase/server'
import { cookies } from 'next/headers'

export default async function Page() {
  const cookieStore = await cookies()
  const supabase = createClient(cookieStore)

  if (!supabase) {
    return (
      <div className="p-10 bg-black min-h-screen text-white">
        <h1 className="text-2xl font-bold mb-4 text-red-500">Erro de Configuração</h1>
        <p className="text-white/70">As chaves do Supabase não foram encontradas nas variáveis de ambiente.</p>
        <p className="mt-4 text-sm text-white/40 italic">Por favor, adicione NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY no painel de Secrets.</p>
      </div>
    )
  }

  const { data: todos, error } = await supabase.from('todos').select()

  return (
    <div className="p-10 bg-black min-h-screen text-white">
      <h1 className="text-2xl font-bold mb-4">Supabase Todos Test</h1>
      
      {error && (
        <div className="p-4 mb-6 bg-red-500/10 border border-red-500/50 rounded-lg">
          <h2 className="text-red-500 font-bold mb-1">Erro na Consulta:</h2>
          <p className="text-sm text-red-400 font-mono">{error.message}</p>
          <p className="mt-2 text-xs text-white/50 italic">Dica: Verifique se a tabela &quot;todos&quot; existe no seu banco de dados Supabase.</p>
        </div>
      )}

      <ul className="space-y-2">
        {todos?.map((todo: { id: string; name: string }) => (
          <li key={todo.id} className="p-3 bg-white/5 rounded-lg border border-white/10">
            {todo.name}
          </li>
        ))}
        {(!todos || todos.length === 0) && !error && (
          <p className="text-white/40 italic">Nenhum todo encontrado.</p>
        )}
      </ul>
    </div>
  )
}
