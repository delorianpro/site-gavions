# Faixas mobile e badges desktop de Natal/Ano Novo

Abaixo de 640 px, a decoração é uma faixa horizontal no topo da página,
imediatamente acima do header. A partir de 640 px, continuam os badges verticais
com cordão, com as mesmas imagens, dimensões e posições anteriores.
`HolidayRibbon` e seu alias `HolidayBadge` continuam disponíveis.

## Calendário e relógio

O calendário está em `lib/holiday-ribbons.ts`. Os instantes usam ISO 8601 com
`-03:00`, correspondente ao horário de Brasília (`America/Sao_Paulo`) nestas
datas. O fuso local do visitante não participa da decisão.
Os intervalos incluem o início e excluem o fim:

| Arte | Início em Brasília | Fim em Brasília |
| --- | --- | --- |
| Natal | 21/12/2026 00h00 | 31/12/2026 00h00 |
| Ano Novo | 31/12/2026 00h00 | 07/01/2027 00h00 |

Não há intervalo nem sobreposição na troca. As funções do calendário e todo o
relógio em `lib/holiday-ribbon-clock.ts` foram preservados. A única alteração
na configuração são os caminhos e dimensões das duas imagens mobile.

O navegador confirma o período após a hidratação. O snapshot do servidor e o
primeiro snapshot de hidratação são nulos: o HTML estático não contém decoração,
imagens comemorativas ou preloads. Apenas a arte do período ativo é montada.
Sem JavaScript, nenhuma decoração aparece. Fora dos períodos não há wrapper,
espaço reservado ou requisições das artes comemorativas.

O relógio compartilhado agenda a próxima fronteira com `setTimeout`, limitado
a 60 segundos por agendamento para acompanhar correções do relógio e evitar
overflow em visitas muito anteriores a dezembro. Retorno à aba, foco da janela
e restauração pelo histórico reavaliam o calendário. Timers e listeners são
limpos na desmontagem. A ativação, troca e retirada funcionam com a página
aberta. A referência continua sendo o relógio do dispositivo.

## Imagens e carregamento

Os WebP são servidos diretamente de `public/ribbons/`, com `unoptimized`, sem
recorte, rotação, distorção, recoloração ou reexportação. Transparência e
ondulação inferior das faixas são preservadas.

| Arte | Resolução da tela | Arquivo | Dimensões originais |
| --- | --- | --- | --- |
| Natal mobile | < 640 px | `faixa-mobile-natal.webp` | 2169 × 252 px |
| Ano Novo mobile | < 640 px | `faixa-mobile-ano-novo.webp` | 2104 × 228 px |
| Natal desktop | ≥ 640 px | `badge-feliz-natal.webp` | 887 × 1774 px |
| Ano Novo desktop | ≥ 640 px | `badge-feliz-ano-novo.webp` | 887 × 1774 px |

Um único `<picture>` com `<source media="(width < 640px)">` seleciona a faixa
mobile com suas dimensões originais. O `<img>` usa o badge desktop como fallback.
O navegador carrega somente a imagem correspondente ao período e à resolução;
ao redimensionar, troca a arte sem recarregar a página ou reiniciar o relógio.
Os antigos `badge-natal-mobile.webp` e `badge-ano-novo-mobile.webp` permanecem
no diretório, mas não são usados nem solicitados pelo componente.

| Arquivo | SHA-256 |
| --- | --- |
| `faixa-mobile-natal.webp` | `e375de7edc709baba56f4c91e00efa7a3938096991091aceefd655afd97eee5e` |
| `faixa-mobile-ano-novo.webp` | `63f6c58e304109ac7b91729ef08c6827547a6f3241ff7f7dacbad38a8060251b` |
| `badge-feliz-natal.webp` | `23e3561dcdde0d7a637f689e352b6bbc046ba20234daf729d6c47e8eaf3d5b7b` |
| `badge-feliz-ano-novo.webp` | `6ed0a5198dd771bebe879b3abe917219df3243af5108ce3f1c94d33de2f6263b` |

## Estrutura e posicionamento

`app/page.tsx` monta uma única instância de `HolidayRibbon` antes de `SiteHeader`.
A instância anterior dentro de `HeroSection` foi movida para essa posição.
O componente não precisa mais do portal: já é filho direto de `body`, fora do
overflow e do posicionamento da Hero.

No mobile, a faixa ocupa toda a largura, sem margens ou deslocamentos, com
`position: relative` no fluxo normal e altura proporcional à imagem. O header
e todo o conteúdo seguinte descem apenas a altura da faixa. Logo e botões
mantêm seus próprios tamanhos e espaçamentos. A faixa sai da janela ao rolar;
o header conserva seu comportamento sticky. A remoção da arte também remove
seu espaço no fluxo.

