# Gerador de Boletins (Google Apps Script)

Spec completa: `ref/plano.md` (vale mais que o protótipo). Protótipo só como referência visual: `ref/prototype.dc.html`. NÃO copiar, converter ou portar o protótipo; escrever o código do zero.

## Fluxo
- Código em `src/` (`rootDir` do `.clasp.json`). Publicar com `npx clasp push`; trazer com `npx clasp pull`.
- Uma fase do roadmap por vez (0 Preparação, 1 Editor, 2 Nuvem, 3 Mídia/gráficos, 4 E-mail/listas, 5 Acabamento). Em cada fase, listar o que foi testado e o que não pôde ser.
- Arquivos pequenos, um por responsabilidade, conforme a tabela "Estrutura do projeto" do plano.
- Escopos mínimos em `appsscript.json`: drive, spreadsheets, gmail.compose. Sem `gmail.send` na v1 (só rascunho).
- Web App: executar como usuário que acessa, restrito ao domínio.

## Regras do iframe (obrigatórias)
Não usar: `alert/confirm/prompt`, `localStorage/sessionStorage/cookies`, `navigator.clipboard`, `window.open/location`, `target="_top"`, iframe com scripts, `fetch` externo/CDN, `.js/.css` por URL, `<form>` com submit, HTML5 `draggable`. `contenteditable` só no bloco Texto (decisão do usuário), sempre via `Rich.limpar` (lista branca: b, i, a http/https/mailto, ul, ol, li, p, br), colar sempre como texto puro.
Fazer: modais próprios; estado em memória + `google.script.run`; copiar com `execCommand('copy')`; CSS/JS via `include()` (`HtmlService.createTemplateFromFile`); botões `type="button"`; upload com `<input type=file>` + `FileReader` (base64); reordenar com mousedown/mousemove/mouseup; edição de texto com `<textarea>` transparente (`field-sizing: content`); escapar todo texto do usuário com `esc()`; loading + `withFailureHandler` em toda chamada ao backend; imagens via `drive.google.com/thumbnail?id=ID&sz=w1000`.

## E-mail
- Um único `renderEmail(json)` para preview, copiar HTML e rascunho.
- Tabelas aninhadas, 640 px, estilos inline, sem flex/grid/var()/JS/SVG, fontes Arial/Helvetica, hex fixo, alt e largura/altura em toda imagem. Gráficos: barras em tabela HTML (v1) ou PNG. Imagens como `inlineImages`.
- Rascunho: `to` = remetente, contatos em `bcc`, lotes de até 50, confirmação em modal, log na aba `Envios`.

## Tema (Porto Seguro) — só em `Tema.html` e `TemaEmail.gs` (Apps Script não aceita .gs e .html com o mesmo nome), nenhuma cor/fonte fora deles
Cores de marca (decisão do usuário; valem mais que o `ref/plano.md`): azul Porto `#00a1fc`, azul escuro `#0046c0`, off-white `#eff4ef` (fundo da página, cabeçalho de tabela, placeholders), variações `#2662c9` (médio), `#66cafc` (claro), `#b3e4fd` (pálido). Tokens CSS `--color-brand-*` em `Tema.html` e os mesmos hex em `TemaEmail.gs`. Demais: card `#ffffff`, brand-soft `#f1fafc`, texto `#1f1f1f`/`#4a4f55`, borda `#dde2e6`, borda campo `#737a82`. Status sucesso `#328a62/#e9f5ef/#1e5c41`, atenção `#d79324/#fff4de/#7a4f00`, crítico `#c84c4c/#fbeaea/#8f2a2a`, info `#0075d5/#e9f4fc`, neutro `#737a82`.
Gráficos (séries 1 a 5, nesta ordem): `#0046c0 #2662c9 #00a1fc #66cafc #b3e4fd`. Contraste: azul Porto `#00a1fc` NÃO serve como texto sobre branco (2,8:1) nem texto branco sobre ele; usar texto `#1f1f1f` (5,9:1). Azul escuro e médio servem como texto e botão com texto branco; claro e pálido só como preenchimento.
Fontes (decisão do usuário): interface do editor = Inter; boletim (canvas, prévia, e-mail) = Poppins, com Arial de reserva (Google Fonts por `<link>` no Index; no e-mail Poppins só aparece onde o cliente suporta). Raios: botão/campo 8, card 12. Sem sombra (máx. `0 1px 2px rgba(31,31,31,.06)`). Status sempre com texto, nunca só cor. pt-BR, números `32,4%`, `↑ 3,2 p.p.`.

