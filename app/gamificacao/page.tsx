'use client';

import { useState, useEffect, useCallback } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { 
  Trophy, Rocket, CheckCircle2, Users, Medal, 
  ShieldCheck, Star, Lock, Info, BookOpen, Filter, Loader2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getGamificationLeaderboard } from '@/app/actions/stats';
import { COMPANY_AREAS } from '@/lib/constants';
import Image from 'next/image';

export default function GamificationPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeSector, setActiveSector] = useState<string>('Todos');

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    const leaderboard = await getGamificationLeaderboard(
      activeSector === 'Todos' ? undefined : activeSector
    );
    setData(leaderboard);
    setLoading(false);
  }, [activeSector]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const totalPoints = data?.globalPoints || 0;

  return (
    <MainLayout>
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 mb-8">
        <div>
          <h2 className="text-[3.5rem] font-black tracking-tighter text-on-surface leading-none uppercase italic animate-in fade-in slide-in-from-left duration-700">
            Gamificação <span className="text-blue-500">BOTACAO</span>
          </h2>
          <p className="text-on-surface-variant text-base mt-2 max-w-2xl font-bold uppercase tracking-widest opacity-60">
            Engajamento e reconhecimento da equipe através de performance.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 p-1 rounded-2xl">
            <div className="flex items-center gap-2 px-3 py-1 text-blue-500">
              <Filter className="w-3.5 h-3.5" />
              <span className="text-[10px] font-black uppercase tracking-widest">Área:</span>
            </div>
            <select 
              value={activeSector}
              onChange={(e) => setActiveSector(e.target.value)}
              className="bg-transparent text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 outline-none cursor-pointer"
            >
              <option value="Todos" className="bg-[#0f1115]">Todos</option>
              {COMPANY_AREAS.map(area => (
                <option key={area.id} value={area.id} className="bg-[#0f1115]">
                  {area.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-[#0f1115] px-6 py-3 rounded-2xl flex items-center gap-4 border border-blue-500/20 shadow-lg shadow-blue-500/5">
            <div className="p-2 bg-blue-500/10 rounded-xl">
              <Star className="w-6 h-6 text-blue-500 fill-blue-500" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-white/40 font-black">Pontos Globais</p>
              <p className="text-2xl font-black text-white tracking-tighter line-clamp-1">
                {totalPoints.toLocaleString()} <span className="text-xs text-blue-500 ml-1 italic">PTS</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-40 gap-4 opacity-50">
          <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
          <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-500">Sincronizando rankings...</p>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
            <Leaderboard title="Líderes Abertores"    icon={Rocket}       data={data?.openers      || []} badge="MÊS ATUAL" color="#3b82f6" />
            <Leaderboard title="Líderes Finalizadores" icon={CheckCircle2} data={data?.closers      || []} badge="MÊS ATUAL" color="#10b981" />
            <Leaderboard title="Participação Membros"  icon={Users}        data={data?.participants || []} badge="MÊS ATUAL" color="#8b5cf6" />
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-4 gap-8">
            <div className="xl:col-span-3 bg-[#0f1115] p-8 rounded-[2.5rem] border border-white/5 shadow-2xl">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-xl font-black text-white uppercase italic tracking-tighter flex items-center gap-3">
                  <div className="p-2 bg-blue-500/10 rounded-xl">
                    <Medal className="w-6 h-6 text-blue-500" />
                  </div>
                  Conquistas Recentes
                </h3>
                <button className="text-[10px] font-black text-blue-500 hover:text-blue-400 uppercase tracking-widest transition-all">
                  Ver Galeria Completa
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
                <AchievementCard title="Líder do Mês"    desc="Foco em Resultados" icon={Trophy}      color="#eab308" />
                <AchievementCard title="Mestre 5W1H"     desc="10 Planos Criados"  icon={ShieldCheck}  color="#3b82f6" />
                <AchievementCard title="Fiel Cumpridor"  desc="100% Rotinas"       icon={CheckCircle2} color="#10b981" />
                <AchievementCard title="Engajado"        desc="5 Colaborações"     icon={Star}         color="#f59e0b" />
                <AchievementCard title="Gargalo Killer"  desc="Bloqueado"          icon={Lock}         color="#374151" locked />
              </div>
            </div>

            <div className="bg-gradient-to-br from-blue-600/20 to-transparent p-8 rounded-[2.5rem] border border-white/10 shadow-2xl relative overflow-hidden group">
              <BookOpen className="absolute -right-8 -top-8 w-40 h-40 opacity-5 transition-transform group-hover:scale-110 duration-700" />
              <h3 className="text-xl font-black text-white mb-6 flex items-center gap-2 italic uppercase tracking-tighter">
                <div className="p-1.5 bg-blue-500/20 rounded-lg">
                  <Info className="w-4 h-4 text-blue-500" />
                </div>
                Regulamento
              </h3>
              <ul className="space-y-6 relative z-10">
                <ScoreItem label="Abertura de Plano"       points="+50 pts"  color="text-blue-500"   />
                <ScoreItem label="Fechamento de Plano"     points="+100 pts" color="text-emerald-500" />
                <ScoreItem label="Participação em Equipe"  points="+25 pts"  color="text-violet-500"  />
                <ScoreItem label="Rotina Concluída"        points="+10 pts"  color="text-white/60"    />
              </ul>
              <button className="w-full mt-10 py-4 bg-white text-black text-[10px] font-black rounded-2xl hover:scale-[1.02] active:scale-[0.98] transition-all uppercase tracking-widest shadow-xl shadow-white/5">
                Download PDF
              </button>
            </div>
          </section>
        </>
      )}
    </MainLayout>
  );
}

function Leaderboard({ title, icon: Icon, data, badge, color }: any) {
  return (
    <div className="bg-[#0f1115] rounded-[2.5rem] overflow-hidden shadow-2xl border border-white/5 flex flex-col">
      <div className="p-6 bg-white/5 border-b border-white/5 flex justify-between items-center">
        <h3 className="font-black text-white uppercase italic tracking-tighter flex items-center gap-3">
          <div className="p-2 rounded-xl" style={{ backgroundColor: `${color}15` }}>
            <Icon className="w-5 h-5" style={{ color }} />
          </div>
          {title}
        </h3>
        <span className="text-[8px] font-black px-2 py-1 rounded-lg uppercase tracking-widest" style={{ backgroundColor: `${color}20`, color }}>
          {badge}
        </span>
      </div>
      <div className="flex-1 overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-left border-b border-white/5">
              <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20">Rank</th>
              <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20">Colaborador</th>
              <th className="px-6 py-4 font-black text-[9px] uppercase tracking-[0.2em] text-white/20 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {data.length > 0 ? data.map((item: any) => (
              <tr key={item.id} className="group hover:bg-white/[0.02] transition-colors">
                <td className="px-6 py-5">
                  <div className="flex items-center justify-center w-6 h-6 rounded-lg bg-white/5 text-[10px] font-black text-white/40 group-hover:bg-white/10 group-hover:text-white transition-all">
                    {item.rank === 1 ? <Trophy className="w-3 h-3 text-yellow-500" /> : item.rank}
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center text-xs font-black text-blue-500">
                      {item.image ? (
                        <Image src={item.image} alt={item.name} width={32} height={32} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        item.name.charAt(0)
                      )}
                    </div>
                    <span className="text-xs font-bold text-white uppercase tracking-tight">{item.name}</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-right">
                  <span className="font-black text-sm tracking-tighter" style={{ color }}>{item.count}</span>
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={3} className="px-6 py-12 text-center opacity-20 italic text-[10px] uppercase font-black tracking-widest">
                  Sem dados este mês
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AchievementCard({ title, desc, icon: Icon, color, locked }: any) {
  return (
    <div className={cn(
      "bg-white/5 p-6 rounded-[2rem] text-center space-y-4 border border-white/5 hover:border-blue-600/30 transition-all group cursor-pointer",
      locked && "opacity-40 grayscale pointer-events-none"
    )}>
      <div className="relative inline-block">
        <div className="p-4 rounded-2xl bg-white/5 group-hover:bg-blue-600/10 transition-colors">
          <Icon className="w-8 h-8 mx-auto transition-transform group-hover:scale-110" style={{ color: locked ? '#4b5563' : color }} />
        </div>
        {!locked && <div className="absolute -top-1 -right-1 bg-emerald-500 w-3 h-3 rounded-full border-2 border-[#0f1115] shadow-lg" />}
      </div>
      <div>
        <h4 className="text-[10px] font-black text-white uppercase tracking-widest leading-tight mb-1">{title}</h4>
        <p className="text-[8px] text-white/30 font-bold uppercase tracking-tighter">{desc}</p>
      </div>
    </div>
  );
}

function ScoreItem({ label, points, color }: any) {
  return (
    <li className="flex justify-between items-center group">
      <span className="text-[10px] font-black text-white/40 uppercase tracking-widest group-hover:text-white/60 transition-colors">{label}</span>
      <div className="flex items-center gap-3">
        <div className="h-px w-8 bg-white/10 group-hover:w-12 transition-all" />
        <span className={cn("font-black text-sm tracking-tighter", color)}>{points}</span>
      </div>
    </li>
  );
}
