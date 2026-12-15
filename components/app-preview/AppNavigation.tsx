"use client";

import { Icon } from "@/components/icons/Icon";
import { AppAvatar } from "./AppAvatar";
import { useAppTourNavigation, type AppTourStepId } from "./AppTourNavigation";
import styles from "./AppChrome.module.css";

const items = [
  { id: "inicio", label: "Início", icon: "home" },
  { id: "cameras", label: "Câmeras", icon: "video" },
  { id: "alertas", label: "Alertas", icon: "bell" },
  { id: "protecao", label: "Proteção", icon: "shield" },
  { id: "conta", label: "Conta", icon: "account" },
] as const;

export function AppNavigation({ active }: { active: 0 | 1 | 2 | 3 | 4 }) {
  const tour = useAppTourNavigation();

  return (
    <nav className={styles.appNav} aria-label="Navegação do aplicativo demonstrativo">
      {items.map((item, index) => {
        const selected = tour ? tour.activeId === item.id : active === index;
        const account = item.id === "conta";
        return tour && !account ? (
          <button key={item.id} type="button" className={selected ? styles.on : undefined}
            aria-current={selected ? "page" : undefined} data-app-navigation={item.id}
            onClick={() => tour.navigate(item.id as AppTourStepId)}>
            <Icon name={item.icon} />{item.label}
          </button>
        ) : (
          <span key={item.id} className={selected ? styles.on : undefined}
            role={account ? "img" : undefined} aria-label={account ? item.label : undefined}>
            {account ? <AppAvatar /> : <><Icon name={item.icon} />{item.label}</>}
          </span>
        );
      })}
    </nav>
  );
}