## Ambiente atual (Fase 0 feita)
- Conta: samuelvnz@gmail.com, Web App `access: MYSELF` (trocar para `DOMAIN` ao migrar para a empresa).
- IDs (também em `src/Code.gs`): planilha `152msMcmi4niKrZ-McGUOF3YB-aYcqaqQSwTCucoFuco`, pasta raiz `1iaR60TprN5GHUI4yX1Tv3FMYKwugoT74` (boletins/, midia/ com logos SVG e PNG em `ref/logo/`).
- Teste: `/dev` do deployment @HEAD (`AKfycbwKUvldVbGhwXkJnlwH4_FIDnVwyo4RqVy0V5X45uC_`) sempre reflete o último `clasp push`. Versão fixa: `clasp create-version` + `clasp deploy`.
- O agente não consegue abrir o Web App logado; o teste no navegador é humano (F12 para erros).
- O SVG do logo recebido usa `#00a1fc`, não tinta preta como diz o plano; usar o arquivo como veio.
- v0: remetente = sempre o usuário logado (`Session.getActiveUser()`); não há chave `remetente` na Config.

## Fase 1 (editor) feita
- Cliente: `Index.html` + `Estilos`, `Estado` (histórico 50, ações), `Blocos` (esquema), `Canvas`, `Propriedades`, `Menu` (modal, atalhos, prévia). Blocos: cabeçalho, título, texto, divisória, KPIs, rodapé.
- Bloco "Texto" tem rich text (negrito, itálico, link, listas) guardado como HTML limpo em `props.texto`; no editor usa `<div>` por dentro (o Chrome quebra listas com `<p>`) e guarda como `<p>`.
- Sem rótulos nos blocos. Alça de arrastar fora do canvas (esquerda) e ações subir/descer/duplicar/excluir à direita, só no hover ou com o bloco selecionado.
- Cabeçalho: imagem lateral quadrada opcional (esquerda/direita, 96/128/160 px), recortada no navegador (480x480 JPEG), gravada em `midia/` por `uploadMidia`; exibida por data URL (`midiaDataUrl`, só lê arquivos de `midia/`).
- Teste local sem Apps Script: `python3 tools/build_harness.py <pasta>/index.html` (troca includes e stub de `google.script.run`), depois `node tools/test_editor.js <pasta>` com Playwright (`NODE_PATH=$(npm root -g)`). Ajustar caminhos no script se mudar de máquina.

## Fase 2 (nuvem) feita
- Servidor: `src/Boletins.gs` (`listarBoletins`, `abrirBoletim`, `salvarBoletim`, `excluirBoletim`, `liberarBoletim`, `renovarBloqueio`). JSON em `boletins/` (`Nome [id].json`), índice na aba `Boletins` (status rascunho/enviado/excluído). Bloqueio de edição: `editando_por` + `editando_desde`, expira em 15 min; `LockService` nas gravações. `abrirBoletim` devolve `{bloqueadoPor}` se outra pessoa edita; salvar/excluir de boletim bloqueado dá erro.
- Cliente: `src/Nuvem.html` (salvar, salvar como, abrir, excluir, autosave 60 s só com alterações, renova bloqueio a cada ~5 min, aviso "Alterações não salvas" ao Novo/Abrir, Ctrl+S). `Estado.id` (null até o 1º salvar), `Estado.sujo` é getter/setter que repinta o status; `Estado.carregar` normaliza blocos (ponto de migração por `versao`). `Modal.abrir` aceita `html` e `largo`; `Modal.corpo` troca o conteúdo.
- Teste local: o harness simula a nuvem em memória (`window.__bol`, `__outro`, `__falharSalvar`, `__falharLista`).

