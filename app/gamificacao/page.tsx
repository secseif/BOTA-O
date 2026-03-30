'use client';

import { MainLayout } from '@/components/MainLayout';
import { 
  Trophy, 
  Rocket, 
  CheckCircle2, 
  Users, 
  Medal, 
  ShieldCheck, 
  Star, 
  Lock, 
  Info,
  BookOpen
} from 'lucide-react';
import { cn } from '@/lib/utils';

const leadersAbertura = [
  { rank: 1, name: 'Ricardo Alves', count: 42, icon: Medal, iconColor: 'text-yellow-500' },
  { rank: 2, name: 'Mariana Costa', count: 38, icon: Medal, iconColor: 'text-gray-400' },
  { rank: 3, name: 'Fábio Lima', count: 35, icon: Medal, iconColor: 'text-amber-600' },
  { rank: 4, name: 'Ana Paula', count: 31 },
];

const leadersFinalizacao = [
  { rank: 1, name: 'Sérgio Mendes', count: 39, icon: Trophy, iconColor: 'text-yellow-500' },
  { rank: 2, name: 'Ricardo Alves', count: 37, icon: Medal, iconColor: 'text-gray-400' },
  { rank: 3, name: 'Carla Dias', count: 34, icon: Medal, iconColor: 'text-amber-600' },
  { rank: 4, name: 'Juliana Silva', count: 29 },
];

const participants = [
  { rank: 1, name: 'Marcos Noé', count: 156, icon: Star, iconColor: 'text-yellow-500' },
  { rank: 2, name: 'Beatriz Souza', count: 142, icon: Medal, iconColor: 'text-gray-400' },
  { rank: 3, name: 'Hélio Rocha', count: 138, icon: Medal, iconColor: 'text-amber-600' },
  { rank: 4, name: 'Vitor Hugo', count: 125 },
];

export default function GamificationPage() {
  return (
    <MainLayout>
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <h2 className="text-4xl font-extrabold tracking-tighter text-on-surface">Central de Gamificação BOTACAO</h2>
          <p className="text-on-surface-variant text-lg mt-1 max-w-2xl font-light">Engajamento e reconhecimento da equipe industrial através de metas e performance.</p>
        </div>
        <div className="bg-surface-container-high px-4 py-2 rounded-xl flex items-center gap-3 border border-outline-variant/10">
          <div className="p-2 bg-tertiary/10 rounded-lg">
            <Star className="w-5 h-5 text-tertiary fill-tertiary" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-on-surface-variant font-bold">Total de Pontos Global</p>
            <p className="text-xl font-bold text-on-surface">128.450 pts</p>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <Leaderboard title="Líderes Abertores" icon={Rocket} data={leadersAbertura} badge="MÊS ATUAL" color="primary" />
        <Leaderboard title="Líderes Finalizadores" icon={CheckCircle2} data={leadersFinalizacao} badge="MÊS ATUAL" color="tertiary" />
        <Leaderboard title="Colaboradores Participantes" icon={Users} data={participants} badge="MÊS ATUAL" color="secondary" />
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        <div className="xl:col-span-3 bg-surface-container-low p-6 rounded-xl border border-outline-variant/5 shadow-lg">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xl font-bold text-on-surface flex items-center gap-2">
              <Medal className="w-6 h-6 text-primary" />
              Medalhas e Conquistas Recentes
            </h3>
            <button className="text-xs font-bold text-primary hover:underline transition-all">Ver galeria completa</button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <AchievementCard title="Líder do Mês" desc="Ricardo Alves - Julho" icon={Trophy} color="text-yellow-500" />
            <AchievementCard title="Mestre da Abertura" desc="10 Planos criados" icon={ShieldCheck} color="text-primary" />
            <AchievementCard title="Fiel Cumpridor" desc="100% Rotina Semanal" icon={CheckCircle2} color="text-tertiary" />
            <AchievementCard title="Iniciante Pro" desc="Primeiro 5W1H concluído" icon={Star} color="text-amber-600" />
            <AchievementCard title="Guardião Industrial" desc="Bloqueado" icon={Lock} color="text-on-surface-variant" locked />
          </div>
        </div>

        <div className="bg-gradient-to-br from-primary/20 to-background p-6 rounded-xl border border-primary/30 shadow-lg relative overflow-hidden group">
          <BookOpen className="absolute -right-10 -top-10 w-40 h-40 opacity-10" />
          <h3 className="text-xl font-bold text-primary mb-4 flex items-center gap-2">
            <Info className="w-5 h-5" />
            Sistema de Pontuação
          </h3>
          <ul className="space-y-4 relative z-10">
            <ScoreItem label="Abertura de Plano" points="+50 pts" color="text-primary" />
            <ScoreItem label="Fechamento de Plano" points="+100 pts" color="text-tertiary" />
            <ScoreItem label="Participação Evento" points="+25 pts" color="text-secondary" />
            <ScoreItem label="Rotina Concluída" points="+10 pts" color="text-on-surface" />
          </ul>
          <button className="w-full mt-6 py-3 bg-primary-container text-white text-xs font-bold rounded-lg hover:brightness-110 transition-all uppercase tracking-widest shadow-lg shadow-primary-container/20">
            Regulamento Completo
          </button>
        </div>
      </section>
    </MainLayout>
  );
}

