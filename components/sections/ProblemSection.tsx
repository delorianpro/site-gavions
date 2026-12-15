import { Icon, type IconName } from "@/components/icons/Icon";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import styles from "@/components/ui/Primitives.module.css";
import sectionStyles from "./ProblemSection.module.css";

const concerns: { icon: IconName; question: string; problem: string; solution: string }[] = [
  {
    icon: "layers",
    question: "Já tenho câmeras e alarme. Por que preciso da Gavions?",
    problem: "Ter equipamentos de segurança não significa que eles trabalhem juntos para impedir uma invasão.",
    solution: "Câmeras, inteligência artificial, sirenes, refletores e notificações trabalham de forma integrada para identificar ameaças e reagir automaticamente.",
  },
  {
    icon: "eye-off",
    question: "Quem protege minha empresa enquanto eu durmo?",
    problem: "Não é possível acompanhar todas as câmeras durante todas as horas do dia e da noite.",
    solution: "A inteligência Gavions analisa as imagens continuamente e reage a ocorrências nos períodos de proteção, sem depender da sua atenção.",
  },
  {
    icon: "bell",
    question: "É uma ameaça real ou só mais um alarme falso?",
    problem: "Alertas provocados por sombras, chuva e movimentos irrelevantes podem fazer você perder a confiança no sistema.",
    solution: "A inteligência Gavions diferencia pessoas, veículos e animais, reduzindo alertas desnecessários.",
  },
  {
    icon: "camera",
    question: "Se uma câmera parar de funcionar, vou ficar sabendo?",
    problem: "Uma falha pode passar despercebida por dias e ser descoberta justamente quando você mais precisa das imagens.",
    solution: "A Central Gavions monitora continuamente o funcionamento dos equipamentos, identificando falhas e acompanhando sua resolução.",
  },
  {
    icon: "cloud-off",
    question: "Se a internet cair, minha empresa fica desprotegida?",
    problem: "Em sistemas que dependem da internet para detectar ameaças e reagir, uma falha de conexão pode comprometer a proteção.",
    solution: "A gravação, a detecção, a sirene e os refletores continuam funcionando no local, mesmo sem internet.",
  },
  {
    icon: "calendar",
    question: "Será que alguém lembrou de ativar a proteção?",
    problem: "Quando a proteção depende de uma ação manual, um simples esquecimento pode deixar sua empresa desprotegida.",
    solution: "A proteção é ativada e desativada automaticamente, conforme os horários programados, adaptando-se à rotina da empresa, aos feriados e às férias.",
  },
];

export function ProblemSection() {
  return (
    <section className={styles.section} id="problema">
      <div className={styles.wrap}>
        <SectionHeading eyebrow="O problema" title="Ter câmera não é o mesmo que estar protegido" />
        <div className={sectionStyles.cards}>
          {concerns.map(({ icon, question, problem, solution }, index) => (
            <Reveal as="article" delay={index * 70} className={`${styles.card} ${sectionStyles.card}`} key={question}>
              <span className={sectionStyles.icon}><Icon name={icon} /></span>
              <h3 className={sectionStyles.question}>{question}</h3>
              <p>{problem}</p>
              <div className={sectionStyles.solution}>
                <h4>Com a Gavions</h4>
                <p>{solution}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
