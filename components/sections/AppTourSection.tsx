import { AppTourTabs } from "@/components/app-preview/AppTourTabs";
import { AlertsScreen } from "@/components/app-preview/screens/AlertsScreen";
import { CamerasScreen } from "@/components/app-preview/screens/CamerasScreen";
import { HomeScreen } from "@/components/app-preview/screens/HomeScreen";
import { Icon } from "@/components/icons/Icon";
import { PropertiesScreen } from "@/components/app-preview/screens/PropertiesScreen";
import { ProtectionScreen } from "@/components/app-preview/screens/ProtectionScreen";
import { SectionHeading } from "@/components/ui/SectionHeading";
import shared from "@/components/ui/Primitives.module.css";
import styles from "@/components/sections/AppTourSection.module.css";

export function AppTourSection() {
  return (
    <section className={`${shared.section} ${shared.alt} ${styles.section}`} id="app">
      <div className={shared.wrap}>
        <SectionHeading eyebrow="O app" title="A segurança da empresa na palma da mão" description="Simples para quem não tem tempo de ficar olhando câmera. No Android, no iPhone e no navegador do computador." />
        <AppTourTabs panels={[
          { id: "inicio", summary: "Controle sem complicação", label: "Início", icon: <Icon name="home" />, heading: "Controle sem complicação", copy: (<>
            <ul className={shared.ticks}>
              <li><span className={styles.copyAction}>Saiba em segundos</span> se sua empresa está protegida.</li>
              <li><span className={styles.copyAction}>Acesse alertas e vídeos</span> com um único toque.</li>
              <li><span className={styles.copyAction}>Acompanhe as atividades</span> e saiba quem alterou a proteção e quando.</li>
            </ul>
          </>), screen: <HomeScreen /> },
          { id: "cameras", summary: "Veja de perto, mesmo de longe", label: "Câmeras", icon: <Icon name="video" />, heading: "Veja de perto, mesmo de longe", copy: (<>
            <ul className={shared.ticks}>
              <li><span className={styles.copyAction}>Acompanhe todas as câmeras</span> em um só lugar, de onde estiver.</li>
              <li><span className={styles.copyAction}>Controle individualmente</span> a proteção de cada ambiente.</li>
              <li><span className={styles.copyAction}>Confira cada detalhe</span> com zoom, áudio e captura de imagens.</li>
            </ul>
          </>), screen: <CamerasScreen /> },
          { id: "alertas", summary: "Sua atenção no que realmente importa", label: "Alertas", icon: <Icon name="bell" />, heading: "Sua atenção no que realmente importa", copy: (<>
            <ul className={shared.ticks}>
              <li><span className={styles.copyAction}>Receba os alertas</span> que fazem sentido para sua rotina.</li>
              <li><span className={styles.copyAction}>Encontre ocorrências</span> sem perder horas procurando gravações.</li>
              <li><span className={styles.copyAction}>Identifique rapidamente</span> os alertas que precisam de atenção.</li>
              <li><span className={styles.copyAction}>Baixe e compartilhe vídeos</span> sempre que precisar.</li>
            </ul>
          </>), screen: <AlertsScreen /> },
          { id: "protecao", summary: "Sua rotina muda. A proteção acompanha.", label: "Proteção", icon: <Icon name="shield" />, heading: "Sua rotina muda. A proteção acompanha.", copy: (<>
            <ul className={shared.ticks}>
              <li><span className={styles.copyAction}>Automatize a proteção</span> de acordo com os horários da sua empresa.</li>
              <li><span className={styles.copyAction}>Adapte a segurança</span> a feriados, férias e eventos.</li>
              <li><span className={styles.copyAction}>Assuma o controle</span> manual sempre que precisar.</li>
              <li><span className={styles.copyAction}>Pause sem se preocupar</span> em lembrar de reativar a proteção.</li>
            </ul>
          </>), screen: <ProtectionScreen /> },
          { id: "imoveis", summary: "Vários endereços. Uma só gestão.", label: "Vários imóveis", icon: <Icon name="layers" />, heading: "Vários endereços. Uma só gestão.", copy: (<>
            <ul className={shared.ticks}>
              <li><span className={styles.copyAction}>Gerencie todas as suas unidades</span> em um único painel.</li>
              <li><span className={styles.copyAction}>Saiba onde agir primeiro</span> identificando unidades que precisam de atenção.</li>
              <li><span className={styles.copyAction}>Controle quem tem acesso</span> à segurança de cada unidade.</li>
            </ul>
          </>), screen: <PropertiesScreen /> }
        ]} />
      </div>
    </section>
  );
}