function Leaderboard({ title, icon: Icon, data, badge, color }: any) {
  return (
    <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-xl border border-outline-variant/5">
      <div className="p-5 bg-surface-container-high border-b border-outline-variant/10 flex justify-between items-center">
        <h3 className="font-bold text-on-surface flex items-center gap-2">
          <Icon className={cn("w-5 h-5", `text-${color}`)} />
          {title}
        </h3>
        <span className={cn("text-[10px] font-bold px-2 py-1 rounded", `bg-${color}/10 text-${color}`)}>{badge}</span>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-on-surface-variant border-b border-outline-variant/10">
            <th className="px-5 py-3 font-bold text-[10px] uppercase tracking-wider">Rank</th>
            <th className="px-5 py-3 font-bold text-[10px] uppercase tracking-wider">Nome</th>
            <th className="px-5 py-3 font-bold text-[10px] uppercase tracking-wider text-right">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant/5">
          {data.map((item: any) => (
            <tr key={item.rank} className="hover:bg-primary-container/5 transition-colors">
              <td className="px-5 py-4">
                {item.icon ? <item.icon className={cn("w-5 h-5", item.iconColor)} /> : <span className="px-2 font-bold opacity-60">{item.rank}</span>}
              </td>
              <td className="px-5 py-4 font-semibold text-on-surface">{item.name}</td>
              <td className={cn("px-5 py-4 text-right font-mono font-bold", `text-${color}`)}>{item.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AchievementCard({ title, desc, icon: Icon, color, locked }: any) {
  return (
    <div className={cn(
      "bg-surface-container-highest/40 p-4 rounded-xl text-center space-y-3 border border-outline-variant/10 hover:border-primary/30 transition-all group",
      locked && "opacity-50 grayscale"
    )}>
      <div className="relative inline-block">
        <Icon className={cn("w-10 h-10 mx-auto transition-transform group-hover:scale-110", color)} />
        {!locked && <div className="absolute -top-1 -right-1 bg-tertiary w-3 h-3 rounded-full border-2 border-surface-container"></div>}
      </div>
      <h4 className="text-xs font-bold text-on-surface leading-tight">{title}</h4>
      <p className="text-[10px] text-on-surface-variant">{desc}</p>
    </div>
  );
}

function ScoreItem({ label, points, color }: any) {
  return (
    <li className="flex justify-between items-center text-sm border-b border-outline-variant/10 pb-2">
      <span className="text-on-surface-variant font-medium">{label}</span>
      <span className={cn("font-bold", color)}>{points}</span>
    </li>
  );
}
