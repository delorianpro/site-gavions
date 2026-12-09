import { AppPropertiesHeader } from "@/components/app-preview/AppPropertiesHeader";
import { tourDemo as demo } from "@/components/app-preview/tourDemo";
import { Icon } from "@/components/icons/Icon";
import chrome from "@/components/app-preview/AppChrome.module.css";
import styles from "@/components/app-preview/AppWidgets.module.css";

export function PropertiesScreen() {
  return <div className={chrome.app}>
    <AppPropertiesHeader />
    <div className={`${chrome.appBody} ${styles.portfolioBody}`}>
      <div>
        <p className={styles.portfolioEyebrow}><Icon name="grid" />Painel de imóveis</p>
        <p className={styles.portfolioTitle}>Sua proteção, em conjunto</p>
        <p className={styles.portfolioNow}>Protegendo 10 de 17 áreas agora</p>
      </div>
      <div className={styles.kpis}>
        <span><Icon name="shield" /><b>2/3</b>Protegidos</span>
        <span><Icon name="video" /><b>17/17</b>Câmeras gravando</span>
        <span><Icon name="bell" /><b>23</b>Alertas · 7 dias</span>
      </div>
      <p className={styles.portfolioHours}><Icon name="clock" /><span><b>412 h</b> de vigilância ativa neste mês</span></p>
      <div className={styles.attention}>
        <b>Precisam de atenção</b><span><Icon name="bell" />{demo.properties.reduce((total, property) => total + property.pending, 0)} alertas aguardando revisão<Icon name="chevron-r" /></span>
      </div>
      <div className={styles.secTitle}><span><Icon name="building" />Seus imóveis</span><span>3</span></div>
      <div className={styles.searchVisual}>
        <svg className={styles.searchIcon} viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" /></svg>Buscar imóvel
      </div>
      <div className={styles.propertyFilters}><span>Todos 3</span><span>Atenção 2</span><span>Com alertas 3</span></div>
      <div className={styles.propertyList}>
        {demo.properties.map(property => <div className={`${styles.pcard} ${property.protected ? "" : styles.warn}`} key={property.name}>
          <div className={styles.propertyHeading}><Icon name={property.icon} /><b>{property.name}</b><Icon name="arrow" /></div>
          <div className={styles.propertyStatus}>
            <span><Icon name={property.protected ? "shield" : "shield-off"} />{property.protected ? "Protegendo" : "Sem proteção"}</span>
            <span>{property.selected ? "Selecionado" : property.name === "Unidade Batel" ? "2 alertas a revisar" : ""}</span>
          </div>
          <div className={styles.propertyStats}>
            <span><Icon name="video" />{property.cameras}/{property.cameras}</span><span><Icon name="bell" />{property.alerts} alertas</span><span><Icon name="clock" />{property.hours} h</span>
          </div>
          <div className={styles.propertyActions}><span><Icon name="video" />Câmeras</span><span><Icon name="shield" />Proteção</span></div>
        </div>)}
      </div>
    </div>
  </div>;
}
