# QA local do Gavions

Suíte sem novo runner ou dependências adicionais. Usa apenas ferramentas já
instaladas, dados fictícios e respostas simuladas. Não inicia servidores da
aplicação, não publica o site e não altera a configuração comercial.

## Pré-requisitos

- Dependências do projeto já instaladas; TypeScript é usado no teste das bibliotecas.
- Node com `WebSocket` global, validado com Node 24.22.1.
- Chrome/Chromium com CDP para testes de navegador; executável `google-chrome`
  no PATH ou definido por `QA_CHROME_BIN`.
- Aplicação local em execução. Use um build de produção para a regressão final.
- `axe-core` já disponível no tooling de desenvolvimento para a auditoria automática.
  Se ausente, o script informa a falta e não tenta instalá-lo.
- Para comparação com o HTML original, forneça `QA_REFERENCE_DIR`, somente leitura.
  Nenhuma cópia do código original é incluída nestes scripts.

## Configuração

| Variável | Uso |
| --- | --- |
| `QA_BASE_URL` | Origem HTTP(S) local; padrão `http://127.0.0.1:3107` |
| `QA_OUTPUT_DIR` | Pasta de saída fora do projeto; por padrão cria pasta única no diretório temporário do sistema |
| `QA_CHROME_BIN` | Caminho ou comando do navegador; padrão `google-chrome` |
| `QA_REFERENCE_DIR` | Pasta opcional que contém index.html e os recursos originais |

Somente localhost, 127.0.0.1 e ::1 são aceitos como destino da aplicação.
Credenciais e caminhos/query na URL base são rejeitados. Portas de CDP, proxy de
bloqueio e servidor de referência são atribuídas automaticamente pelo sistema.
No modo dev, use a mesma origem esperada pelo HMR do servidor, normalmente localhost.
O roteiro page.mjs é o recomendado para avisos de imagens em dev: lê o HTML sem
reescrever RSC e bloqueia ações do formulário. Os ensaios de transporte com fixture
devem usar o build de produção para não interferir na sessão HMR.

A pasta de saída é recusada se estiver dentro do projeto. Ela pode conter relatórios,
capturas e perfis de teste; esses arquivos não pertencem ao commit. Use uma pasta nova
por rodada para preservar os resultados anteriores.

## Execução

Em um terminal, na raiz do projeto:

```bash
npm run build
npm run start -- --hostname 127.0.0.1 --port 3107
```

Em outro terminal, defina a URL correspondente e, opcionalmente, a pasta de saída:

```bash
export QA_BASE_URL=http://127.0.0.1:3107
# QA_OUTPUT_DIR deve apontar para uma pasta externa ao checkout.
node scripts/qa/black-friday.mjs
node scripts/qa/black-friday-hydration.mjs
node scripts/qa/holiday-ribbons.mjs
node scripts/qa/holiday-ribbons-browser.mjs
node scripts/qa/holiday-ribbons-navigation.mjs
node scripts/qa/leads.mjs
node scripts/qa/leads-api.mjs
node scripts/qa/client-secrets.mjs
node scripts/qa/seo.mjs
node scripts/qa/back-to-top.mjs
node scripts/qa/form.mjs
node scripts/qa/interactions.mjs
node scripts/qa/app-tour.mjs
node scripts/qa/header-anchor-navigation.mjs
node scripts/qa/app-tour-gestures.mjs
node scripts/qa/app-tour-indicator.mjs
node scripts/qa/app-tour-mobile-scene.mjs
node scripts/qa/app-tour-mobile-card.mjs
node scripts/qa/app-tour-desktop-immersion.mjs
node scripts/qa/app-tour-expansion.mjs
node scripts/qa/app-tour-expansion-inputs.mjs
node scripts/qa/app-tour-expansion-demo.mjs
node scripts/qa/app-tour-fidelity.mjs
node scripts/qa/page.mjs
node scripts/qa/simulation.mjs
node scripts/qa/occurrence.mjs
node scripts/qa/simulation-layout.mjs
node scripts/qa/simulation-mobile.mjs
node scripts/qa/simulation-copy.mjs
node scripts/qa/simulation-sync.mjs
node scripts/qa/simulation-phone.mjs
node scripts/qa/simulation-media.mjs
node scripts/qa/simulation-finish.mjs
node scripts/qa/accessibility.mjs
```

