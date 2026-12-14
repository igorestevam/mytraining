import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  type ComponentType,
  type SVGProps,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, Minus, Plus, X } from 'lucide-react';
import { useNavigate } from 'react-router';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'lg' | 'xl';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent font-semibold active:brightness-95 disabled:opacity-40',
  secondary: 'bg-card text-fg border border-line active:bg-card-hover disabled:opacity-40',
  outline: 'bg-transparent text-fg border border-line active:bg-card disabled:opacity-40',
  ghost: 'bg-transparent text-fg active:bg-card disabled:opacity-40',
  danger: 'bg-danger/15 text-danger border border-danger/40 active:bg-danger/25 disabled:opacity-40',
};
const SIZE: Record<Size, string> = {
  sm: 'min-h-10 px-3 text-sm rounded-xl gap-1.5',
  md: 'min-h-12 px-4 text-base rounded-2xl gap-2',
  lg: 'min-h-14 px-5 text-lg rounded-2xl gap-2',
  xl: 'min-h-16 px-6 text-xl rounded-3xl gap-3',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  full?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', icon: Icon, full, className = '', children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-w-0 select-none items-center justify-center text-center leading-tight transition-[transform,background-color,filter] duration-100 active:scale-[0.98] ${VARIANT[variant]} ${SIZE[size]} ${full ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {Icon && <Icon className="size-5 shrink-0" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  icon: Icon,
  className = '',
  variant = 'ghost',
  ...rest
}: Omit<ButtonProps, 'children' | 'icon'> & { label: string; icon: ComponentType<SVGProps<SVGSVGElement>> }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-2xl transition active:scale-95 ${VARIANT[variant]} ${className}`}
      {...rest}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

export function Card({ children, className = '', as: As = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'li' | 'article' }) {
  return <As className={`rounded-3xl border border-line bg-card p-4 ${className}`}>{children}</As>;
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; className?: string }) {
  const tones = {
    neutral: 'bg-surface text-muted border-line',
    accent: 'bg-accent/15 text-accent-text border-accent/30',
    success: 'bg-success/15 text-success border-success/30',
    warning: 'bg-warning/15 text-warning border-warning/30',
    danger: 'bg-danger/15 text-danger border-danger/30',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function ProgressBar({ value, label, className = '' }: { value: number; label?: string; className?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className={`h-2.5 w-full overflow-hidden rounded-full bg-surface ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
      aria-label={label ?? 'Progresso'}
    >
      <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${v}%` }} />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: boolean | string;
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-3 border-b border-transparent bg-bg/90 px-4 pt-safe backdrop-blur-md">
      <div className="flex min-h-14 items-center gap-2 py-2">
        {back && (
          <IconButton
            label="Voltar"
            icon={ChevronLeft}
            className="-ml-2"
            onClick={() => (typeof back === 'string' ? navigate(back) : window.history.length > 1 ? navigate(-1) : navigate('/'))}
          />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <div className="truncate text-sm text-muted">{subtitle}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
    </header>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: ComponentType<SVGProps<SVGSVGElement>>; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 flex size-16 items-center justify-center rounded-3xl bg-card">
        <Icon className="size-8 text-accent-text" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children && <div className="mt-2 max-w-sm text-sm text-muted">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action}
    </div>
  );
}

/** Modal em folha inferior (bottom sheet), acessível e fácil de alcançar com uma mão. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  dismissable?: boolean;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      const el = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panelRef.current;
      el?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose, dismissable]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="presentation">
      <div className="absolute inset-0 bg-[var(--app-overlay)]" onClick={dismissable ? onClose : undefined} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="animate-sheet-in relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border border-line bg-surface shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-center gap-2 px-5 pt-4">
          <h2 id={titleId} className="flex-1 text-lg font-bold">
            {title}
          </h2>
          {dismissable && <IconButton label="Fechar" icon={X} onClick={onClose} className="-mr-2" />}
        </div>
        <div className="overflow-y-auto px-5 pb-4 pt-2">{children}</div>
        {footer && <div className="border-t border-line px-5 pt-3 pb-safe"><div className="pb-3">{footer}</div></div>}
        {!footer && <div className="pb-safe" />}
      </div>
    </div>,
    document.body,
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-14 items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block font-medium">
          {label}
        </label>
        {description && <div className="text-sm text-muted">{description}</div>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 overflow-hidden rounded-full p-0 transition-colors disabled:opacity-40 ${checked ? 'bg-accent' : 'bg-line'}`}
      >
        {/* left/top explícitos: sem eles o Safari posiciona o botão interno a partir
            do centro do <button> e ele escapa do trilho. */}
        <span
          aria-hidden
          className={`pointer-events-none absolute left-1 top-1 block size-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-0'}`}
        />
      </button>
    </div>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  label,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  suffix?: string;
}) {
  const id = useId();
  const clampV = (v: number) => Math.max(min, Math.min(max, v));
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-muted">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <IconButton label={`Diminuir ${label}`} icon={Minus} variant="secondary" onClick={() => onChange(clampV(value - step))} disabled={value <= min} />
        <div className="relative flex-1">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={Number.isFinite(value) ? value : ''}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (e.target.value === '') return;
              if (Number.isFinite(v)) onChange(clampV(Math.round(v)));
            }}
            className="tabular h-11 w-full rounded-2xl border border-line bg-bg px-3 text-center font-semibold"
          />
          {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{suffix}</span>}
        </div>
        <IconButton label={`Aumentar ${label}`} icon={Plus} variant="secondary" onClick={() => onChange(clampV(value + step))} disabled={value >= max} />
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string }>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl border border-line bg-bg p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-xl px-2 text-sm font-medium transition ${value === o.value ? 'bg-accent text-on-accent' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-2xl border border-line bg-bg px-4 py-3 text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none';

export function ListButton({
  icon: Icon,
  title,
  subtitle,
  onClick,
  right,
  danger,
}: {
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  subtitle?: ReactNode;
  onClick?: () => void;
  right?: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition active:bg-card-hover"
    >
      {Icon && <Icon className={`size-5 shrink-0 ${danger ? 'text-danger' : 'text-accent-text'}`} aria-hidden />}
      <span className="min-w-0 flex-1">
        <span className={`block font-medium ${danger ? 'text-danger' : ''}`}>{title}</span>
        {subtitle && <span className="block text-sm text-muted">{subtitle}</span>}
      </span>
      {right}
    </button>
  );
}