No desktop, `.badge` mantém `position: absolute`, relativo à página.
O badge também sai da janela ao rolar. A camada 49 conserva a precedência do
header, de camada 50. Não há links ou elementos focáveis na decoração;
`pointer-events: none` preserva os cliques existentes.

## Fundo original contínuo no mobile

Enquanto uma faixa está ativa abaixo de 640 px, o próprio `.heroBg` se estende
até o topo da faixa. Gradientes, quadriculado e máscara continuam declarados
uma única vez em `HeroSection.module.css`; não há cópia de fundo na faixa,
pseudoelemento com gradientes repetidos ou segunda superfície para alinhar.

`HolidayRibbon.tsx` mede a diferença real entre o topo da Hero e o topo da
faixa, antes da pintura, e fornece `--holiday-hero-background-extension` à
Hero. Um `ResizeObserver` acompanha as dimensões da faixa, da Hero e do header;
um listener de `matchMedia` acompanha a mudança em 640 px. A medida independe
da rolagem. Ela adapta somente o topo do elemento de fundo, sem participar
das alturas, margens ou paddings do conteúdo.

A regra `.hero[data-holiday-background]` libera o overflow somente durante a
faixa mobile. O fundo mantém seu limite inferior original, sua largura, sua
camada e sua máscara. Ao encerrar o período, desmontar a faixa ou passar ao
desktop, o atributo e a variável temporários são removidos, os observadores
são desconectados quando a faixa desmonta e o CSS original volta a valer.

O header continua filho direto de `body`, sem wrapper em torno de faixa,
header e Hero que limite o alcance do sticky. Suas dimensões, seus
espaçamentos e sua integração com a imersão do app não foram alterados.
A faixa continua no fluxo e encostada no topo; a Hero e todas as demais
seções conservam suas posições anteriores ao refinamento do fundo.

A revisão das tentativas manuais não encontrou compensações temporárias
ativas no CSS do header ou nas variáveis das faixas. A margem `-68px` da
Hero pertence ao layout original e foi preservada. As classes independentes
e todos os valores de `HolidayRibbon.module.css` foram mantidos.

## Ajustes manuais independentes no mobile

Edite **`components/layout/HolidayRibbon.module.css`**, no bloco
`@media (width < 640px)`:

- **`.christmasMobileBanner`**: somente a faixa de Natal;
- **`.newYearMobileBanner`**: somente a faixa de Ano Novo.

Cada classe declara seu próprio conjunto de variáveis. Os nomes são iguais,
mas cada valor fica restrito à classe da respectiva arte. Alterar os valores
de Natal não modifica o Ano Novo, nem o desktop.

| Variável em cada classe | Valor inicial | Ajuste |
| --- | --- | --- |
| `--mobile-banner-width` | `100%` | Largura da faixa |
| `--mobile-banner-height` | `auto` | Altura da imagem |
| `--mobile-banner-top` | `0px` | Deslocamento vertical |
| `--mobile-banner-left` | `0px` | Deslocamento horizontal |
| `--mobile-banner-margin-top` | `0px` | Margem superior |
| `--mobile-banner-margin-right` | `0px` | Margem direita |
| `--mobile-banner-margin-bottom` | `0px` | Margem inferior, antes do header |
| `--mobile-banner-margin-left` | `0px` | Margem esquerda |

Mantenha a altura em `auto` para acompanhar a proporção original ao ajustar a
largura. Uma altura explícita usa `object-fit: contain`, preservando os pixels
sem recorte ou distorção, mas pode criar espaço dentro da caixa da imagem.
Margens participam do fluxo e reservam espaço. `top` e `left` deslocam a arte
em relação à sua posição original, sem aumentar esse espaço; ao usá-los,
ajuste também as margens se precisar afastar o header.

Os valores iniciais atendem ao topo zero, largura total e ausência de espaço
extra. No DevTools, selecione `[data-holiday-ribbon]` e altere as variáveis para
experimentar; grave os valores na classe da arte desejada para persistir.

## Medidas desktop preservadas

As variáveis `--badge-*` e as media queries de desktop permanecem no mesmo CSS:

| Largura da tela | Largura do badge | Topo | Afastamento direito |
| --- | --- | --- | --- |
| Exatamente 640 px | 100 px | 50 px | 4 px |
| 641–979 px | 212 px | −100 px | 12 px |
| 980–1359 px | 180 px | −100 px | 8 px |
| 1360–1491 px | 186 px | −100 px | 12 px |
| ≥ 1492 px | 250 px | −100 px | 30 px |

