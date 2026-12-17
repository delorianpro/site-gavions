# Prioridade da navegação por âncoras

## Problema confirmado

O defeito já existia em `origin/main` (`aaafde30a2625d3e33ab24f3a34fe53869b2572f`).
A rolagem suave nativa dos links atravessava O App e era interpretada pelo
controlador como entrada por gesto. O controlador iniciava a expansão e assumia a
coordenada da página, interrompendo o percurso, mesmo com o hash correto na URL.
A reprodução em cópias temporárias confirmou a mesma causa com e sem as decorações.

## Implementação

`lib/app-tour/section-navigation.ts` acompanha links locais, alterações de hash,
restauração do histórico e URLs diretas. O clique conserva sua ação nativa:
smooth scroll, hash, foco e histórico continuam a cargo do navegador. Não há
substituição global de `scrollTo` ou `scrollIntoView`.

Enquanto uma navegação intencional está ativa, `desktop-controller.ts` suspende a
captura, encerra movimentos próprios e libera a imersão do header. `AppTourTabs.tsx`
aplica a mesma prioridade no mobile e nas reconciliações de geometria. O marcador
`data-section-navigation` permite observar essa suspensão nos testes.

A chegada é confirmada pela coordenada real do destino, respeitando
`scroll-padding-top`, `scroll-margin-top` e o limite rolável do documento, seguida
de estabilidade entre frames. `scrollend` auxilia a restauração de histórico, cujo
ponto final pertence ao navegador. Não há prazo fixo usado como substituto da
chegada. Em URLs diretas, a primeira localização do fragmento aguarda o layout
hidratado e as fontes para considerar a altura real da seção interativa.

Chromium também emite `popstate` durante cliques comuns em fragmentos. O observador
preserva o destino explícito nesses eventos; convertê-los em restauração genérica
de histórico liberava o controlador prematuramente durante pausas na rolagem.