Cada comando informa o resultado e/ou grava `report.json` na pasta da suíte.
Código de saída diferente de zero sinaliza falha. `leads.mjs`, `leads-api.mjs` e `black-friday.mjs` não exigem servidor nem navegador.
`client-secrets.mjs` exige build pronto e as variáveis locais, mas não faz rede
nem imprime credenciais. Os demais exigem a aplicação e o Chrome/Chromium.

Para referência original, configure o caminho correspondente ao seu ambiente:

```bash
# export QA_REFERENCE_DIR=...  # diretório original somente para leitura
node scripts/qa/visual.mjs
node scripts/qa/interactions.mjs
```

`interactions.mjs` funciona sem a referência e informa quais comparações foram
omitidas; `visual.mjs` exige a referência explicitamente. A primeira suíte mantém
a regressão da aplicação disponível em checkouts que não tenham o site antigo.

## Cobertura e limites

| Script | Responsabilidade |
| --- | --- |
| `black-friday.mjs` | Calendário, prazo absoluto, formatos, limite de 48 horas, snapshots de SSR/hidratação, retomada da campanha e limpeza do relógio compartilhado |
| `black-friday-hydration.mjs` | HTML inicial real, console, recargas com cache do navegador limpo, desktop/mobile, transição e encerramento; funciona em dev e produção |
| `holiday-ribbons.mjs` | Calendário de Natal/Ano Novo, badges desktop e faixas mobile (dimensões e canal alfa), limites em milissegundos, timers, retomada, SSR e prévia restrita ao desenvolvimento; sem servidor |
| `holiday-ribbons-browser.mjs` | Nove cenários em 21 larguras, faixas mobile no topo abaixo de 640 px, desktop preservado desde 640 px, troca ao redimensionar, Hero/header com e sem decoração (somente deslocamento pela altura da faixa), fundo original contínuo, comparação de todas as seções com referência opcional, cliques, rolagem, transparência, requisições, hidratação, troca por timer, fusos e prévias em dev/produção; roteiro em [holiday-ribbons.md](../../docs/holiday-ribbons.md) |
| `holiday-ribbons-navigation.mjs` | Sticky longe da Hero, clique real em Agendar, navegação por âncoras, transições reais das cinco etapas do app, saída/reentrada e remoção da faixa com página rolada em 12 cenários mobile/desktop; sem alterar header ou formulário |
| `leads.mjs` | Validação, máscara, saneamento, codificação, contratos de resposta, POST permitido, confirmação explícita, timeout, cancelamento e filtragem de analytics |
| `form.mjs` | Cinco etapas, teclado, foco, persistência, composição, honeypot, duplicidade, desafio, falhas, alternativas, ausência de destino, estados responsivos e proteção sem JS/pré-hidratação |
| `leads-api.mjs` | Handlers com fetch/relógio/ambiente fictícios: normalização, obrigatórios/opcionais, listas, consentimento, origem, token, limites e falhas do Supabase |
| `client-secrets.mjs` | Procura valores e referências de credenciais no bundle público e HTML pré-renderizado, sem exibi-los |
| `interactions.mjs` | Cabeçalho, abas, FAQ, reveals, CTA móvel, fallback sem JavaScript e regressão das interações gerais |
| `app-tour.mjs` | Regressão do Scrollytelling em desktop, notebook e tablet: fixação, cinco etapas nos dois sentidos, histerese, controles, teclado, telas baixas e movimento reduzido |
| `app-tour-gestures.mjs` | Uma etapa por gesto de mouse, sequência de touchpad, swipe curto/rápido e seta vertical, nas duas direções e em sete viewports desktop/mobile, incluindo paisagem. Testa caudas de inércia prolongadas, repetição de teclas, novo keyup/touchend, saída pelas duas extremidades, menus, Tab, leitores expandidos, formulários, End, fallback desktop baixo, movimento reduzido e Axe. |
| `app-tour-indicator.mjs` | Indicador único e opaco, largura variável, alinhamento dos rótulos quadro a quadro, progressão, retorno, saltos e reversões rápidas em seis viewports. Captura 19 quadros a 60 Hz em desktop/mobile e usa `app-tour-indicator-pixels.mjs` para medir o contraste dos núcleos dos glifos de texto e ícones nos PNGs reais. Também valida resize, movimento reduzido, acessibilidade e fallback sem JS. `QA_MENU_BASELINE_DIR` compara medidas com um `report.json` anterior; `QA_MENU_BASELINE=1` registra uma referência antes de alterar o código; `QA_MENU_EDGE_ONLY=1` executa apenas os cenários de borda. |
| `app-tour-mobile-scene.mjs` | Cena mobile nas sete resoluções de 320×568 a 430×932, incluindo 393×852: aparelho único e estável quadro a quadro, uma etapa por gesto nos dois sentidos, resumo, expansão de todos os textos, rolagem interna sem troca de etapa, toques nos dois menus e seletor de imóveis, entrada/saída, Axe recolhido/expandido, recarga, resize entre mobile/desktop, teclado, wheel, impulso rápido, safe areas em retrato/paisagem e movimento reduzido. `QA_TOUR_RECORD=1` grava os ciclos em 320×568 e 390×844; `QA_TOUR_EDGE_ONLY=1` executa apenas os cenários de borda. |
| `app-tour-mobile-card.mjs` | Cartão flutuante dentro do aparelho em 320, 360, 375, 390, 414 e 430 px: cinco resumos, CTAs reais de expansão/recolhimento, leitura interna de todo o conteúdo, ancoragem quadro a quadro, nenhuma rolagem extra, seleções rápidas, Axe e movimento reduzido. Grava capturas de todas as etapas nos dois estados. `QA_CARD_BASELINE=1` registra a referência; `QA_CARD_BASELINE_DIR` compara telefone/trilha mobile e geometria/tipografia desktop em 15 estados. |
| `app-tour-desktop-immersion.mjs` | Regressão do header, posição do aparelho, menus e cinco etapas em dez resoluções desktop/tablet. `QA_TOUR_BASELINE_DIR` compara a geometria com uma referência anterior. |
| `app-tour-expansion.mjs` | Expansão desktop sem troca de etapa, cauda longa de inércia, navegação e saída nos dois sentidos, reentrada durante o recolhimento, resize e movimento reduzido em dez viewports. Compara 80 estados mobile (cinco etapas, cartão aberto/fechado, oito viewports) com capturas anteriores, exigindo geometria idêntica. |
| `app-tour-expansion-demo.mjs` | Captura quadros reais da animação nativa a cada 43 ms e gera `demo.html` independente, com reprodução, pausa e controle de posição. Não altera a aplicação. |
| `app-tour-expansion-inputs.mjs` | Regressões dos acionamentos desktop: cliques compactos/expandidos, teclas verticais/horizontais/Home/End, abas sob wheel, entradas contínuas nos dois sentidos sem pausa artificial, caudas de inércia, mistura de entradas, dois ciclos completos por dispositivo, reversão durante recolhimento, limites visíveis, controles excluídos, cinco viewports e movimento reduzido. Mede dimensões reais e animações por quadro, grava `report.json`, `traces.json` e `evidence.html`. Executar em desenvolvimento e produção. |
| `app-tour-fidelity.mjs` | Capturas completas e individuais das cinco interfaces em sete resoluções, de 1440×900 a 568×320. Verifica paleta isolada do app, mídias locais carregadas, ausência de ilustrações nas câmeras, cortes internos, identidade fictícia, sincronia e Axe em cada tela. `QA_FIDELITY_BASELINE_DIR` compara `report.json` anterior: mockup, menu, trilha, títulos, tópicos e tipografia aprovados devem permanecer iguais. |
| `page.mjs` | Avisos/proporções das imagens em oito larguras, metadados, IDs, alt, reflow, ano e fallback sem JS |
| `seo.mjs` | HTML HTTP inicial sem navegador, grafo JSON-LD, referências, URLs oficiais, omissão de abrangência ainda não visível, PNG do logotipo e serialização contra fechamento de script |
| `back-to-top.mjs` | Limite de rolagem, teclado, colisão com CTA, retorno ao topo com movimento reduzido e fallback sem JavaScript/IntersectionObserver em desktop e mobile |
| `simulation.mjs` | Narrativa cinematográfica: quadros reais, rastreamento normalizado, corte seguro, textos/contraste rasterizado, desktop/mobile, pausa/retomada, busca/reinício, movimento reduzido e fallback sem requestVideoFrameCallback/IntersectionObserver/JavaScript |
| `occurrence.mjs` | Fluxo WhatsApp → início em alerta → Últimos alertas → player; notificação nativa sem destino presumido; download MP4/captura PNG, velocidade, áudio, tela cheia, estados da sirene/refletores, enquadramento do celular e Axe em cinco larguras |
| `simulation-layout.mjs` | Dimensões, controles e rolagem constantes nas 28 cenas em dez resoluções; notebooks de pouca altura, celulares em retrato/paisagem, interface completa sem recortes e ampliação manual do mesmo aplicativo |
| `simulation-mobile.mjs` | Composição mobile em 320, 360, 375, 390, 414 e 430 px e alturas variadas: enquadramento da pessoa/sirene/refletor, celular completo, PiP sem sobreposições, toques reais, mensagens compartilhadas, pausa/busca, tela cheia e restauração do header; `QA_MOBILE_BASELINE_DIR` compara dimensões com o relatório de referência. |
| `simulation-copy.mjs` | Título sozinho, frases progressivas, digitação determinística após busca/pausa, movimento reduzido, preservação do texto aprovado e prévias maiores sem recortar o aparelho |
| `simulation-sync.mjs` | Quadros reais da sirene, ondas vermelhas e iluminação; intervalo entre ação e título; reprodução completa, pausa, retomada, buscas rápidas e retrocesso em desktop/mobile, com callbacks de vídeo e fallback |
| `simulation-phone.mjs` | Composição centralizada em oito resoluções; preservação do tamanho do celular, mídia ampliada com texto abaixo; seis gestos vetoriais com ponta do dedo no botão, aproximação/toque/ondas/saída, sobreposição correta, pausa/retomada/busca/reinício e movimento reduzido. `QA_PHONE_BASELINE_DIR` permite comparar `geometry.json` anterior |
| `simulation-media.mjs` | Mídia 16:9 ampliada em duas colunas, legenda reservada abaixo, dimensões do celular/player preservadas, ausência de deslocamento entre fases dos textos e composição sem mídia inalterada em dez resoluções. `QA_MEDIA_BASELINE_DIR` permite comparar `geometry.json` anterior |
| `simulation-finish.mjs` | Notificação original e fotografia ampliadas com retorno, estabilidade em dez viewports, mesmos pixels no celular e na mídia lateral após busca/pausa, encerramento completo e persistente, acessibilidade, tela cheia, visibilidade e reprodução novamente. `QA_RUNTIME_ONLY=1` executa apenas os ensaios de movimento e navegação |
| `accessibility.mjs` | Axe nos estados pendente e concluído; verificações inconclusivas continuam explícitas |
| `visual.mjs` | Comparação da geometria das seções e das cinco telas ilustrativas com o original |