## Prévia em desenvolvimento

Inicie `npm run dev -- --hostname 0.0.0.0 --port 3000` e abra:

| Cenário | URL |
| --- | --- |
| Antes do Natal | `http://127.0.0.1:3000/?holidayAt=2026-12-20T12:00:00-03:00` |
| Início do Natal | `http://127.0.0.1:3000/?holidayAt=2026-12-21T00:00:00-03:00` |
| Natal | `http://127.0.0.1:3000/?holidayAt=2026-12-25T12:00:00-03:00` |
| Troca automática após 10 segundos | `http://127.0.0.1:3000/?holidayAt=2026-12-30T23:59:50-03:00` |
| Ano Novo | `http://127.0.0.1:3000/?holidayAt=2027-01-01T12:00:00-03:00` |
| Encerramento após 10 segundos | `http://127.0.0.1:3000/?holidayAt=2027-01-06T23:59:50-03:00` |
| Após encerramento | `http://127.0.0.1:3000/?holidayAt=2027-01-07T00:00:00-03:00` |

No celular conectado à mesma rede Wi-Fi, use o endereço local da máquina.
Nesta validação, o endereço confirmado foi `192.168.68.62`:

- Natal: `http://192.168.68.62:3000/?holidayAt=2026-12-25T12:00:00-03:00`;
- Ano Novo: `http://192.168.68.62:3000/?holidayAt=2027-01-01T12:00:00-03:00`;
- Fora do período: `http://192.168.68.62:3000/?holidayAt=2027-01-07T00:00:00-03:00`.

Os links de desktop e celular usam o mesmo mecanismo. A resolução da tela
seleciona automaticamente faixa mobile ou badge desktop. O IP local pode
mudar conforme a rede utilizada.

O instante simulado afeta apenas o relógio comemorativo e continua avançando.
Recarregar reinicia a prévia; remover a query volta ao horário real.
Datas inválidas ou sem fuso são ignoradas. Produção ignora `holidayAt`.

## Verificações reproduzíveis

```bash
node scripts/qa/holiday-ribbons.mjs
npm run lint
npx tsc --noEmit
npm run build
```

Com o servidor dev em execução:

```bash
QA_BASE_URL=http://127.0.0.1:3000 \
QA_OUTPUT_DIR=/tmp/holiday-banners-dev \
node scripts/qa/holiday-ribbons-browser.mjs
```

Para produção local, inicie
`npm run start -- --hostname 127.0.0.1 --port 3111` e execute:

```bash
QA_BASE_URL=http://127.0.0.1:3111 \
QA_OUTPUT_DIR=/tmp/holiday-banners-production \
QA_HOLIDAY_MODE=production \
node scripts/qa/holiday-ribbons-browser.mjs
```

A suíte de calendário mantém todas as verificações anteriores: limites com
precisão de milissegundos, timers, retomada, SSR, Strict Mode, prévia e seu
isolamento da produção. Verifica também os WebP mobile, dimensões e canal alfa.

O navegador cobre nove cenários em 21 larguras, incluindo **320, 360, 375, 390,
430, 520, 639 e 640 px**, para ambas as artes. Compara a geometria da Hero e do
header com e sem decoração, descontando somente a altura da faixa no mobile;
verifica também o conteúdo interno do header, transparência, proporção, topo
zero, largura total, ausência de recortes, cliques, saída ao rolar e sticky do
header. No desktop, exige a mesma geometria com e sem badge.

Também verifica troca 639 → 640 → 639 px, cargas novas em mobile, 640 px e
desktop, carregamento exclusivo da imagem adequada, ausência de elementos ou
requisições fora do calendário, três transições por timer, fusos extremos,
prévia dev/produção, console, hidratação, overflow e erros HTTP.

`QA_BADGE_MOBILE_BASELINE` aceita o JSON da referência anterior, comparando a
interface (normalizada pela altura da faixa no mobile) e as dimensões/posições
do badge desde 640 px. `QA_HOLIDAY_BASELINE` mantém a comparação opcional da
Hero original sem decoração. Relatórios e capturas ficam fora do repositório,
no diretório `QA_OUTPUT_DIR`. Nenhum teste altera o relógio do computador,
dados reais ou a produção. Safari/iOS e dispositivos físicos dependem de
validação manual complementar.

## Resultado da validação anterior das faixas

- Calendário e recursos: **26/26 testes aprovados**, com todas as verificações
  anteriores de datas, Brasília, timers, retomada e `holidayAt` preservadas.