Quando disponível, o evento nativo `navigate` antecipa a intenção de mudanças de
fragmento por `location.hash`, inclusive com a apresentação imersiva já ativa.
`navigationType` distingue uma nova navegação de `traverse`, preservando o tratamento
nativo de Back/Forward. Esse observador não intercepta nem cancela a navegação.
Os listeners de cliques, `hashchange` e `popstate` continuam presentes sem a API.
Referência: [NavigateEvent.hashChange](https://developer.mozilla.org/en-US/docs/Web/API/NavigateEvent/hashChange)
e [NavigateEvent.navigationType](https://developer.mozilla.org/en-US/docs/Web/API/NavigateEvent/navigationType).

Wheel vertical, teclado de navegação, pointer e touch intencionais interrompem a
rolagem pendente e devolvem o controle, sem cancelar o evento do usuário. Home/End
mantêm a intenção de chegar ao limite do documento. Uma nova âncora substitui a
anterior, e o menu interno pode retomar imediatamente a apresentação. Os listeners
e o ciclo de observação são removidos no desligamento do controlador.

Nenhum CSS, texto, calendário, imagem comemorativa ou estrutura do header foi
alterado pela correção. O comportamento de exploração continua no controlador
existente, com suas animações, gestos e transições.

## Verificações

O roteiro novo `scripts/qa/header-anchor-navigation.mjs` valida o destino final,
e não apenas o começo da rolagem. Cobre todos os links visíveis do header, Agendar,
logo, percursos nos dois sentidos, saída da apresentação ativa por hash, cliques consecutivos, histórico,
URLs com hash, teclado, interrupções e retomada da exploração. A matriz inclui
1440, 1366, 980, 700, 390 e 320 px, além de desktop/mobile com movimento reduzido.

Os testes usam dados simulados e bloqueiam serviços externos. Resultados e capturas
são gravados fora do projeto. Build, servidor e navegador devem ser executados de
forma sequencial em ambientes com memória limitada.

### Roteiro legado de expansão

A comparação completa de `app-tour-expansion-inputs.mjs` produziu exatamente os
mesmos nomes e resultados nas duas versões: 159 verificações, 66 aprovadas e 93
falhas, sem erros JavaScript. O fixture `inside()` faz um salto nativo para
`start + 0.5 * step`, aguarda 450 ms e espera o aparelho compacto. O controlador
atual já inicia sua entrada/expansão nesse salto. As expectativas posteriores de
crescimento a partir dessa base e de uma nova animação ao clicar também falham no código
original. Nenhuma asserção ou fixture desse roteiro foi removida ou afrouxada.

A suíte atual `app-tour-desktop-state.mjs` passou integralmente nos 149 casos,
medindo expansão física e sincronização a cada frame, além de entradas reais,
menus, inércia, teclado, ciclo de vida e mudanças de geometria. Os resultados da
comparação foram confirmados antes da interrupção; veja a proveniência abaixo.


## Relatório consolidado — 17/12/2026

A implementação foi preservada na retomada. As duas matrizes comemorativas foram
as únicas suítes executadas nesta última etapa, sequencialmente, na cópia temporária
que combina a decoração atual com os três arquivos da correção. Foi necessário
recriar essa cópia e seu build: os diretórios anteriores em `/tmp` não existiam mais.
Nenhuma suíte aprovada nem a comparação das falhas preexistentes foi repetida.

### Verificações aprovadas

| Suíte | Resultado | Proveniência |
| --- | --- | --- |
| Navegação por âncoras em desenvolvimento | 103/103 | Resultado aprovado antes da interrupção |
| Navegação por âncoras em produção | 103/103 | Resultado aprovado antes da interrupção |
| Máquina de estados desktop | 149/149 | Resultado aprovado antes da interrupção |
| Cena mobile de O App | 627/627 | Resultado aprovado antes da interrupção |
| Retorno ao topo | 26/26 | Resultado aprovado antes da interrupção |
| Calendário e recursos comemorativos | 26/26 | Resultado aprovado antes da interrupção |
| Artes, geometria e ciclo comemorativo | 216/216 | Resultado aprovado antes da interrupção |
| Sticky e transições com decorações | 12/12 | Resultado aprovado antes da interrupção |
| Âncoras com Natal ativo | 72/72 | Executado nesta retomada, em produção local |
| Âncoras com Ano Novo ativo | 72/72 | Executado nesta retomada, em produção local |

TypeScript, lint e build da correção já haviam passado. O novo build de
compatibilidade também passou, antes de abrir o navegador. As duas matrizes finais
não apresentaram erros de execução, console ou HTTP.

Cada matriz sazonal percorre os links visíveis do header, incluindo logo e Agendar,
a partir de posições acima e abaixo de O App. Usa 1440×900, 1366×768, 980×800,
700×900, 390×844 e 320×568, além de 1440×900 e 390×844 com movimento reduzido.
Confirma a chegada geométrica, o hash, a permanência no destino, o encerramento da
suspensão, o header sticky e a preservação do mesmo aparelho. Antes de cada viewport,
confirma a arte ativa, o arquivo correspondente à resolução e o fundo compartilhado
habilitado exclusivamente abaixo de 640 px.

A validação anterior de artes cobriu 320, 360, 375, 390, 430, 520, 639 e 640 px,
além de desktop até 1920 px, calendário de Brasília, trocas automáticas, remoção,
carregamento por período/resolução e restauração do layout sem decoração.
Na cópia temporária, o roteiro de sticky foi reforçado para aguardar a chegada real
de Agendar antes dos seus reposicionamentos instantâneos. O arquivo original da
worktree de decorações permaneceu intacto.

### Falhas preexistentes, sem alteração de critérios

| Roteiro | Aprovadas/total | Falhas na branch e em main |
| --- | --- | --- |
| `app-tour-expansion-inputs.mjs` | 66/159 | 93 |
| `app-tour-gestures.mjs` | 325/337 | 12 |
| `app-tour.mjs` | 150/153 | 3 |
| `interactions.mjs` | 35/36 | 1 |

Os nomes e os resultados aprovado/reprovado foram idênticos em `origin/main`
(`aaafde3`) e na branch: 109 falhas preexistentes no total. A investigação completa
foi concluída antes da interrupção e não foi repetida nesta etapa.

Além do fixture de expansão descrito acima, existem três expectativas antigas de
seta sobre botões do aparelho, nove falhas de swipe em 568×320, três expectativas de
entrada reversa e uma expectativa de quatro cards onde a página atual tem seis.
A suíte atual de estado desktop inclui explicitamente a navegação por setas com
foco em botões. As nove falhas de swipe também foram reproduzidas em main; não se
atribuiu sua origem à correção de âncoras nem se alterou o hook de touch.

Os roteiros originais continuam intactos e sinalizam falha. Para alcançar as
verificações posteriores aos primeiros erros, foram usadas cópias diagnósticas
externas que acumulam os mesmos resultados e encerram com erro se qualquer
asserção falhar. Nenhuma condição foi removida, flexibilizada ou convertida em
aprovação. A suíte global, portanto, não é apresentada como inteiramente verde.

### Preservação e artefatos

A auditoria desta retomada comparou os 227 arquivos versionados/não ignorados de
`holiday-ribbons`, seu status e seu índice antes e depois: nenhuma alteração.
O SHA-256 do índice também coincide com o registrado na sessão anterior:
`311228fd7572c3836f46d44e2873fe27357d81877670f84f768449a409b58c14`.
A nova arte de Ano Novo mantém o SHA-256
`63f6c58e304109ac7b91729ef08c6827547a6f3241ff7f7dacbad38a8060251b`.
Os três arquivos da implementação e o roteiro novo também mantiveram os hashes
da entrada desta retomada. O staging da correção permanece vazio.

Os artefatos anteriores de `/tmp` não puderam ser recuperados; seus resultados
aprovados foram reaproveitados dos registros verificados da sessão anterior.
Os novos relatórios, logs e manifestos foram salvos fora de `/tmp` e das worktrees,
em `qa-reports/header-anchor-navigation-2026-12-17/`, ao lado das worktrees:

- `summary.json`: resultados consolidados e proveniência;
- `anchor-christmas/header-anchor-navigation-anchors/report.json`;
- `anchor-new-year/header-anchor-navigation-anchors/report.json`;
- manifestos de arquivos, status e hashes antes/depois;
- variante temporária do roteiro e logs de execução.

Servidores e navegadores temporários foram encerrados. Caches de build,
dependências da cópia e perfis de navegador usados somente no ensaio foram removidos.
Os fontes e relatórios foram preservados. Nenhum commit, push, merge ou rebase foi feito.

### Arquivos da branch para revisão

- `lib/app-tour/section-navigation.ts`: observação e ciclo da navegação nativa;
- `lib/app-tour/desktop-controller.ts`: suspensão e retomada do controlador;
- `components/app-preview/AppTourTabs.tsx`: integração com imersão e geometria;
- `scripts/qa/header-anchor-navigation.mjs`: chegada real e cenários de regressão;
- `scripts/qa/README.md`: execução e cobertura;
- `docs/header-anchor-navigation.md`: diagnóstico e relatório consolidado;
- `AGENTS.md`: bloco de feedback acrescentado automaticamente pelo Next.js.

A correção está pronta para revisão, commit, push e abertura de PR mediante
autorização, com as falhas preexistentes explicitadas no PR. Essa conclusão não
representa aprovação integral dos roteiros legados nem autorização para publicar.