`browser.mjs` centraliza CDP, isolamento, instrumentação e os mocks; `config.mjs`
centraliza caminhos, origem local e configuração fictícia. Não são comandos de teste.

Na referência anterior à reformulação mobile, a suíte
`app-tour-desktop-immersion.mjs` já aponta falhas de suavidade na reentrada de
janelas desktop de pouca altura e uma falha de expectativa do header ao reduzir
para 1280×600. Esses cenários foram reproduzidos numa cópia do código anterior;
o comportamento desktop foi preservado. A suíte `app-tour.mjs` aguarda o fim
da transição existente de 250 ms antes de comparar a posição do aparelho.

Os roteiros anteriores `app-tour-mobile.mjs`, `app-tour-transitions.mjs`,
`app-tour-inputs.mjs` e `app-tour-immersion.mjs` registram o contrato mobile antigo:
leitura vertical do aparelho e dos textos antes de avançar. São mantidos como
referência histórica; a cena sobreposta passa a ser validada por
`app-tour-mobile-scene.mjs`. As expectativas antigas de pan, offsets por texto,
largura fixa de 300/268px e ausência de expansão não se aplicam à nova experiência.

O controle atual de gestos mantém a trilha existente e posiciona cada transição
no centro de uma etapa. Wheel agrupa os eventos até 200 ms de silêncio, com
proteção mínima de 320 ms entre transições; cada toque tem seu próprio ciclo,
e as setas aguardam keyup para aceitar outro pressionamento da mesma tecla.
Leitores internos, controles e o fallback desktop de pouca altura continuam
com rolagem nativa. A saída na primeira/última etapa descarta o restante da
trilha artificial e libera o mesmo gesto para a página.