- Navegador em desenvolvimento: **216/216 verificações aprovadas**.
- Produção local, após a retomada: **216/216 verificações aprovadas**, incluindo
  comparação com a referência anterior em todas as 21 larguras, até 1920 px.
- As duas artes foram validadas em **320, 360, 375, 390, 430, 520, 639 e 640 px**.
  A partir de 640 px, as dimensões e posições desktop coincidem com a referência.
- Zero erros de console, hidratação ou HTTP na execução final de produção.
- Build de produção, verificação TypeScript do build, lint e `git diff --check`
  aprovados; a página inicial continua estática.

A comparação final **não ignora diferenças nas margens automáticas**. A
exceção provisória para `margin: 0px` foi removida, e a suíte completa passou
com a igualdade de margens preservada. Nove controles negativos confirmaram
que mudanças de margem, posição, largura, altura, fonte, padding, transform
ou translate reprovam a comparação. Uma margem divergente reprova mesmo com
posição e dimensões idênticas.

Na retomada, somente o teste de navegador e esta documentação foram ajustados.
Os hashes dos arquivos da implementação, do CSS e do relógio foram conferidos
antes e depois, preservando o estado encontrado.

Relatórios e capturas:

- Desenvolvimento: `/tmp/holiday-banners-dev/holiday-ribbons-browser/`;
- Produção final: `/tmp/holiday-banners-resume/production/holiday-ribbons-browser/`;
- Calendário: `/tmp/holiday-banners-resume/unit/holiday-ribbons/report.json`;
- Controles negativos: `/tmp/holiday-banners-resume/comparator-negative-controls.json`.

## Validação do fundo compartilhado

O refinamento preserva os valores aprovados das faixas e os estilos do header.
A referência registrada antes da alteração fica em
`/tmp/holiday-shared-background-before/site.json` e inclui a geometria de todas
as seções, do header e do footer nos três estados, em 21 larguras.

Para repetir a validação principal com essa referência:

```bash
QA_BASE_URL=http://127.0.0.1:3000 \
QA_OUTPUT_DIR=/tmp/holiday-shared-background-dev \
QA_HOLIDAY_BACKGROUND_BASELINE=/tmp/holiday-shared-background-before/site.json \
node scripts/qa/holiday-ribbons-browser.mjs
```

Além das verificações anteriores, a suíte exige um único elemento de fundo,
a mesma declaração dos gradientes, o mesmo quadriculado e a mesma máscara.
Mede sua extensão do topo da faixa até o limite inferior da Hero. Confirma
que a extensão desaparece ao encerrar o período e ao cruzar o breakpoint.
A caixa do fundo, cuja extensão é intencional, é verificada separadamente;
as caixas do conteúdo continuam sendo comparadas com a referência original.
As comparações de margens não foram dispensadas.

A suíte de navegação pode ser executada nos dois modos:

```bash
QA_BASE_URL=http://127.0.0.1:3000 \
QA_OUTPUT_DIR=/tmp/holiday-shared-background-dev \
node scripts/qa/holiday-ribbons-navigation.mjs
```

Ela cobre 12 cenários: Natal nas oito larguras solicitadas e em 1440 px,
Ano Novo em 390/639 px e um controle sem campanha ativa. Exercita cliques
reais em Agendar, âncoras longe da Hero, as cinco etapas do app, frames das
transições, saída inferior, reentrada, saída superior e encerramento da
comemoração com a página rolada. O header deve voltar à posição exata de
0 px após terminar sua animação original, sem afrouxar essa comparação.

As verificações do calendário, dos recursos das imagens, do build e do lint
continuam sendo as descritas acima. Para produção, use a origem do servidor
`next start` e `QA_HOLIDAY_MODE=production` na suíte principal. Os testes de
navegação usam relógio instrumentado somente no navegador de teste; não
habilitam `holidayAt` em produção.

Relatórios deste refinamento:

- `/tmp/holiday-shared-background-dev/holiday-ribbons-browser/report.json`;
- `/tmp/holiday-shared-background-dev/holiday-ribbons-navigation/report.json`;
- `/tmp/holiday-shared-background-production/holiday-ribbons-browser/report.json`;
- `/tmp/holiday-shared-background-production/holiday-ribbons-navigation/report.json`;
- `/tmp/holiday-shared-background-production/app-tour-desktop-state/report.json`;
- `/tmp/holiday-shared-background-unit/holiday-ribbons/report.json`.

Resultado final do refinamento:

