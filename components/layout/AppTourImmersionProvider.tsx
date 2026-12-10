"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

function createController() {
  const active = new Set<string>();
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const scoped = new Map<string, { getSnapshot: () => boolean; subscribe: typeof subscribe; setActive: (requested: boolean) => void }>();
  return {
    getSnapshot: () => active.size > 0,
    subscribe,
    setActive: (requested: boolean) => {
      if (requested || !active.size) return;
      active.clear();
      listeners.forEach((listener) => listener());
    },
    forSource: (source: string) => {
      if (!scoped.has(source)) scoped.set(source, {
        getSnapshot: () => active.has(source),
        subscribe,
        setActive: (requested: boolean) => {
          if (requested === active.has(source)) return;
          if (requested) active.add(source); else active.delete(source);
          listeners.forEach(listener => listener());
        },
      });
      return scoped.get(source)!;
    },
  };
}

const Context = createContext<ReturnType<typeof createController> | null>(null);
const getServerSnapshot = () => false;
const inactive = { getSnapshot: getServerSnapshot, subscribe: () => () => {} };

export function AppTourImmersionProvider({ children }: { children: ReactNode }) {
  const [controller] = useState(createController);
  useEffect(() => {
    return () => controller.setActive(false);
  }, [controller]);
  return <Context.Provider value={controller}>{children}</Context.Provider>;
}

export function useAppTourImmersionController(source = "tour") {
  const controller = useContext(Context);
  if (!controller) throw new Error("App tour immersion requires AppTourImmersionProvider.");
  return controller.forSource(source);
}

export function useAppTourImmersive() {
  const controller = useContext(Context) ?? inactive;
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, getServerSnapshot);
}