No desktop, o primeiro gesto intencional para dentro da apresentação expande
o mesmo aparelho durante 430 ms, sem trocar a etapa. FLIP com Web Animations
interpola uma transformação uniforme do slot existente, sem dependências,
clones ou mudança na geometria da trilha. A expansão respeita a altura abaixo
do menu e a largura da coluna direita; o texto mantém sua posição.
O estágio desktop reserva desde o início a altura necessária para conter o
aparelho ampliado, sem deslocar a composição compacta. Isso contém o aparelho
na própria seção também durante o recolhimento e a rolagem de saída.
Novos gestos durante a animação e a cauda de inércia não avançam etapas. A saída
recolhe o aparelho sem prender a página; o wheel desktop carrega seu delta
através do fim da trilha, pois Chromium pode descartá-lo após um scroll
programático no mesmo evento. Mobile conserva os caminhos anteriores.

A altura do header, oculto na apresentação desktop, não reduz o espaço útil
da cena fixada. Se o aparelho compacto e os textos não couberem, conserva-se
o fallback de rolagem natural e os menus; não se força uma ampliação com corte.
`prefers-reduced-motion` aplica os estados instantaneamente. Cliques continuam
selecionando diretamente qualquer etapa, antes ou depois da expansão.

Para registrar a referência **antes** de editar e compará-la depois:

