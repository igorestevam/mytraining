# MyTraining

Assistente pessoal de musculação, **offline-first**, instalável no iPhone como PWA.
Todos os dados ficam no próprio aparelho (IndexedDB). Não há servidor, login,
rastreamento, telemetria nem serviços externos.

## Requisitos

- Node.js 20 ou superior e npm.

## Rodar localmente

```bash
npm install
npm run dev        # servidor de desenvolvimento (sem Service Worker)
npm run build      # typecheck + build de produção em dist/
npm run preview    # serve dist/ em http://localhost:4173 (com Service Worker)
```

Para testar o modo offline, use `npm run build && npm run preview`: o Service
Worker só é gerado no build de produção.

## Testes

```bash
npm test           # testes unitários e de integração (Vitest + fake-indexeddb)
npm run lint       # ESLint (TypeScript + regras de hooks do React)
npm run typecheck  # verificação de tipos
npm run test:e2e   # testes de ponta a ponta (Playwright, sobre o build de produção)
```

Os testes e2e rodam por padrão no Chromium com emulação de iPhone 13
(viewport, toque e user agent). Isso **não equivale ao Safari**. Para incluir o
motor WebKit do Playwright:

```bash
npx playwright install webkit
PW_WEBKIT=1 npm run test:e2e
```

## Publicar na Vercel (hospedagem estática)

1. Envie o projeto para um repositório Git (GitHub, GitLab ou Bitbucket).
2. Na Vercel, crie um projeto importando o repositório. O `vercel.json` já define
   framework Vite, comando `npm run build` e saída `dist`.
3. Não é preciso configurar variáveis de ambiente nem funções serverless.

Alternativa pela CLI: `npx vercel` (pré-visualização) e `npx vercel --prod`.

O `vercel.json` também define: reescrita de rotas para `index.html` (SPA),
`sw.js` e `index.html` sem cache (para as atualizações chegarem), cache longo
para `assets/` com hash, e cabeçalhos de segurança (CSP, `nosniff`,
`Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`). O build também
injeta a CSP como `<meta>`, para valer em qualquer hospedagem estática.

## Instalar no iPhone

1. Abra o endereço publicado no **Safari**, com internet.
2. Toque em **Compartilhar** → **Adicionar à Tela de Início** → **Adicionar**.
3. Abra o MyTraining pelo ícone e aguarde a indicação de que o modo offline está
   preparado (Ajustes → Armazenamento e modo offline).
4. Só então importe vídeos e cadastre dados. No iOS, o app instalado pode ter
   armazenamento separado do Safari.

## Verificar o funcionamento offline

1. Com o app instalado e aberto ao menos uma vez com internet, confira em
   **Ajustes** que o modo offline aparece como preparado.
2. Ative o **modo avião**.
3. Feche o app completamente e abra de novo pela Tela de Início.
4. Navegue pelas abas, inicie um treino, conclua séries e veja um vídeo
   importado. Tudo deve funcionar sem conexão.

## Backup

- **Ajustes → Backup**: backup simples (JSON, sem vídeos) ou completo (ZIP com
  JSON, vídeos, manifesto, versão do formato e data de exportação).
- No iPhone, o arquivo é entregue pela folha de compartilhamento
  ("Salvar em Arquivos").
- A importação valida estrutura, versão, referências, espaço e arquivos, mostra
  um resumo e pede confirmação. A restauração é feita numa única transação: se
  falhar, os dados atuais ficam intactos.

## Arquitetura (resumo)

```
src/
  components/   UI reutilizável (comum, navegação, treino, cronômetros, vídeos, gráficos)
  constants/    rótulos, padrões e limites
  contexts/     toasts, diálogos de confirmação, Service Worker/atualização
  db/           Dexie: schema, migrações, seed idempotente (exercícios e programa de 12 semanas)
  hooks/        consultas reativas ao IndexedDB, wake lock, tema
  pages/        telas (Hoje, Semana, Exercícios, Histórico, Ajustes, Treino ativo, Fases, Guia…)
  services/     regras de negócio puras + transações (treino, cronômetros, agenda,
                estatísticas, vídeos, backup/ZIP, armazenamento)
  styles/       tema (variáveis CSS) e utilitários de safe area
  types/        entidades tipadas
  utils/        datas, formatação, ids, feedback sonoro/tátil
tests/unit      Vitest
tests/e2e       Playwright
scripts/        geração local dos ícones
```

- Cronômetros calculados a partir de timestamps persistidos (`startedAt`,
  `accumulatedActiveMs`, `activeSegmentStartedAt`, `pausedAt`, `endsAt`), nunca
  de contadores em memória: sobrevivem a recarregar, bloquear a tela e fechar o app.
- Sessão ativa única garantida por transação.
- Vídeos guardados como `Blob` no IndexedDB, carregados sob demanda e liberados
  com `URL.revokeObjectURL`.
- ZIP gerado e lido sem carregar todos os vídeos na memória (entradas
  armazenadas sem recompressão, CRC calculado em streaming).
- Atualização do app só quando o usuário toca em "Atualizar" e nunca durante
  um treino; migrações e novos padrões não sobrescrevem dados do usuário.

## Versão 1.1 — fichas para os equipamentos da academia

- Programa de 12 semanas iniciado em 14/12/2026 (Fase 1 em Full Body A/B com
  alternância ABA/BAB; Fase 2 Full Body com mais volume; Fase 3 Upper/Lower em
  4 dias ou Full Body em 3 dias), usando estação multifuncional, halteres,
  barras, caneleiras, polia, esteira e bicicleta.
- Exercícios unilaterais (por braço/perna) com registro de cada lado; a série
  conta uma vez e o descanso completo começa após os dois lados.
- Cronômetro de execução para exercícios isométricos (prancha).
- Semana 1 com a 2ª série opcional; registro posterior de treinos feitos sem o
  cronômetro (duração opcional, fora da média quando não informada).
- Migração versionada e idempotente (`meta.seedVersion` = 2 e
  `meta.programVersion` = 2) com o mesmo banco IndexedDB: fichas padrão intactas
  são atualizadas; fichas personalizadas só são substituídas com autorização
  (guardando cópia "(anterior)"); com treino em andamento a troca é adiada;
  exercícios sem equipamento ficam marcados como indisponíveis (nunca apagados).
  O conteúdo padrão da 1.0 está congelado em `tests/unit/fixtures/v1`.

## Limitações conhecidas

- Não validado em um iPhone físico; os testes automatizados usam Chromium com
  emulação de iPhone. O WebKit do Playwright não pôde ser baixado no ambiente
  em que o projeto foi construído.
- O iOS pode apagar dados de sites/PWAs em situações de pouco espaço ou longos
  períodos sem uso, mesmo com armazenamento persistente. Faça backups.
- O Safari não oferece vibração (`navigator.vibrate`) e não executa código em
  segundo plano: o fim do descanso é sinalizado quando o app está aberto; ao
  voltar, o cronômetro mostra o tempo correto.
- Formatos de vídeo dependem do aparelho (recomendado MP4 H.264/AAC). Não há
  conversão de formato.
- ZIP sem ZIP64: backups completos são limitados a ~4 GB.
