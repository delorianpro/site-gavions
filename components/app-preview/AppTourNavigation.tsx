"use client";

import { createContext, useContext, type ReactNode } from "react";

export type AppTourStepId = "inicio" | "cameras" | "alertas" | "protecao" | "imoveis";

export const AppTourNavigationContext = createContext<{
  activeId: AppTourStepId;
  navigate: (id: AppTourStepId) => void;
} | null>(null);

export function useAppTourNavigation() {
  return useContext(AppTourNavigationContext);
}

export function AppTourControl({ target, label, className, children }: {
  target: AppTourStepId;
  label: string;
  className: string;
  children: ReactNode;
}) {
  const tour = useAppTourNavigation();
  return tour ? (
    <button type="button" className={className} aria-label={label}
      onClick={() => tour.navigate(target)}>{children}</button>
  ) : <span className={className}>{children}</span>;
}