```bash
QA_EXPANSION_BASELINE=1 QA_OUTPUT_DIR=/tmp/gavions-before node scripts/qa/app-tour-expansion.mjs
QA_EXPANSION_BASELINE_DIR=/tmp/gavions-before/app-tour-expansion QA_OUTPUT_DIR=/tmp/gavions-after node scripts/qa/app-tour-expansion.mjs
```

`QA_EXPANSION_DESKTOP_ONLY=1` seleciona somente desktop;
`QA_EXPANSION_MOBILE_ONLY=1` seleciona somente a comparação mobile.
As imagens usam tolerância máxima de 0,1% dos pixels acima de 16 níveis por
canal, com diferença média por canal de até 0,05/255, para a rasterização
variável de SVGs e do compositor. As medidas de aparelho, cartão, menu e
rolagem devem ser exatamente iguais; a tolerância não se aplica à geometria.
A suíte de gestos existente prepara a expansão desktop antes de validar a
navegação por etapas. `interactions.mjs` exige que a aba escolhida esteja
inteiramente visível, inclusive quando todas as abas cabem sem scroll lateral;
`occurrence.mjs` verifica a posição central da etapa na trilha mobile atual.

No mobile, o texto aparece em um único cartão ancorado à base do aparelho,
com largura e altura de leitura calculadas a partir do próprio mockup. Resumo,
CTA e leitura interna preservam a posição do telefone e a trilha da seção.
O cartão pode cobrir a navegação inferior ilustrativa: o menu superior da
seção continua sendo a navegação principal por toque. O desktop conserva os
dois menus e a composição anterior. A suíte do cartão salva as capturas e o
relatório fora do projeto, como os demais testes.