## Fase 3 (mídia e gráficos) feita
- Novos blocos (todos em `Blocos.tipos`, grupos da paleta em `Blocos.grupos`): **imagem / GIF** (um só bloco; GIF até 4 MB segue intacto e animado; bloco `gif` antigo migra para `imagem`; largura 100/75/50, link, legenda), mockup de tela (desktop/celular), **gráfico único** (`grafico`, tipo barras horizontais/barras verticais/linha escolhido no painel; barras horizontais em HTML, os outros em SVG), **Gantt** (`gantt`, escala meses/semanas, colunas 4–12, itens com nome, texto da barra, início, fim, status; barra = colunas inteiras, igual a colspan no e-mail), entregas da semana, erros em andamento, destaque (info/atenção/crítico), botão/link. Selos de status sempre com texto.
- Gráfico: duplo clique (ou Enter) em rótulo/valor abre campo flutuante (`Canvas.editarTexto`, `[data-edit]`). Tipos antigos `grafico_barras`/`grafico_linha` migram em `Estado.carregar` (`Blocos.ANTIGOS`).
- Rich text em destaque (`texto`), entregas (`descricao`) e erros (`impacto`): `Canvas.rich` + barra de formatação do bloco (`Blocos.tipos[x].rich`); `Rich.ativo` é o editor em uso; texto simples antigo vira parágrafos (`Blocos.RICH`/`paraRich`). Selo (`rk` no select) mostra o texto da opção ao escolher na lista, mas é editável no canvas e só então difere.
- Imagens: `Midia.enviar` recorta quadrado 480 no cabeçalho; nos demais reduz a no máx. 1280 px (PNG segue PNG, resto JPEG); GIF até 4 MB vai intacto. Zonas aceitam clique, arrastar e colar (`.zona-img`). `uploadMidia` aceita jpeg/png/gif.
- Gráficos: `Blocos.num` lê números pt-BR; tipos com `vivo: true` redesenham o canvas a cada tecla no painel. Cores das séries pelos tokens `--chart-*` (`Canvas.corGrafico`).
- Para a Fase 4: barras vão como tabela HTML no e-mail; linha precisa virar PNG (gerar a partir do SVG no navegador e subir por `uploadMidia`). Não foi feita a "escolha de imagem já existente na pasta" (só upload).
- Imagem/GIF/mockup aceitam **link** (`props.imagemUrl`, só https; validado por `Midia.urlOk`, aplicado ao confirmar o campo no painel). O link tem prioridade; enviar arquivo ou remover limpa o link. O navegador carrega direto da origem (nada vai ao Drive); se não carregar, o bloco mostra aviso (`Midia.urlFalhou`). No e-mail (Fase 4) usar a URL direto no `<img>`.
- **Blocos vazios** (`Blocos.vazio(b)`) não aparecem na pré-visualização e NÃO devem entrar no `renderEmail` (usar a mesma função). Divisória e cabeçalho nunca são vazios; botão sem texto ou sem URL (ou só `https://`) é vazio.

