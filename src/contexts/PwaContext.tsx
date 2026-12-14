import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db } from '@/db';

/**
 * Registro do Service Worker e controle de atualização.
 * A atualização só é aplicada quando o usuário tocar em "Atualizar" — e nunca
 * durante um treino ativo (a interface bloqueia essa ação).
 */
interface PwaState {
  needRefresh: boolean;
  offlineReady: boolean;
  swSupported: boolean;
  applyUpdate: () => Promise<void>;
  dismissUpdate: () => void;
  checkForUpdate: () => Promise<void>;
}

const PwaCtx = createContext<PwaState>({
  needRefresh: false,
  offlineReady: false,
  swSupported: false,
  applyUpdate: async () => {},
  dismissUpdate: () => {},
  checkForUpdate: async () => {},
});

export function PwaProvider({ children }: { children: ReactNode }) {
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setRegistration(reg);
    },
    onOfflineReady() {
      void db.meta.put({ key: 'offlineReadyAt', value: Date.now() });
    },
  });

  // Se o app já está controlado por um SW com precache, ele está pronto offline.
  useEffect(() => {
    if (!swSupported) return;
    void navigator.serviceWorker.ready.then(async () => {
      if (navigator.serviceWorker.controller && (await isPrecached())) setOfflineReady(true);
    });
  }, [swSupported, setOfflineReady]);

  const value: PwaState = {
    needRefresh,
    offlineReady,
    swSupported,
    applyUpdate: () => updateServiceWorker(true),
    dismissUpdate: () => setNeedRefresh(false),
    checkForUpdate: async () => {
      if (registration && navigator.onLine) await registration.update().catch(() => {});
    },
  };
  return <PwaCtx.Provider value={value}>{children}</PwaCtx.Provider>;
}

export const usePwa = () => useContext(PwaCtx);

/** Verifica se o shell do aplicativo está no cache do Service Worker. */
export async function isPrecached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const keys = await caches.keys();
    for (const k of keys) {
      if (!k.includes('precache')) continue;
      const cache = await caches.open(k);
      const reqs = await cache.keys();
      if (reqs.some((r) => new URL(r.url).pathname.endsWith('/index.html'))) return true;
    }
  } catch {
    return false;
  }
  return false;
}