O menu mobile usa apenas o indicador deslizante, sem barras de paginação nem
uma faixa vazia abaixo das abas. A instrução de rolagem permanece associada ao
menu para leitores de tela. O espaço recuperado aumenta o aparelho de maneira
constante, sem participar da expansão dos textos ou da troca de etapas. O
cartão usa gradiente verde-escuro, acabamento luminoso discreto e CTA com
divisória e feedback de toque em toda a linha; o ícone da etapa aparece apenas
quando há espaço suficiente. A suíte verifica também o toque nas duas bordas
do CTA e a estabilidade quadro a quadro em seleções rápidas.

Execute `node scripts/qa/app-tour-gestures.mjs` contra o build de produção:
o indicador flutuante do Next dev pode interceptar swipes no canto inferior
de viewports baixas. `QA_TOUR_VIEWPORT=568x320` seleciona uma única resolução;
`QA_TOUR_EDGE_ONLY=1` executa somente os cenários complementares. Eventos de
touchpad e touchscreen são injetados pelo CDP; a sensação dos limiares,
a inércia de hardware, Safari/iOS, Firefox e leitores de tela ainda exigem
validação manual com dispositivos reais.

O harness aceita `mobile: true` para configurar a viewport mobile e habilitar
eventos de toque antes de carregar a página. As gravações opcionais preservam
frames do Chrome e seus timestamps em `scene-*/` (cena atual), `single-phone-*/` ou `cycle-*/` (roteiros anteriores), sem instalar codecs ou alterar
a aplicação. Barras do navegador são simuladas por variações de altura;
Safari e aparelhos físicos precisam de validação complementar.
`structured-data.mjs` compartilha as asserções do grafo entre `seo.mjs` e
`page.mjs`; este também verifica o JSON-LD após hidratação e com JavaScript desativado.
`seo.mjs` requer somente a aplicação local e TypeScript já instalado; não exige navegador,
não chama rotas de leads e não consulta serviços externos.

As telas do tour usam tokens próprios em `AppChrome.module.css`, adaptados do
tema e dos estilos locais do cliente Home Assistant (`themes/delorian.yaml`,
`vg_kiosk.css`, `vg_ui.js` e `dashboards/delorian.yaml`). A marca exibida continua
Gavions; nomes e números são fictícios, compartilhados em `tourDemo.ts`.
`TourCameraStill` utiliza somente os WebP demonstrativos já presentes em
`assets/na-pratica/derived`, sem copiar fotos ou dados de clientes da referência.
As três imagens são carregadas antecipadamente e reaproveitadas pelo cache,
evitando quadros vazios ao trocar de tela. Busca, filtros, slider e atalhos novos
são somente visuais: os handlers e controles de navegação anteriores permanecem.
A redução de densidade em alturas internas abaixo de 300 px pertence apenas ao
conteúdo do app; não muda a seção, o mockup, o cartão mobile nem os alvos de 44 px.
`page.mjs` aceita enquadramento de imagem com `object-fit: cover/contain` (sem
distorção dos pixels) e continua exigindo dimensões intrínsecas corretas.
`app-tour.mjs` aguarda o término real das animações antes de comparar a
geometria: em execuções concorrentes, o frame de entrada pode começar depois
do intervalo fixo inicial. Nenhuma duração de animação da aplicação é alterada.

