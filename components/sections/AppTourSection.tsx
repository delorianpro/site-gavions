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
    <section className={`${shared.section} ${shared.alt}`} id="app">
      <div className={shared.wrap}>
        <SectionHeading eyebrow="O app" title="A segurança da empresa na palma da mão" description="Simples para quem não tem tempo de ficar olhando câmera. No Android, no iPhone e no navegador do computador." />
        <AppTourTabs panels={[
          { id: "inicio", summary: "Controle sem complicação", label: "Início", icon: <Icon name="home" />, heading: "Controle sem complicação", copy: (<>
            <ul className={shared.ticks}>
              <li>Status da proteção em segundos.</li>
              <li>Alertas e vídeos com um toque.</li>
              <li>Registro de quem mexeu na proteção.</li>
              <li>Últimas atividades sempre à mão.</li>
            </ul>
          </>), screen: <HomeScreen /> },
          { id: "cameras", summary: "Veja de perto, mesmo de longe", label: "Câmeras", icon: <Icon name="video" />, heading: "Veja de perto, mesmo de longe", copy: (<>
            <ul className={shared.ticks}>
              <li>Visualize todas as câmeras em um só lugar.</li>
              <li>Controle a proteção de cada área individualmente.</li>
              <li>Confira detalhes com zoom, áudio e captura de imagens.</li>
              <li>Encontre ocorrências sem perder horas procurando gravações.</li>
            </ul>
          </>), screen: <CamerasScreen /> },
          { id: "alertas", summary: "Sua atenção no que realmente importa", label: "Alertas", icon: <Icon name="bell" />, heading: "Sua atenção no que realmente importa", copy: (<>
            <ul className={shared.ticks}>
              <li>Personalize os alertas conforme sua necessidade.</li>
              <li>Encontre ocorrências por câmera ou tipo de detecção.</li>
              <li>Identifique rapidamente os alertas que precisam de atenção.</li>
              <li>Baixe e compartilhe vídeos quando precisar.</li>
            </ul>
          </>), screen: <AlertsScreen /> },
          { id: "protecao", summary: "Sua rotina muda. A proteção acompanha.", label: "Proteção", icon: <Icon name="shield" />, heading: "Sua rotina muda. A proteção acompanha.", copy: (<>
            <ul className={shared.ticks}>
              <li>Programe a proteção conforme seus horários.</li>
              <li>Adapte a segurança a feriados, férias e eventos.</li>
              <li>Assuma o controle manual quando precisar.</li>
              <li>Pause a proteção com retorno programado.</li>
            </ul>
          </>), screen: <ProtectionScreen /> },
          { id: "imoveis", summary: "Vários endereços. Uma só gestão.", label: "Vários imóveis", icon: <Icon name="layers" />, heading: "Vários endereços. Uma só gestão.", copy: (<>
            <ul className={shared.ticks}>
              <li>Acompanhe todos os imóveis em um único painel.</li>
              <li>Identifique onde é preciso agir primeiro.</li>
              <li>Alterne entre unidades sem complicação.</li>
              <li>Defina quem pode acessar cada imóvel.</li>
            </ul>
          </>), screen: <PropertiesScreen /> }
        ]} />
        <p className={styles.tourNote}>Telas ilustrativas. Nomes, números e imagens são exemplos.</p>
      </div>
    </section>
  );
}
