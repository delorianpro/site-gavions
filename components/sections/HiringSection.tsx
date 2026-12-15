import { FeatureCard } from "@/components/ui/FeatureCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import styles from "@/components/ui/Primitives.module.css";
import sectionStyles from "./HiringSection.module.css";

export function HiringSection() {
  return (
    <section className={styles.section} id="contratacao">
      <div className={styles.wrap}>
        <SectionHeading eyebrow="Contratação" title="Simples de contratar, previsível de pagar" />
        <div className={`${styles.grid} ${sectionStyles.cards}`}>
          <FeatureCard className={sectionStyles.card} delay={0} icon="shield" title="Proteção sob medida">Um especialista técnico identifica as vulnerabilidades do seu imóvel e desenvolve um projeto de segurança personalizado.</FeatureCard>
          <FeatureCard className={sectionStyles.card} delay={70} icon="video" title="Com ou sem câmeras">A Gavions fornece tudo o que for necessário para sua proteção: câmeras, sirenes, refletores e conexão à internet. Já possui câmeras? Aproveitamos suas câmeras compatíveis para reduzir custos.</FeatureCard>
          <FeatureCard className={sectionStyles.card} delay={140} icon="calendar" title="Mensalidade por imóvel">Valor mensal fixo, com vencimento à sua escolha. Imóveis com o mesmo vencimento são reunidos em uma única fatura.</FeatureCard>
          <FeatureCard className={sectionStyles.card} delay={210} icon="receipt" title="Pagamento sem complicação">Pague via Pix com QR Code. Receba sua fatura por e-mail e WhatsApp antes, no dia e, se estiver em aberto, após o vencimento.</FeatureCard>
        </div>
      </div>
    </section>
  );
}