A narrativa “Na prática” usa uma única linha do tempo em `lib/na-pratica/`.
A suíte reproduz o ciclo real, inclusive o fallback sem requestVideoFrameCallback;
não congela os relógios de reprodução. A instrumentação legada de temporizadores
no harness permanece disponível para a referência original e outras suítes.
Não existe flag ou lógica de teste na aplicação.

O contraste é calculado em sRGB pela luminância relativa: uma captura sem glifos
preserva o fundo real; amostras sólidas de cor herdam a composição/opacidade do
texto. Todos os pixels internos dos retângulos de texto são avaliados, incluindo
gradientes. A antisserrilha do glifo não entra no cálculo. O padrão exige 4,5:1;
`--measure-only` permite registrar uma referência histórica sem afirmar aprovação.

Os testes não certificam WCAG integral, desempenho público ou todos os recursos
de leitores de tela e aparelhos reais. A auditoria pode apontar fundos complexos
para revisão manual. Capturas não são comparadas pixel a pixel entre engines.

## Proteções contra contatos reais

- Perfil isolado, DNS restrito e proxy local que rejeita tráfego externo.
- Interceptação permite apenas GET/HEAD locais. POST de teste é respondido no
  próprio CDP; jamais é encaminhado ao servidor ou a um serviço comercial.
- Nos ensaios que exercitam o formulário, sua configuração é substituída na resposta HTML/RSC do
  navegador por e-mail `qa@example.invalid`, número fictício ou endpoint local
  interceptado. A configuração da aplicação não é editada.
- GET de desafio `/api/leads/token` também é simulado no CDP. O POST nunca
  alcança a rota real que acessaria o Supabase.
- A leitura de página sem fixture bloqueia também cliques, teclado e submissões
  no formulário; nenhum POST é permitido nesse modo.
- Aberturas de janela, beacons e cliques externos são bloqueados. Testes que
  inspecionam abertura de aplicativo usam spies sem abrir aplicativos.
- A referência é servida com CSP restritiva, apenas para leitura, e todas as suas
  submissões são interrompidas antes do handler original.
- O teste isolado bloqueia fetch global; seus transportes recebem mocks explícitos.

O Chrome roda headless com perfil descartável e sem sandbox de namespaces, para
compatibilidade com o ambiente restrito usado na validação. O isolamento de rede
é obrigatório e não deve ser removido para rodar contra sites externos.

O fixture de configuração depende da serialização RSC da versão Next instalada.
Uma alteração incompatível faz o teste falhar sem liberar submissões reais.
Reavalie esse trecho ao atualizar o framework.

## Ensaios não incorporados

Os roteiros experimentais de Firefox/WebDriver BiDi, medições pontuais de desempenho,
checagem de snapshots específicos da migração e duplicatas dev/produção não foram
copiados indiscriminadamente. Firefox, WebKit/Safari, leitores de tela e dispositivos
reais dependem de ferramentas externas; não são pré-requisitos desta suíte.
Nenhuma dessas ferramentas é instalada automaticamente. Os resultados históricos
não substituem sua execução futura quando forem necessários.

## Entrada desktop da seção O app

`app-tour-desktop-state.mjs` começa antes de metade do celular estar visível.
Usa rolagem nativa contínua do CDP (incluindo pacotes não canceláveis), teclas
mantidas desde fora da seção, três ciclos de saída/reentrada, inversões de
direção e alternância de mouse e teclado. Verifica em quadros consecutivos o
tamanho físico do aparelho, a etapa selecionada e a posição do menu. Preserva
os 430 ms e a curva aprovada. `app-tour-desktop-entry.mjs` redireciona para esse
roteiro, substituindo suas antigas fixtures com o aparelho inteiro já visível.

