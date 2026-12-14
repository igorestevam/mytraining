import { NavLink } from 'react-router';
import { CalendarDays, Dumbbell, History, Settings, Sun } from 'lucide-react';

const TABS = [
  { to: '/', label: 'Hoje', icon: Sun, end: true },
  { to: '/semana', label: 'Semana', icon: CalendarDays, end: false },
  { to: '/exercicios', label: 'Exercícios', icon: Dumbbell, end: false },
  { to: '/historico', label: 'Histórico', icon: History, end: false },
  { to: '/ajustes', label: 'Ajustes', icon: Settings, end: false },
];

export function BottomNav() {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-safe backdrop-blur-md"
    >
      <ul className="mx-auto flex max-w-lg">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-accent-text' : 'text-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`flex h-8 w-14 items-center justify-center rounded-full transition ${isActive ? 'bg-accent/15' : ''}`}>
                    <Icon className="size-6" strokeWidth={isActive ? 2.4 : 2} aria-hidden />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