## Fase 4 (e-mail, rascunho, listas) feita
- `renderEmail` roda no **cliente** (`src/RenderEmail.html`, um só para prévia, copiar HTML e rascunho), não em `Render.gs`. Tabelas, 640 px, estilos inline, Poppins/Arial, blocos vazios ficam de fora (`Blocos.vazio`), botão com URL inválida some. Gráfico de linha vira PNG (canvas, `RenderEmail.pngLinha`); barras e Gantt são tabelas.
- `src/Envio.html`: `Preview` (prévia = o mesmo e-mail, não o canvas), `Envio` (Copiar HTML e Rascunho no Gmail). Copiar HTML: imagens por URL de miniatura do Drive (só quem tem acesso vê); gráfico de linha sobe a `midia/`. Rascunho: imagens `cid:` (inlineImages).
- `src/Email.gs` (`dadosEnvio`, `criarRascunhos`): `to` = usuário, `bcc` em lotes de 50, um rascunho por lote, log na aba `Envios`. Só `GmailApp.createDraft` (nada é enviado). Sem checagem de cota (exigiria escopo maior); o modal só avisa acima de 100 endereços.
- `src/Listas.gs` + `src/TelaListas.html`: aba `Listas`, tela própria (`#tela-listas`), e-mails inválidos ficam de fora, duplicados removidos, importação por link de planilha (Google Picker não usado; cole o link; colunas `nome`/`email`). `Modal.dados` guarda os campos do modal ao clicar.
- Tema chega ao cliente via `statusInicial().tema` (`Estado.tema`). Harness injeta `TEMA` lendo `TemaEmail.gs`.
- Ajustes pós-teste: o e-mail usa só Arial/Helvetica (Gmail/Outlook não carregam Poppins; sem `<link>` de fonte). Cartão com `width:640px;max-width:100%` (antes `width:100%` esticava em tela larga). O botão é **Copiar boletim**: mostra o boletim formatado no modal e copia a seleção com `execCommand('copy')` para colar no corpo do e-mail (não é mais o código HTML).
- **Exportar imagem** (`Envio.imagem`): o e-mail renderizado (modo `imagem`, 640 px) vira PNG 2x via SVG `foreignObject` + canvas; imagens do Drive entram por data URL; imagens de link externo só entram se o servidor permitir CORS (senão ficam de fora, com aviso). Baixar por `<a download>` e copiar por seleção + `execCommand('copy')`.

## Fase 5 (acabamento) feita
- **Último boletim**: `Boletins.gs` guarda `ultimo_boletim` em `PropertiesService.getUserProperties()` (ao abrir, salvar; limpa ao excluir); `statusInicial().ultimo`; `iniciarApp` reabre na primeira carga (se estiver em edição por outra pessoa ou falhar, começa um novo).
- **Modelo semanal** (`Blocos.modeloSemanal`: cabeçalho, título, texto, KPIs, entregas, erros, Gantt, divisória, rodapé). "Novo" pergunta Modelo semanal / Em branco; a primeira carga usa o semanal (config `modelo_inicial: branco` volta ao básico; o harness usa `branco`).
- **Imagens já enviadas**: `listarMidia(pagina)` em `Code.gs` (18 por página, miniatura via `getThumbnail`), `Midia.drive/pagina/usar`; botão "Já enviadas (Drive)" no painel de imagem/mockup/cabeçalho.
- **Ajuda curta** (`Ajuda`, botão "?"). Barra superior com rótulos curtos (Copiar, Imagem, Rascunho; nomes completos em title/aria-label).
- Teste com 3 usuários: dispensado pelo usuário. Fora do plano, nada pendente.
- Layout: barra superior `position: sticky` (altura em `--topo-h`, ajustada por JS/ResizeObserver) e painéis laterais flutuantes (`.lateral` sticky, rolagem própria). Gantt (canvas e e-mail): só linhas horizontais entre itens; divisórias verticais apenas entre os rótulos dos períodos do cabeçalho. Texto da barra do Gantt não quebra (reticências).
- **Envios realizados**: botão no topo da tela Listas mostra o histórico da aba `Envios` (`listarEnvios`, até 200, com nome do boletim). **Excluir imagem enviada**: lixeira em cada miniatura de "Já enviadas"; `usoMidia` avisa em quais boletins salvos ela aparece, `excluirMidia` manda o arquivo à lixeira do Drive (nunca o logo; só arquivos de `midia/`).
