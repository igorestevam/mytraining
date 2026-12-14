import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Sheet, inputClass } from '@/components/common/ui';

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Exige digitar este texto para confirmar (confirmação reforçada). */
  requireText?: string;
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  danger?: boolean;
  primary?: boolean;
}

export interface ChoiceOptions<T extends string> {
  title: string;
  message?: ReactNode;
  options: ChoiceOption<T>[];
  cancelLabel?: string;
}

interface DialogApi {
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  choose: <T extends string>(o: ChoiceOptions<T>) => Promise<T | null>;
}

const DialogCtx = createContext<DialogApi | null>(null);

type State =
  | { kind: 'confirm'; opts: ConfirmOptions }
  | { kind: 'choice'; opts: ChoiceOptions<string> }
  | null;

export function DialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(null);
  const [typed, setTyped] = useState('');
  const resolver = useRef<((v: unknown) => void) | null>(null);

  const close = useCallback((value: unknown) => {
    resolver.current?.(value);
    resolver.current = null;
    setState(null);
    setTyped('');
  }, []);

  const api = useMemo<DialogApi>(
    () => ({
      confirm: (opts) =>
        new Promise<boolean>((resolve) => {
          resolver.current?.(false);
          resolver.current = resolve as (v: unknown) => void;
          setTyped('');
          setState({ kind: 'confirm', opts });
        }),
      choose: <T extends string>(opts: ChoiceOptions<T>) =>
        new Promise<T | null>((resolve) => {
          resolver.current?.(null);
          resolver.current = resolve as (v: unknown) => void;
          setState({ kind: 'choice', opts: opts as ChoiceOptions<string> });
        }),
    }),
    [],
  );

  return (
    <DialogCtx.Provider value={api}>
      {children}
      {state?.kind === 'confirm' && (
        <Sheet
          open
          title={state.opts.title}
          onClose={() => close(false)}
          footer={
            <div className="flex flex-col gap-2">
              <Button
                variant={state.opts.danger ? 'danger' : 'primary'}
                size="lg"
                full
                disabled={!!state.opts.requireText && typed.trim().toUpperCase() !== state.opts.requireText.toUpperCase()}
                onClick={() => close(true)}
              >
                {state.opts.confirmLabel ?? 'Confirmar'}
              </Button>
              <Button variant="secondary" size="lg" full onClick={() => close(false)} data-autofocus>
                {state.opts.cancelLabel ?? 'Voltar'}
              </Button>
            </div>
          }
        >
          <div className="text-muted">{state.opts.message}</div>
          {state.opts.requireText && (
            <label className="mt-4 block">
              <span className="mb-1 block text-sm">
                Digite <strong className="text-fg">{state.opts.requireText}</strong> para confirmar:
              </span>
              <input
                className={inputClass}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoCapitalize="characters"
                autoComplete="off"
                aria-label={`Digite ${state.opts.requireText} para confirmar`}
              />
            </label>
          )}
        </Sheet>
      )}
      {state?.kind === 'choice' && (
        <Sheet open title={state.opts.title} onClose={() => close(null)}>
          {state.opts.message && <div className="mb-4 text-muted">{state.opts.message}</div>}
          <div className="flex flex-col gap-2">
            {state.opts.options.map((o, i) => (
              <button
                key={o.value}
                type="button"
                data-autofocus={i === 0 ? true : undefined}
                onClick={() => close(o.value)}
                className={`min-h-14 rounded-2xl border px-4 py-3 text-left transition active:scale-[0.99] ${
                  o.primary
                    ? 'border-accent bg-accent text-on-accent'
                    : o.danger
                      ? 'border-danger/40 bg-danger/10 text-danger'
                      : 'border-line bg-card'
                }`}
              >
                <span className="block font-semibold">{o.label}</span>
                {o.description && (
                  <span className={`block text-sm ${o.primary ? 'text-on-accent/80' : 'text-muted'}`}>{o.description}</span>
                )}
              </button>
            ))}
            <Button variant="ghost" size="lg" full onClick={() => close(null)}>
              {state.opts.cancelLabel ?? 'Cancelar'}
            </Button>
          </div>
        </Sheet>
      )}
    </DialogCtx.Provider>
  );
}

export function useDialog(): DialogApi {
  const ctx = useContext(DialogCtx);
  if (!ctx) throw new Error('DialogProvider ausente');
  return ctx;
}
