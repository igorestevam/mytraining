import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Archive, ChevronRight, Dumbbell, Plus, Search, Video } from 'lucide-react';
import { useExercises } from '@/hooks/useData';
import { EQUIPMENT_LABELS, EQUIPMENT_LIST, MUSCLE_GROUPS, MUSCLE_LABELS } from '@/constants';
import { EmptyState, IconButton, PageHeader, inputClass } from '@/components/common/ui';
import type { Equipment, MuscleGroup } from '@/types';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export default function ExercisesPage() {
  const all = useExercises();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | ''>('');
  const [equipment, setEquipment] = useState<Equipment | ''>('');
  const [showArchived, setShowArchived] = useState(false);
  const navigate = useNavigate();

  const list = useMemo(() => {
    const nq = norm(q.trim());
    return (all ?? [])
      .filter((e) => showArchived || !e.archived)
      .filter((e) => !muscle || e.primaryMuscle === muscle || e.secondaryMuscles.includes(muscle))
      .filter((e) => !equipment || e.equipment.includes(equipment))
      .filter((e) => !nq || norm(e.name).includes(nq) || norm(MUSCLE_LABELS[e.primaryMuscle]).includes(nq))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [all, q, muscle, equipment, showArchived]);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Exercícios"
        subtitle={all ? `${all.filter((e) => !e.archived).length} cadastrados` : undefined}
        actions={<IconButton label="Novo exercício" icon={Plus} variant="primary" onClick={() => navigate('/exercicios/novo')} />}
      />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          className={`${inputClass} pl-10`}
          placeholder="Buscar por nome ou músculo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar exercícios"
        />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select className="min-h-11 rounded-2xl border border-line bg-card px-3 text-sm" value={muscle} onChange={(e) => setMuscle(e.target.value as MuscleGroup | '')} aria-label="Filtrar por grupo muscular">
          <option value="">Todos os músculos</option>
          {MUSCLE_GROUPS.map((m) => (
            <option key={m} value={m}>
              {MUSCLE_LABELS[m]}
            </option>
          ))}
        </select>
        <select className="min-h-11 rounded-2xl border border-line bg-card px-3 text-sm" value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment | '')} aria-label="Filtrar por equipamento">
          <option value="">Todos os equipamentos</option>
          {EQUIPMENT_LIST.map((m) => (
            <option key={m} value={m}>
              {EQUIPMENT_LABELS[m]}
            </option>
          ))}
        </select>
      </div>
      <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-5 accent-[var(--app-accent)]" />
        Mostrar arquivados
      </label>

      {all && list.length === 0 && (
        <EmptyState icon={Dumbbell} title="Nenhum exercício encontrado">
          Ajuste a busca ou os filtros, ou cadastre um novo exercício.
        </EmptyState>
      )}
      <ul className="mt-2 flex flex-col gap-2">
        {list.map((e) => (
          <li key={e.id}>
            <Link to={`/exercicios/${e.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-card p-3 active:bg-card-hover">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate font-semibold">
                  {e.name}
                  {e.archived && <Archive className="size-4 text-warning" aria-label="arquivado" />}
                  {e.unavailable && <span className="text-xs font-normal text-warning">(indisponível)</span>}
                </div>
                <div className="truncate text-sm text-muted">
                  {MUSCLE_LABELS[e.primaryMuscle]} · {e.equipment.map((x) => EQUIPMENT_LABELS[x]).join(', ') || '—'}
                </div>
              </div>
              {e.mediaId && <Video className="size-5 text-accent-text" aria-label="possui vídeo" />}
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