```bash
QA_BASE_URL=http://127.0.0.1:3107 node scripts/qa/app-tour-desktop-state.mjs
```

`QA_TOUR_STATE_GROUP` permite escolher grupos separados por vírgula: `native`,
`lifecycle`, `geometry`, `menu`, `diagnostic`, `native-options`, `cursor`,
`physical-replay`.
`QA_TOUR_RECORD=1` também salva quadros do compositor nas três entradas nativas.
Os relatórios e as amostras de cada quadro ficam na pasta `app-tour-desktop-state`
dentro de `QA_OUTPUT_DIR`. Os modos de movimento reduzido também são exercitados.

O grupo `physical-replay` reproduz as reentradas 120, 390 e 400 px depois do fim
do track registradas no teste físico. Verifica também o topo e a base do celular,
o alinhamento com o texto e o espaço comum de apresentação. Uma escala correta
com o telefone cortado reprova a validação. No desenvolvimento, um clique real
no botão do diagnóstico mantém o foco para testar as setas seguintes; os testes
incluem teclas mantidas, perda de keyup e pressionamentos individuais rápidos.
Os registros mostram o alvo do evento, modificadores e motivo específico de
exclusão, além da posição esperada e efetiva do telefone.

Para diagnóstico **somente no servidor de desenvolvimento**, abrir
`http://localhost:3000/?appTourDebug=1`. O painel registra entradas, decisões,
fases, coordenadas e dimensões reais. Reproduzir a entrada com o mouse físico,
sair pelas duas extremidades, retornar e usar **Baixar JSON**. O arquivo é gerado
localmente; não há envio de registros. Sem a query não existe painel. No build
de produção, nem a query ativa o diagnóstico.

Ao testar esse modo com o roteiro automatizado, definir `QA_TOUR_EXPECT_DEBUG=1`.
Em produção, o roteiro verifica que painel e API de diagnóstico não existem,
mesmo com a query. O teste mobile existente e a comparação de capturas de
`app-tour-expansion.mjs` continuam responsáveis pela preservação do mobile.

## Navegação por âncoras e consumo de recursos

`header-anchor-navigation.mjs` valida 103 cenários, incluindo uma matriz de 72
navegações pelos controles visíveis do header em desktop, mobile e movimento
reduzido. Confere a chegada geométrica ao destino, o hash, a permanência no local
em frames posteriores e a liberação da suspensão de O App. Também cobre histórico,
URLs diretas, saída da apresentação imersiva por hash, cliques consecutivos, teclado e interrupções por wheel, pointer,
touch e menu interno. Um início de rolagem não é considerado aprovação.

`QA_ANCHOR_GROUP=anchors,history,consecutive,keyboard,interrupt,from-app` permite selecionar
grupos para investigação. Sem essa variável, todos são executados. Os relatórios
ficam na pasta externa configurada em `QA_OUTPUT_DIR`.

Execute builds e suítes de navegador sequencialmente. Mantenha apenas o servidor
necessário à rodada, encerre o navegador/servidor ao terminá-la e nunca reconstrua
`.next` enquanto `next start` estiver servindo esse mesmo build. Não reduza a matriz
ou as asserções para contornar falta de memória.

Na comparação da correção de âncoras com `origin/main` (`aaafde3`),
`app-tour-expansion-inputs.mjs` teve os mesmos 159 resultados nas duas versões:
66 aprovações e 93 falhas, sem erros de navegador. Seu fixture salta para dentro da
seção e espera um aparelho compacto, embora o controlador atual já inicie a
expansão nessa entrada. As verificações foram mantidas integralmente; esse roteiro
continua sinalizando a divergência preexistente. Para a máquina de estados atual,
`app-tour-desktop-state.mjs` também verifica dimensões físicas, frames, inércia,
teclado, menus, ciclo de vida e mudanças de geometria (149 verificações aprovadas).
Ver [diagnóstico e solução](../../docs/header-anchor-navigation.md).
