import { CameraScene } from "@/components/app-preview/CameraScene";
import { Icon, type IconName } from "@/components/icons/Icon";
import { BrandImage } from "@/components/ui/BrandImage";
import hero from "@/components/sections/HeroSection.module.css";
import styles from "./HeroScreen.module.css";
import { HeroNotificationTitle } from "./HeroNotificationTitle";

// Illustrative data only. Keep the preview independent of the other app screens.
const demo = {
  company: "Empresa Bazinga",
  avatar: "A",
  time: "22:04",
  protectedAreas: 4,
  activeHours: 323,
  cameras: 5,
  metrics: [
    { value: "5", label: "Câmeras gravando" },
    { value: "1", label: "Alerta em 7 dias" },
    { value: "23,5 M", label: "Análises neste mês" },
  ],
  alerts: [
    { id: "entry-2202", title: "Pessoa detectada", location: "Entrada principal", time: "22:02", duration: "00:09" },
    { id: "entry-2200", title: "Pessoa detectada", location: "Entrada principal", time: "22:00", duration: "00:04" },
  ],
} as const;

const navigation: ReadonlyArray<{ label: string; icon: IconName }> = [
  { label: "Início", icon: "home" },
  { label: "Câmeras", icon: "video" },
  { label: "Proteção", icon: "shield" },
  { label: "Alertas", icon: "bell" },
  { label: "Conta", icon: "account" },
];

function StatusBar() {
  return (
    <div className={styles.statusBar} data-app-status-bar="">
      <span>{demo.time}</span>
      <span className={styles.statusIcons}>
        <Icon name="signal" />
        <svg viewBox="0 0 24 24" className={styles.systemIcon} aria-hidden="true">
          <path d="M3 9a15 15 0 0 1 18 0M6 12a10 10 0 0 1 12 0M9 15a5 5 0 0 1 6 0" />
          <circle cx="12" cy="18" r="1" fill="currentColor" stroke="none" />
        </svg>
        <svg viewBox="0 0 28 16" className={styles.battery} aria-hidden="true">
          <rect x="1" y="2" width="23" height="12" rx="3" />
          <path d="M27 6v4" />
          <rect x="4" y="5" width="16" height="6" rx="1" fill="currentColor" stroke="none" />
        </svg>
      </span>
    </div>
  );
}

function AppHeader() {
  return (
    <div className={styles.header} data-app-header="">
      <div className={styles.brandRow}>
        <BrandImage variant="name" alt="Gavions" />
        <span className={styles.avatar}>{demo.avatar}</span>
      </div>
      <div className={styles.locationRow}>
        <span className={styles.locationIcon}>
          <svg viewBox="0 0 24 24" className={styles.systemIcon} aria-hidden="true">
            <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
        </span>
        <span className={styles.location}>{demo.company}<Icon name="chevron" /></span>
      </div>
    </div>
  );
}

function ProtectionCard() {
  return (
    <div className={styles.protectionCard} data-app-protection="" data-state="protecting">
      <div className={styles.protectionTop}>
        <span className={styles.protectionState}><span className={styles.statusDot} />Protegendo</span>
        <span className={styles.automatic}><Icon name="zap" />Automático</span>
      </div>
      <span className={styles.protectionEmblem}><Icon name="shield" /></span>
      <p className={styles.protectionTitle}>
        Protegendo <strong>{demo.protectedAreas} áreas</strong><br />
        em {demo.company} agora
      </p>
      <p className={styles.activeHours}><Icon name="clock" />{demo.activeHours} horas de vigilância ativa este mês</p>
      <dl className={styles.metrics} data-app-metrics="">
        {demo.metrics.map(metric => (
          <div className={styles.metric} key={metric.label}>
            <dt>{metric.label}</dt>
            <dd>{metric.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ActionCards() {
  return (
    <div className={styles.actions} data-app-actions="">
      <div className={`${styles.actionCard} ${styles.lightsOff}`} data-app-floodlights="" data-state="off">
        <span className={styles.bulbOff}><Icon name="bulb" /></span>
        <span>Refletores<br />desligados</span>
      </div>
      <div className={styles.actionCard} data-app-cameras="">
        <Icon name="video" />
        <span><b className={styles.cameraCount}>{demo.cameras}</b> câmeras</span>
      </div>
      <div className={styles.actionCard} data-app-alerts="" data-state="idle">
        <Icon name="bell" />
        <span>Alertas</span>
      </div>
    </div>
  );
}

function AlertList() {
  return (
    <div className={styles.alerts} data-app-events="">
      <div className={styles.sectionHeading}>
        <p>Últimos alertas</p>
        <span>Ver todos <Icon name="chevron-r" /></span>
      </div>
      <ul className={styles.alertList}>
        {demo.alerts.map(alert => (
          <li className={styles.alert} key={alert.id} data-app-event={alert.id} data-state="pending">
            <div className={styles.thumbnail}>
              <CameraScene background="gate" figure="person" aria-hidden="true" />
              <span className={styles.clipDuration}>{alert.duration}</span>
              <span className={styles.detectionIcon}><Icon name="account" /></span>
            </div>
            <div className={styles.alertDetails}>
              <p>{alert.title}</p>
              <span><Icon name="video" />{alert.location}</span>
              <span><Icon name="clock" /><time>{alert.time}</time></span>
            </div>
            <Icon name="clock" className={styles.pendingIcon} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function BottomNavigation() {
  return (
    <div className={styles.navigation} data-app-navigation="">
      {navigation.map((item, index) => (
        <span className={index === 0 ? styles.selected : undefined} key={item.label} data-active={index === 0}>
          {item.label === "Conta"
            ? <b className={styles.accountAvatar}>{demo.avatar}</b>
            : <Icon name={item.icon} />}
          {item.label}
        </span>
      ))}
    </div>
  );
}

export function HeroScreen() {
  return (
    <>
      <div className={`${hero.push} ${styles.notification}`} data-push="" data-app-notification="">
        <span className={hero.pushIc}><BrandImage variant="icon" alt="" /></span>
        <div className={styles.notificationText}>
          <p className={hero.pushApp}>GAVIONS · AGORA</p>
          <HeroNotificationTitle className={`${hero.pushTitle} ${styles.notificationTitle}`} />
          <p className={`${hero.pushBody} ${styles.notificationBody}`}>{demo.company} · toque para ver o vídeo</p>
        </div>
      </div>
      <div className={styles.app} data-hero-app="">
        <StatusBar />
        <AppHeader />
        <div className={styles.body}>
          <ProtectionCard />
          <ActionCards />
          <AlertList />
        </div>
        <BottomNavigation />
      </div>
    </>
  );
}
