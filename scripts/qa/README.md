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
node scripts/qa/leads.mjs
node scripts/qa/leads-api.mjs
node scripts/qa/client-secrets.mjs
node scripts/qa/seo.mjs
node scripts/qa/back-to-top.mjs
node scripts/qa/form.mjs
node scripts/qa/interactions.mjs
node scripts/qa/app-tour.mjs
node scripts/qa/app-tour-mobile-scene.mjs
node scripts/qa/app-tour-desktop-immersion.mjs
node scripts/qa/page.mjs
node scripts/qa/simulation.mjs
node scripts/qa/occurrence.mjs
node scripts/qa/simulation-layout.mjs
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
| `leads.mjs` | Validação, máscara, saneamento, codificação, contratos de resposta, POST permitido, confirmação explícita, timeout, cancelamento e filtragem de analytics |
| `form.mjs` | Cinco etapas, teclado, foco, persistência, composição, honeypot, duplicidade, desafio, falhas, alternativas, ausência de destino, estados responsivos e proteção sem JS/pré-hidratação |
| `leads-api.mjs` | Handlers com fetch/relógio/ambiente fictícios: normalização, obrigatórios/opcionais, listas, consentimento, origem, token, limites e falhas do Supabase |
| `client-secrets.mjs` | Procura valores e referências de credenciais no bundle público e HTML pré-renderizado, sem exibi-los |
| `interactions.mjs` | Cabeçalho, abas, FAQ, reveals, CTA móvel, fallback sem JavaScript e regressão das interações gerais |
| `app-tour.mjs` | Regressão do Scrollytelling em desktop, notebook e tablet: fixação, cinco etapas nos dois sentidos, histerese, controles, teclado, telas baixas e movimento reduzido |
| `app-tour-mobile-scene.mjs` | Cena mobile nas sete resoluções de 320×568 a 430×932, incluindo 393×852: aparelho único e estável quadro a quadro, progressão nativa em ambos os sentidos sem correção de rolagem, resumo, expansão de todos os textos, rolagem interna sem troca de etapa, toques nos dois menus e seletor de imóveis, entrada/saída, Axe recolhido/expandido, recarga, resize entre mobile/desktop, teclado, wheel, impulso rápido, safe areas em retrato/paisagem e movimento reduzido. `QA_TOUR_RECORD=1` grava os ciclos em 320×568 e 390×844; `QA_TOUR_EDGE_ONLY=1` executa apenas os cenários de borda. |
| `app-tour-desktop-immersion.mjs` | Regressão do header, posição do aparelho, menus e cinco etapas em dez resoluções desktop/tablet. `QA_TOUR_BASELINE_DIR` compara a geometria com uma referência anterior. |
| `page.mjs` | Avisos/proporções das imagens em oito larguras, metadados, IDs, alt, reflow, ano e fallback sem JS |
| `seo.mjs` | HTML HTTP inicial sem navegador, grafo JSON-LD, referências, URLs oficiais, omissão de abrangência ainda não visível, PNG do logotipo e serialização contra fechamento de script |
| `back-to-top.mjs` | Limite de rolagem, teclado, colisão com CTA, retorno ao topo com movimento reduzido e fallback sem JavaScript/IntersectionObserver em desktop e mobile |
| `simulation.mjs` | Narrativa cinematográfica: quadros reais, rastreamento normalizado, corte seguro, textos/contraste rasterizado, desktop/mobile, pausa/retomada, busca/reinício, movimento reduzido e fallback sem requestVideoFrameCallback/IntersectionObserver/JavaScript |
| `occurrence.mjs` | Fluxo WhatsApp → início em alerta → Últimos alertas → player; notificação nativa sem destino presumido; download MP4/captura PNG, velocidade, áudio, tela cheia, estados da sirene/refletores, enquadramento do celular e Axe em cinco larguras |
| `simulation-layout.mjs` | Dimensões, controles e rolagem constantes nas 28 cenas em dez resoluções; notebooks de pouca altura, celulares em retrato/paisagem, interface completa sem recortes e ampliação manual do mesmo aplicativo |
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

O harness aceita `mobile: true` para configurar a viewport mobile e habilitar
eventos de toque antes de carregar a página. As gravações opcionais preservam
frames do Chrome e seus timestamps em `scene-*/` (cena atual), `single-phone-*/` ou `cycle-*/` (roteiros anteriores), sem instalar codecs ou alterar
a aplicação. Barras do navegador são simuladas por variações de altura;
Safari e aparelhos físicos precisam de validação complementar.
`structured-data.mjs` compartilha as asserções do grafo entre `seo.mjs` e
`page.mjs`; este também verifica o JSON-LD após hidratação e com JavaScript desativado.
`seo.mjs` requer somente a aplicação local e TypeScript já instalado; não exige navegador,
não chama rotas de leads e não consulta serviços externos.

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
