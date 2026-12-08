"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

function createController() {
  let active = false;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => active,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setActive: (requested: boolean) => {
      const next = requested;
      if (next === active) return;
      active = next;
      listeners.forEach((listener) => listener());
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

export function useAppTourImmersionController() {
  const controller = useContext(Context);
  if (!controller) throw new Error("App tour immersion requires AppTourImmersionProvider.");
  return controller;
}

export function useAppTourImmersive() {
  const controller = useContext(Context) ?? inactive;
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, getServerSnapshot);
}