- Suíte principal: **216/216** em desenvolvimento e **216/216** em produção;
- Navegação/sticky/imersão: **12/12** em cada modo, com transições reais;
- Suíte desktop existente, grupos `geometry,lifecycle`: **39/39**;
- Calendário e imagens: **26/26**, sem alterações no relógio ou nas datas;
- Build, TypeScript, lint e `git diff --check` aprovados;
- Zero erros ou avisos de console, hidratação e HTTP nos relatórios finais;
- Geometria de todas as seções comparada com a referência anterior nos estados
  sem faixa, Natal e Ano Novo, incluindo todas as larguras mobile solicitadas;
- CSS das faixas, CSS do header, estilos globais, montagem da página e módulos
  do calendário conferidos por SHA-256 e preservados.

O resumo consolidado está em
`/tmp/holiday-shared-background-production/summary.json`.

## Revisão da nova arte mobile de Ano Novo

A nova versão de `public/ribbons/faixa-mobile-ano-novo.webp` mantém o caminho
público `/ribbons/faixa-mobile-ano-novo.webp`, as dimensões **2104 × 228 px** e
o canal alfa. Seu SHA-256 foi conferido e atualizado na tabela de imagens.
Os bytes recebidos por HTTP em desenvolvimento e produção local correspondem
a esse mesmo hash, com `Content-Type: image/webp` e `Cache-Control: public,
max-age=0`. O arquivo fornecido pelo usuário não foi reexportado ou substituído.

A decodificação confirmou sRGB, quatro canais, 49.491 pixels totalmente
transparentes e 429.669 parcialmente transparentes. A transparência e a
ondulação são preservadas pelo navegador, com a imagem inteira, altura
proporcional e o mesmo fundo original da Hero.

Resultado desta revisão:

- Calendário e recursos: **26/26**;
- Navegador em desenvolvimento: **216/216**;
- Navegador em produção local: **216/216**;
- Navegação/sticky/imersão: **12/12** em produção e **12/12** na repetição isolada
  em desenvolvimento, sem alterar as verificações dos testes;
- Build de produção, TypeScript, lint e verificações de whitespace aprovados,
  inclusive para os arquivos novos ainda não rastreados pelo Git;
- Zero avisos de console, erros de execução ou HTTP nos relatórios finais.

Uma execução inicial da navegação em desenvolvimento teve timeout ao aguardar
restauração do header num cenário de Natal. A repetição isolada do mesmo teste
passou integralmente. O relatório da execução inicial foi preservado junto
com os resultados finais, sem dispensar verificações ou alterar a aplicação.

As duas artes foram novamente cobertas em 320, 360, 375, 390, 430, 520, 639 e
640 px e nas demais larguras desktop da suíte (21 ao todo). A comparação com
as referências anteriores confirmou proporções, posições, espaçamentos,
carregamento exclusivo, fundo contínuo, calendário de Brasília, trocas por
temporizador, prévia `holidayAt` restrita ao desenvolvimento e restauração do
layout original ao encerrar o período ou voltar ao desktop.

Nesta revisão, somente esta documentação e espaços de uma linha em branco
em `HolidayRibbon.module.css` foram ajustados. Os valores CSS, a implementação,
os testes e os bytes da nova arte permaneceram preservados.

### Revisão da worktree

Os arquivos `badge-natal-mobile.webp` e `badge-ano-novo-mobile.webp` são legados
sem referências na aplicação, no calendário ou nos testes. Continuam em
`public/ribbons/`, conforme já documentado, e não são solicitados pelo site.
São uma limpeza opcional; podem ficar fora do commit da funcionalidade.
Não foram removidos nesta revisão.

Os arquivos novos da funcionalidade, suas quatro imagens ativas e os testes
precisam ser incluídos no futuro commit: ainda aparecem como não rastreados.
A alteração em `AGENTS.md` é o bloco gerado pelo Next.js. Os caches e arquivos
de build são ignorados pelo Git; relatórios, perfis de navegador e capturas
desta revisão ficam somente em `/tmp/holiday-new-year-art-review/`.
Não foram encontrados arquivos temporários novos entre as alterações do projeto.

A branch `feat/holiday-ribbons` ainda não possui upstream configurado.
O estado local está tecnicamente validado para criar o commit e, em seguida,
fazer o primeiro push e abrir o PR. Nenhum commit, push ou merge foi realizado.
A execução de CI e a revisão do PR permanecem etapas posteriores.

Relatório consolidado: `/tmp/holiday-new-year-art-review/summary.json`.
Capturas: `dev/holiday-ribbons-browser/` e `production/holiday-ribbons-browser/`
dentro do mesmo diretório de revisão.
