import { ExternalLink } from 'lucide-react';
import { Card, PageHeader, SectionTitle } from '@/components/common/ui';

interface Ref {
  topic: string;
  title: string;
  links: string[];
  doi?: string;
  use: string;
}

/** Lista exata das referências do programa. Nada aqui é inventado. */
const SCIENTIFIC: Ref[] = [
  {
    topic: 'American College of Sports Medicine — 2026',
    title:
      'Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/41843416/', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/'],
    doi: '10.1249/MSS.0000000000003897',
    use: 'Referência geral sobre prescrição de exercícios resistidos, frequência, volume, hipertrofia e progressão.',
  },
  {
    topic: 'NSCA e CSCCa — Retorno ao treinamento',
    title: 'Joint Consensus Guidelines for Transition Periods: Safe Return to Training Following Inactivity.',
    links: ['https://www.nsca.com/about-us/position-statements/safe-return-to-training/'],
    use: 'Controle de volume e intensidade na readaptação. Observação: diretrizes desenvolvidas principalmente para populações atléticas.',
  },
  {
    topic: 'Full Body versus treino dividido — 2024',
    title: 'Efficacy of Split Versus Full-Body Resistance Training on Strength and Muscle Growth: A Systematic Review With Meta-Analysis.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/38595233/'],
    use: 'Organização das diferentes divisões de treinamento.',
  },
  {
    topic: 'Intervalos de descanso — 2024',
    title:
      'Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/39205815/'],
    doi: '10.3389/fspor.2024.1429789',
    use: 'Intervalos adequados entre séries.',
  },
  {
    topic: 'Proximidade da falha muscular — 2024',
    title:
      'Exploring the Dose-Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/38970765/'],
    use: 'Orientação de esforço e repetições em reserva (RIR). Os próprios autores tratam os resultados como exploratórios.',
  },
  {
    topic: 'Falha muscular — Revisão sistemática',
    title: 'Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/36334240/'],
    use: 'Fundamenta não tornar a falha muscular obrigatória.',
  },
  {
    topic: 'Proteínas e hipertrofia — Morton et al.',
    title:
      'A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/28698222/'],
    use: 'Usada apenas para orientações educativas gerais de alimentação — sem prescrição individualizada.',
  },
  {
    topic: 'Organização Mundial da Saúde',
    title: 'Diretrizes de atividade física.',
    links: ['https://www.who.int/initiatives/behealthy/physical-activity/'],
    use: 'Contexto sobre musculação, atividade aeróbica e saúde geral.',
  },
];

const APP_CHOICES = [
  'Programa de 12 semanas em 3 fases de 4 semanas, adaptado aos equipamentos disponíveis na academia (estação multifuncional, halteres, barras, caneleiras, polia, esteira e bicicleta). A duração é editável e o avanço nunca é automático.',
  'Fases 1 e 2: Full Body A/B em três dias não consecutivos, alternando ABA e BAB. Fase 3: Upper/Lower em quatro dias, com a opção de manter Full Body em três dias.',
  'Semana 1 com a 2ª série opcional; nas semanas 3–4, sugestão manual de evoluir para 10–12 repetições nos compostos e 12–15 nos isolados.',
  'Faixas e descansos: compostos 8–12 repetições com 120 s, isolados 10–15 com 90 s, panturrilhas 12–20, prancha em segundos e abdômen com 60 s — todos personalizáveis.',
  'RIR 3–4 na Fase 1, 2–3 na Fase 2 e cerca de 2 na Fase 3. A falha muscular nunca é exigida.',
  'A seleção de exercícios, as alternativas sugeridas e a ordem nas fichas. Alternativas não são biomecanicamente idênticas.',
  'A contagem de “séries diretas” considera apenas o músculo principal de cada exercício; séries unilaterais contam uma vez (os dois lados formam uma série).',
];

function LinkOut({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1.5 break-all text-sm text-accent-text underline underline-offset-2"
    >
      <ExternalLink className="size-4 shrink-0" aria-hidden />
      {href.replace(/^https:\/\//, '')}
    </a>
  );
}

export default function ReferencesPage() {
  return (
    <div className="animate-fade-in">
      <PageHeader title="Referências" back />
      <p className="text-sm text-muted">
        Estas publicações fundamentam o programa. As fichas são uma aplicação prática de princípios gerais, não prescrições retiradas
        diretamente dos estudos. Os links abrem fora do app e precisam de internet; o restante do MyTraining funciona
        offline.
      </p>

      <SectionTitle>Evidências científicas</SectionTitle>
      <ul className="flex flex-col gap-3">
        {SCIENTIFIC.map((r) => (
          <li key={r.title}>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-accent-text">{r.topic}</p>
              <p className="mt-1 font-medium" lang="en">
                {r.title}
              </p>
              <p className="mt-2 text-sm text-muted">{r.use}</p>
              <div className="mt-1 flex flex-col">
                {r.links.map((l) => (
                  <LinkOut key={l} href={l} />
                ))}
                {r.doi && <p className="text-xs text-muted">DOI: {r.doi}</p>}
              </div>
            </Card>
          </li>
        ))}
      </ul>

      <SectionTitle>Escolhas deste aplicativo</SectionTitle>
      <Card>
        <p className="text-sm text-muted">
          Os itens abaixo são decisões práticas de programação do MyTraining, inspiradas nas referências, mas não são regras universais
          estabelecidas pelos estudos. Outras escolhas também podem funcionar.
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
          {APP_CHOICES.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Card>

      <SectionTitle>Documentação técnica</SectionTitle>
      <Card>
        <p className="text-sm text-muted">Tecnologias usadas: React, TypeScript, Vite, Tailwind CSS, Dexie.js (IndexedDB), Workbox e Lucide.</p>
        <div className="mt-1 flex flex-col">
          <LinkOut href="https://webkit.org/blog/14403/updates-to-storage-policy/" />
        </div>
      </Card>
    </div>
  );
}
