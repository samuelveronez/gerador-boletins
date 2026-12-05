

# Plano: Gerador de Boletins (Google Apps Script)
 · 

## Visão geral
A proposta é um web app interno, hospedado no Google Apps Script, que permite a uma equipe de até 10 pessoas montar um boletim semanal padronizado em minutos, salvá-lo na nuvem e enviá-lo por Gmail.

- **Objetivo:** reduzir o tempo de montagem do boletim e garantir um visual único, independente de quem edita.

- **Público:** uso departamental, até 10 pessoas, dentro do domínio da empresa. Sem venda, sem escala corporativa.

- **Infraestrutura:** só Google Workspace. Planilha como banco de dados, Drive como repositório de arquivos, Gmail para rascunho e envio. Sem servidor, sem custo extra.

- **Princípio de design:** simples em vez de completo. Blocos fixos e padronizados, sem liberdade de layout livre, para que o HTML de e-mail seja previsível e funcione no Outlook e no Gmail.

- **Decisão central:** o boletim é um documento JSON (lista ordenada de blocos). O editor mostra e altera esse JSON; um gerador único transforma o JSON em HTML de e-mail.

## Arquitetura
O app tem três camadas: interface HTML no navegador, backend em Apps Script e serviços Google como armazenamento. A interface nunca fala direto com Drive, Planilha ou Gmail; tudo passa por `google.script.run`.
Camada
 | Tecnologia
 | Responsabilidade
 | 
Interface
 | HTML + CSS + JS puro, servido por `HtmlService`
 | Editor de blocos, canvas, painel de propriedades, menu
 | 
Backend
 | Apps Script (`Code.gs` e módulos)
 | Abrir, salvar, excluir boletim; gerar HTML; criar rascunho; gerenciar listas de e-mails
 | 
Dados
 | Planilha Google
 | Índice de boletins, listas de e-mails, log de envios, configurações
 | 
Arquivos
 | Google Drive
 | JSON de cada boletim, imagens e GIFs
 | 
E-mail
 | Gmail (`GmailApp`)
 | Rascunho com HTML pronto; envio com cópia oculta
 | 
**Implantação:** Web App com acesso "Executar como: usuário que acessa" e disponibilidade restrita ao domínio. Assim cada pessoa envia e-mails com a própria conta e cada rascunho aparece no Gmail dela. O custo é que cada usuário autoriza o app uma vez e precisa de acesso à planilha e à pasta do Drive.
**Concorrência:** com até 10 pessoas, basta um bloqueio simples por boletim (campo "editando por" e horário, expira em 15 minutos) e `LockService` na hora de gravar. Não há edição simultânea em tempo real.

## Regras para o iframe do Apps Script
O app roda dentro de um iframe sandbox do Google (`googleusercontent.com`), e várias técnicas comuns de HTML e JavaScript falham ali. Estas regras valem como instrução obrigatória para o agente que escrever o código.
Evitar
 | Por quê
 | Fazer em vez disso
 | 
`alert()`, `confirm()`, `prompt()`
 | Bloqueados ou instáveis no sandbox
 | Modais próprios em HTML/CSS
 | 
`localStorage`, `sessionStorage`, cookies
 | Indisponíveis ou apagados no iframe
 | Estado em memória JS + gravação na Planilha/Drive via `google.script.run`
 | 
`navigator.clipboard.writeText()`
 | Exige permissão que o iframe não concede
 | Selecionar o conteúdo e usar `document.execCommand('copy')`; alternativa principal: botão "Criar rascunho no Gmail"
 | 
`window.open`, `window.location`, `target="_top"`
 | Navegação do frame pai bloqueada
 | Abrir links com `<a target="_blank" rel="noopener">` clicado pelo usuário
 | 
Injeção de iframe (`<iframe srcdoc>` com scripts, `document.write` em frame)
 | Sandbox impede scripts em frames aninhados
 | Pré-visualização com `<div>` e HTML sanitizado, sem scripts, ou `<iframe srcdoc>` apenas com HTML estático
 | 
`fetch()` para URLs externas, CDNs de bibliotecas
 | CSP e CORS restringem
 | Chamar o backend com `google.script.run`; embutir CSS e JS no próprio projeto; gráficos desenhados em SVG próprio
 | 
Arquivos `.js` e `.css` separados por URL
 | Apps Script serve só HTML
 | Incluir arquivos via `HtmlService.createTemplateFromFile` e a função `include()` com `<?!= include('arquivo') ?>`
 | 
`<form>` com submit padrão
 | Recarrega a página e perde o estado
 | Botões com `type="button"` e handlers JS
 | 
Drag and drop de arquivos do sistema
 | Inconsistente no iframe
 | Upload por `<input type="file">` lido com `FileReader` e enviado em base64 ao backend
 | 
Respostas grandes em `google.script.run`
 | Limite prático de alguns MB
 | Imagens ficam no Drive; o JSON guarda só o ID e a URL
 | 
**Outras regras:**

- Usar `setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)` e `<base target="_top">` somente se testado; o padrão é não mexer.

- Reordenar blocos com eventos de mouse (`mousedown`, `mousemove`, `mouseup`) e não com a API HTML5 `draggable`, que falha em alguns navegadores dentro do iframe.

- Imagens exibidas no editor vêm de `https://drive.google.com/thumbnail?id=ID&sz=w1000` ou de data URL gerada pelo backend, e não de `uc?export=view` (bloqueado em alguns domínios).

- Todo texto vindo do usuário é escapado antes de ir para o HTML (função `esc()`), para evitar quebra do layout e injeção.

- Cada chamada ao backend mostra estado de carregamento e trata erro com `withFailureHandler`.

## Telas e funcionalidades
A tela única tem quatro áreas: menu superior, paleta de blocos à esquerda, canvas ao centro e painel de propriedades à direita.
**Menu superior**

- **Novo / Abrir:** abre um modal com a lista de boletins (nome, autor, última edição, status) lida da Planilha; ao escolher, carrega o JSON do Drive.

- **Salvar:** grava o JSON no Drive e atualiza a linha do índice na Planilha. Há também salvamento automático a cada 60 segundos quando há alterações.

- **Excluir:** pede confirmação em modal e move o JSON para a lixeira do Drive; a linha do índice recebe status "excluído".

- **Rascunho no Gmail:** gera o HTML final e cria o rascunho na conta de quem está logado.

- **Copiar HTML:** alternativa de apoio, para colar no e-mail manualmente.

- **Lista de e-mails****:** abre a tela para criar listas, editar nome e e-mail de cada contato direto na tabela, ver endereços inválidos e importar de uma planilha.

- **Pré-visualizar:** liga e desliga o modo de leitura do e-mail, sem blocos nem painel.
**Canvas**

- Mostra o boletim como o leitor verá, com largura fixa de 640 px.

- **Todo texto do boletim é editável direto no canvas** com um clique: títulos de bloco, KPIs, células e cabeçalhos de tabela, rótulos e valores de gráfico, legendas, botão e rodapé. Cada texto é um campo `<textarea>` transparente que cresce com o conteúdo (CSS `field-sizing: content`, com ajuste de altura por JavaScript como alternativa em navegador sem suporte). Sem formatação rica, então não há o que limpar ao colar. Não usar `contenteditable`, que se comporta mal dentro do iframe.

- Clicar no rótulo do bloco seleciona e abre as propriedades. Subir e Descer (no painel e no rótulo) reordenam; arrastar pelo rótulo, com `mousedown`, `mousemove` e `mouseup`, é um extra, e uma linha azul indica onde o bloco vai cair.

- Desfazer e refazer (`Ctrl+Z`, `Ctrl+Y`) com pilha de 50 estados do JSON.
**Painel de propriedades:** mostra campos diferentes conforme o tipo do bloco selecionado (ver catálogo abaixo). Toda alteração atualiza o JSON e redesenha o bloco no canvas.
**Gráficos e tabelas no painel:** o painel mostra uma lista de pontos (ou linhas), em vez de textos separados por vírgula. Cada ponto tem um campo para o rótulo e outro para o valor; cada linha de tabela tem um campo por coluna. Botões "Adicionar ponto" e "Remover" mudam a quantidade (mínimo de um). A coluna de status vira uma lista de escolha (Concluído, Em andamento, Atenção, Crítico, Sem avaliação), e a cor do farol segue a escolha. Os mesmos rótulos e valores também se editam direto no gráfico, no canvas, e o gráfico se redesenha na hora.
**Modo de pré-visualização:** o botão "Pré-visualizar" esconde os blocos disponíveis, o painel de propriedades, os rótulos dos blocos e os contornos de seleção, trava a edição e mostra o e-mail como o leitor verá, com um cabeçalho de De, Cco e Assunto. O botão vira "Voltar a editar". A pré-visualização usa a mesma função `renderEmail` do rascunho.
**Tela da lista de e-mails:** abas por lista, mais "Nova lista", e um campo para o nome da lista. Os contatos aparecem em uma tabela com nome e e-mail editáveis direto nas células, botão "Remover" em cada linha e "Adicionar contato" no fim. Endereço inválido ganha a mensagem "E-mail inválido: não entra no envio", sempre em texto, nunca só em cor. Um contador mostra o total e os inválidos. "Salvar lista" grava na planilha; "Importar planilha" lê as colunas nome e email de outra planilha Google e coloca os contatos na mesma tabela para revisão.

## Catálogo de blocos
Cada bloco é um objeto JSON com `id`, `type` e `props`. Todos têm versão HTML de e-mail baseada em tabelas e estilos inline.
Bloco
 | Propriedades editáveis
 | Observação
 | 
Cabeçalho
 | Logo, título, subtítulo, número da edição, período
 | Primeiro bloco; logo vem do Drive
 | 
Título de seção
 | Texto, nível (H2/H3), cor
 |  | 
Texto
 | Rich text simples: negrito, itálico, link, lista
 | Colar texto limpa a formatação
 | 
Linha divisória
 | Cor, espessura, espaçamento
 |  | 
KPIs de texto
 | 2 a 4 itens com valor, rótulo e variação (alta, queda, estável)
 | Variação mostra seta e cor
 | 
Gráfico de barras
 | Título, lista de barras (rótulo e valor em campos separados, com adicionar e remover), cor
 | Desenhado como imagem PNG gerada no backend (ver abaixo)
 | 
Gráfico de linha
 | Título, lista de pontos (rótulo e valor em campos separados, com adicionar e remover), cor
 | Idem
 | 
Imagem
 | Arquivo do Drive, legenda, link, largura
 | Troca de imagem por upload ou escolha da pasta
 | 
GIF
 | Arquivo do Drive, legenda, link
 | Mesmo fluxo da imagem
 | 
Entregas da semana
 | Lista de itens com título, descrição curta e status
 | Equivale ao changelog
 | 
Erros em andamento
 | Lista com título, impacto, responsável e previsão
 | Status em cores
 | 
Destaque / aviso
 | Texto e tipo (informação, atenção, crítico)
 |  | 
Botão / link
 | Texto e URL
 | Botão em tabela, compatível com Outlook
 | 
Rodapé
 | Contato, texto legal, link para descadastro
 | Pré-preenchido pela aba Configurações
 | 
**Gráficos em e-mail:** Gmail e Outlook não executam JavaScript nem SVG inline de forma confiável. Por isso o gráfico é desenhado em `<canvas>` ou SVG no editor e, no momento de gerar o e-mail, convertido em PNG, salvo no Drive e referenciado por URL pública da empresa. Alternativa mais simples para a primeira versão: barras horizontais feitas com tabelas HTML e `width` em porcentagem, que funcionam em qualquer cliente sem imagem.

## Modelo padrão do boletim
O boletim semanal de produto digital já vem montado com a ordem abaixo; a equipe só troca textos, números e imagens. A lista é uma proposta para validar com a equipe.

- **Cabeçalho:** nome do boletim, número da edição, período da semana.

- **Destaque da semana:** 2 a 3 linhas com o fato mais importante.

- **KPIs de produto:** 3 a 4 indicadores com variação (por exemplo, volume de uso, taxa de conclusão, NPS, tempo médio).

- **Gráfico de linha:** evolução do indicador principal nas últimas semanas.

- **Entregas da semana:** o que foi para produção, com status.

- **Em andamento e próximas entregas:** o que está em desenvolvimento e a previsão.

- **Erros em andamento:** impacto, responsável e previsão de correção.

- **Decisões e bloqueios:** o que precisa de apoio de quem lê.

- **Divisória e rodapé:** contato da equipe e link para o material completo.

## Modelo de dados
A Planilha guarda apenas índices e listas; o conteúdo de cada boletim vive em um arquivo JSON no Drive.
Aba
 | Colunas
 | Uso
 | 
`Boletins`
 | id, nome, autor, criado_em, atualizado_em, status (rascunho, enviado, excluído), id_arquivo_drive, editando_por, editando_desde
 | Índice exibido no "Abrir"
 | 
`Listas`
 | lista, nome, email, ativo
 | Destinatários importados
 | 
`Envios`
 | data_hora, boletim_id, usuario, lista, qtd_destinatarios, tipo (rascunho ou envio), resultado
 | Auditoria
 | 
`Config`
 | chave, valor
 | ID da pasta do Drive, remetente, assunto padrão, texto do rodapé, cores da marca
 | 
**Estrutura do JSON do boletim:**
**Drive:** uma pasta raiz (ID na aba `Config`) com subpastas `boletins/` (JSON) e `midia/` (imagens, GIFs, PNGs de gráficos). O campo `versao` permite migrar boletins antigos se o formato mudar.
**Imagens por arrastar e colar:** em todo bloco com imagem (Imagem, GIF e Mockup de tela) o usuário pode arrastar um arquivo para a área da imagem ou colar um print com Ctrl+V. O navegador lê o arquivo (`FileReader`, evento `drop` ou `paste`), reduz para no máximo 1280 px de largura em um `<canvas>`, converte para base64 e envia ao servidor com `google.script.run` em uma chamada só (limite prático de poucos MB). O servidor grava o arquivo em `midia/` e chama `file.setSharing(DriveApp.Access.DOMAIN, DriveApp.Permission.VIEW)`, que deixa o arquivo visível a toda a empresa em modo leitura, e devolve o ID para o JSON do boletim. Arquivos que não são imagem são recusados com aviso. Na hora do rascunho no Gmail, as imagens vão como `inlineImages`, para aparecerem mesmo se o link do Drive não abrir para o destinatário.
**Mockup de tela:** bloco com título, legenda, texto da barra de endereço (ou título da tela) e alternância Desktop ou Mobile. No canvas a moldura é HTML e CSS; no e-mail, a moldura é montada com tabelas e a captura entra como PNG.
**Importação d****a lista de e-mails****:** o usuário escolhe uma planilha Google pelo seletor do Drive (ou cola o link); o backend lê as colunas `nome` e `email`, valida o formato, remove duplicados e grava na aba `Listas` com o nome da lista. Na tela, cada nome e e-mail pode ser corrigido direto na tabela; endereço inválido aparece marcado com texto e fica fora do envio, e "Salvar lista" regrava a aba.

## E-mail, rascunho e lista de e-mails
Um único gerador (`renderEmail(json)`) produz o HTML final. O editor, o botão "Copiar HTML", o rascunho e o envio usam exatamente a mesma função, o que garante que o que se vê é o que chega.
**HTML de e-mail**

- Layout em tabelas aninhadas, largura máxima 640 px, estilos inline, sem JavaScript, sem `flex` e sem `grid`.

- Fontes seguras (Arial, Helvetica) e cores em hexadecimal.

- Texto alternativo em toda imagem; largura e altura explícitas.

- Imagens referenciadas por URL do Drive com compartilhamento "qualquer pessoa da organização com o link". Para destinatários externos, a alternativa é anexar as imagens como inline (`inlineImages` do `GmailApp`), que é o método recomendado.
**Rascunho no Gmail**

- O usuário clica em "Rascunho no Gmail" e informa assunto e lista de destinatários (ou nenhuma).

- O backend chama `renderEmail`, busca as imagens no Drive como blobs e chama `GmailApp.createDraft(para, assunto, textoSimples, { htmlBody, inlineImages, bcc })`.

- O app mostra um link para abrir o rascunho no Gmail, e a ação é registrada na aba `Envios`.
**Lista de e-mails**** com cópia oculta**

- O destinatário principal (`to`) é o próprio remetente ou um endereço de grupo; todos os contatos da lista vão em `bcc`, de modo que ninguém vê os demais.

- Lotes de até 50 endereços por mensagem, para respeitar limites do Gmail e facilitar o reenvio de um lote que falhe.

- Antes de criar o rascunho, o app mostra um resumo (lista, quantidade, assunto) e exige confirmação em modal. A primeira versão não envia: só cria rascunhos, e a pessoa revisa e envia pelo Gmail.

- Cota diária de envio: cerca de 1.500 destinatários por dia em contas Google Workspace e 100 em contas gratuitas (verificar o limite atual do domínio). O app consulta `MailApp.getRemainingDailyQuota()` e avisa antes de estourar.

## Estrutura do projeto
Os arquivos são pequenos e com uma responsabilidade cada, para que o agente de IA consiga gerar e corrigir um por vez.
Arquivo
 | Tipo
 | Responsabilidade
 | 
`Code.gs`
 | Servidor
 | `doGet()`, `include()`, configuração geral, permissões
 | 
`Boletins.gs`
 | Servidor
 | `listarBoletins`, `abrirBoletim`, `salvarBoletim`, `excluirBoletim`, bloqueio de edição
 | 
`Midia.gs`
 | Servidor
 | `uploadMidia`, `listarMidia`, `gerarPngGrafico`, miniaturas
 | 
`Render.gs`
 | Servidor
 | `renderEmail(json)` e um renderizador por tipo de bloco
 | 
`Email.gs`
 | Servidor
 | `criarRascunho`, `rascunhoParaLista`, controle de cota
 | 
`ListaEmails``.gs`
 | Servidor
 | `importarLista`, `listarListas`, validação de e-mails
 | 
`Index.html`
 | Cliente
 | Estrutura da tela e inclusão dos demais arquivos
 | 
`Estilos.html`
 | Cliente
 | CSS do editor (dentro de `<style>`)
 | 
`Estado.html`
 | Cliente
 | Estado do boletim, desfazer e refazer, salvamento automático
 | 
`Blocos.html`
 | Cliente
 | Definição dos tipos de bloco, valores padrão e esquema de propriedades
 | 
`Canvas.html`
 | Cliente
 | Desenho dos blocos, seleção, edição com duplo clique, arrastar
 | 
`Propriedades.html`
 | Cliente
 | Painel da direita, gerado a partir do esquema de cada bloco
 | 
`Menu.html`
 | Cliente
 | Menu superior, modais de abrir, excluir, lista de e-mails e modo de pré-visualização
 | 
**Decisão importante:** o esquema de propriedades de cada bloco fica declarado uma só vez em `Blocos.html`. O painel de propriedades e os valores padrão saem desse esquema, e o renderizador de e-mail lê as mesmas propriedades. Para adicionar um novo tipo de bloco basta incluir uma entrada no esquema e uma função em `Render.gs`.
**Permissões (****`appsscript.json`****):** `drive`, `spreadsheets` e `gmail.compose` (criar rascunhos). Como a primeira versão não envia e-mails, `gmail.send` fica de fora. Usar os menores escopos possíveis.

## Design system da empresa
O app é construído direto para o Apps Script desde a fase 0, sem portar nada de uma versão local. O design system entra por uma camada de tema isolada, para que trocar de ambiente ou de marca mexa em um arquivo só.
**Por que o porte costuma falhar:** apps feitos para rodar local usam npm, bundler, React, módulos ES, Tailwind ou Bootstrap por CDN, fontes e ícones externos, `fetch`, `localStorage` e arquivos `.css` e `.js` separados. O Apps Script serve apenas arquivos HTML incluídos por `include()`, sem build, dentro de um iframe com restrições. O que depende de qualquer item acima quebra.
**Como o design system entra no plano**

- O arquivo MD do design system é anexado ao agente, dentro do ambiente da empresa, junto com este plano.

- Antes de qualquer código, o agente entrega um relatório de compatibilidade: cada item do MD (cores, fontes, espaçamento, botões, ícones, componentes) com a coluna "funciona no iframe?", "funciona em e-mail?" e "substituto".

- Depois de aprovado, o agente gera dois arquivos de tema e mais nada recebe cor ou fonte escrita direto no código:

- `Tema.html`: variáveis CSS (`--cor-primaria`, `--fonte-base`, `--espaco-2`, `--raio`) usadas pelo editor, com classes simples para botão, campo, modal e cartão.

- `Tema.gs`: os mesmos valores como objeto JSON com cores em hexadecimal fixo, usado pelo `renderEmail`. E-mail não aceita `var()`, `flex` nem `grid`.

- O editor lê só as variáveis; o e-mail lê só o objeto. Trocar o design system depois significa regerar esses dois arquivos.
**Itens do design system que precisam de substituto**
Item comum no MD
 | Problema
 | Substituto
 | 
Fonte web (Google Fonts, fonte própria por URL)
 | Pode não carregar no iframe e nunca carrega em vários clientes de e-mail
 | Declarar fonte com alternativas (`Fonte, Arial, sans-serif`); no e-mail usar só Arial ou Helvetica
 | 
Biblioteca de ícones (Font Awesome, Material Icons)
 | Depende de CDN e de fonte externa
 | SVG inline, guardado em um arquivo `Icones.html`
 | 
Componentes React, Web Components, Tailwind, Bootstrap
 | Exigem build ou CDN
 | Recriar com HTML, CSS e JS puros, usando só as medidas e cores do MD
 | 
Sombras, gradientes, animações, modo escuro
 | Funcionam no editor, falham no e-mail
 | Permitidos no editor; no e-mail, cor sólida e borda
 | 
Logo e imagens da marca
 | Caminho local não existe no Apps Script
 | Subir para a pasta `midia/` do Drive e guardar o ID na aba `Config`
 | 
**Texto para colar no agente, com o MD anexado**
**Se o MD não puder sair da empresa:** como ele só existe lá, rode o passo 1 e o passo 2 dentro do ambiente da empresa e traga para cá apenas as regras de compatibilidade, sem o conteúdo do MD. Este plano continua valendo sem alterações.

## Design system Porto Seguro: tema do app
O design system selecionado (vertical Porto Seguro) é o tema padrão do gerador. Esta seção traz os valores dele, para que o agente trabalhe só com este plano, mesmo sem acesso ao arquivo original. A paleta do sistema se declara "operacional", baseada na identidade pública; como o boletim é interno, ela se aplica sem restrição.
**Decisão central:** a biblioteca de componentes do sistema (`bundle.js`) exige React 18 carregado à parte, o que não cabe no Apps Script (sem CDN, sem build). Por isso o app usa só os tokens (cores, tipografia, espaços, raios) e recria os 7 componentes em HTML, CSS e JS puros, seguindo as regras de cada um.
**Tokens do tema claro** (o editor e o e-mail usam o tema claro; o escuro fica fora da v1):
Papel
 | Token
 | Valor
 | 
Fundo da página / canvas
 | `--background-secondary`
 | `#f5f7f8`
 | 
Fundo de card
 | `--background-primary`
 | `#ffffff`
 | 
Fundo de marca suave, linha selecionada
 | `--background-brand-soft`
 | `#f1fafc`
 | 
Texto principal, títulos, números
 | `--text-primary`
 | `#1f1f1f`
 | 
Texto secundário
 | `--text-secondary`
 | `#4a4f55`
 | 
Azul institucional (cabeçalho, links, botão primário, número de KPI)
 | `--porto-blue`
 | `#0046c0`
 | 
Azul da vertical (assinatura, destaque pontual; nunca texto sobre branco)
 | `--porto-seguro-blue`
 | `#00a6d8`
 | 
Texto sobre o azul da vertical
 | `--on-seguro-blue`
 | `#1f1f1f`
 | 
Texto sobre azul institucional
 | `--on-brand`
 | `#ffffff`
 | 
Bordas e divisores
 | `--border-default`
 | `#dde2e6`
 | 
Borda de campo de entrada
 | `--border-control`
 | `#737a82`
 | 
Anel de foco (2 px)
 | `--focus-ring`
 | `#0046c0`
 | 
Sucesso: indicador / fundo / texto
 | `--status-success`, `-bg`, `-ink`
 | `#328a62` / `#e9f5ef` / `#1e5c41`
 | 
Atenção: indicador / fundo / texto
 | `--status-warning`, `-bg`, `-ink`
 | `#d79324` / `#fff4de` / `#7a4f00`
 | 
Crítico: indicador / fundo / texto
 | `--status-critical`, `-bg`, `-ink`
 | `#c84c4c` / `#fbeaea` / `#8f2a2a`
 | 
Informação: indicador / fundo
 | `--status-info`, `-bg`
 | `#0075d5` / `#e9f4fc`
 | 
Sem avaliação (farol cinza)
 | `--status-neutral`
 | `#737a82`
 | 
Gráficos, séries 1 a 5 (nesta ordem)
 | `--chart-1` a `--chart-5`
 | `#0046c0`, `#00a6d8`, `#54c2e3`, `#aab1b7`, `#003078`
 | 
**Tipografia.** Fonte oficial: Porto Roobert (proprietária). Pilha do sistema: `"Porto Roobert", "Inter", Arial, sans-serif`; em Google Workspace, a ordem recomendada é Porto Roobert, Arial, Roboto.
Estilo
 | Tamanho / entrelinha
 | Peso
 | Uso no boletim
 | 
`display`
 | 48 px / 1,1
 | 600
 | Não usado no e-mail
 | 
`h1`
 | 32 px / 1,2
 | 600
 | Título do boletim
 | 
`h2`
 | 24 px / 1,25
 | 600
 | Título de seção
 | 
`h3`
 | 20 px / 1,3
 | 500
 | Subtítulo
 | 
`body`
 | 16 px / 1,5
 | 400
 | Texto corrido
 | 
`body-sm`
 | 14 px / 1,5
 | 400
 | Tabelas e descrições
 | 
`label`
 | 12 px / 1,4
 | 500
 | Metadados, rótulos de KPI
 | 
`kpi`
 | 40 px / 1,1
 | 600
 | Número de KPI
 | 
**Espaços e formas.** Espaços: 4, 8, 12, 16, 20, 24, 32 e 48 px (`--space-1` a `--space-12`). Card: padding de 16 a 24 px e gap de 12 a 20 px. Raios: botão e campo 8 px, card 12 px, container 16 a 24 px, selo 999 px. Sombra: nenhuma por padrão; no máximo `0 1px 2px rgba(31,31,31,0.06)`.
**Como o tema entra no código**
< */
:root {
  --background-primary: #ffffff;
  --background-secondary: #f5f7f8;
  --background-brand-soft: #f1fafc;
  --text-primary: #1f1f1f;
  --text-secondary: #4a4f55;
  --porto-blue: #0046c0;
  --porto-seguro-blue: #00a6d8;
  --border-default: #dde2e6;
  --border-control: #737a82;
  --focus-ring: #0046c0;
  --font-sans: "Porto Roobert", "Inter", Arial, sans-serif;
  --space-2: 8px; --space-4: 16px; --space-5: 20px; --space-6: 24px;
  --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px; --radius-pill: 999px;
}]]>O objeto equivalente em `Tema.gs` repete os valores em hexadecimal fixo para o e-mail, com a fonte `'Porto Roobert', Arial, Roboto, sans-serif`. Quem não tem a Porto Roobert instalada vê Arial, sem quebra.
**Os 7 componentes do sistema, recriados sem React**
Componente
 | Onde aparece no app
 | Regra do sistema a respeitar
 | 
`Button` (primário, secundário, terciário, versão Porto Seguro)
 | Menu superior, modais, bloco botão do e-mail
 | Primário: fundo `#0046c0`, texto branco, raio 8 px. No e-mail, botão em tabela com `bgcolor`
 | 
`Card`
 | Cada bloco no canvas e no e-mail
 | Fundo branco, borda `#dde2e6`, raio 12 px
 | 
`KpiCard`
 | Bloco de KPIs
 | Ordem: número, rótulo, comparativo, contexto. Número em `#0046c0`, 40 px, peso 600. Variação com tom positivo, negativo ou neutro
 | 
`Farol`
 | Entregas, erros em andamento, destaque
 | Ponto colorido mais texto em fundo suave (`-bg`), texto em `-ink`. Nunca só a cor
 | 
`ProgressBar`
 | Avanço de entregas
 | Rótulo e percentual em texto. No e-mail, barra feita com tabela e `width` em %
 | 
`Table`
 | Entregas, erros, decisões
 | Cabeçalho `#f5f7f8`, divisores `#dde2e6`, linha selecionada `#f1fafc`; sem cabeçalho azul saturado
 | 
`Input`
 | Painel de propriedades e modais
 | Borda `#737a82`, raio 8 px, foco com anel sólido de 2 px em `#0046c0`, dica e mensagem de erro em texto
 | 
**Regras de conteúdo e identidade que valem para o boletim**

- Cada boletim abre com uma mensagem executiva de uma frase (bloco "Destaque da semana") que responde: onde estamos, o que mudou, o que preocupa, qual decisão é necessária.

- Português do Brasil, tom executivo e direto. Números no padrão brasileiro: `32,4%`, `↑ 3,2 p.p.`, `vs. período anterior`, datas `28/08`. A função de formatação de números fica em um único lugar do código.

- Status sempre com texto, por exemplo "Atenção: integração crítica prevista para 28/08".

- Composição: maioria branca e neutra, azul como assinatura. No máximo 4 a 5 cores por boletim e nenhuma cor diferente por indicador. Cores de status em gráfico só quando o significado for objetivo.

- Não usar `#00a6d8` como cor de texto sobre branco nem texto branco sobre ele; usar `#1f1f1f`. Não preencher blocos grandes de texto com `#00a6d8`.

- Gráficos usam as cinco cores de série na ordem indicada, sem arco-íris.

- Ícones: o sistema não traz biblioteca. Usar poucos SVG lineares e arredondados, inline no editor. No e-mail, evitar ícones e usar texto e símbolos (↑, ↓).
**Logo.** O logo oficial é o arquivo `assets/Logos/Porto_2022.svg` do design system (138 × 32 px, tinta única preta). Regras: usar sempre esse arquivo, nunca redesenhar, manter proporção e cor, sem sombra ou contorno, sobre fundo branco, `#f5f7f8` ou `#f1fafc`. Gmail e Outlook não exibem SVG de forma confiável, então o e-mail precisa do mesmo logo em PNG: pedir o PNG ao time de marca (Brand/Creative Lab) ou exportar o arquivo oficial sem alterá-lo. Guardar SVG e PNG na pasta `midia/` do Drive, com os IDs na aba `Config`. O sistema avisa que o logo da vertical Porto Seguro, com descritivo, vem do Brand/Creative Lab; o arquivo atual é o institucional.
**O que não usar do pacote do sistema no Apps Script**

- `components/bundle.js` e `bundle.css`: dependem de React 18 e do objeto `window.PortoSeguro`.

- `tokens.css` inteiro: use como referência. Se for colado em `Tema.html`, remova qualquer `@font-face` que aponte para URL externa; deixe a pilha de fontes com Arial como alternativa.

- Tema escuro (`data-theme="dark"`) e `design-system.json`, `manifest.json`, `index.d.ts`: sem uso na v1.
**Critério de aceite do tema:** nenhuma cor, fonte ou espaçamento fora de `Tema.html` e `Tema.gs`; as 5 cores de gráfico na ordem correta; todo status com texto; o boletim gerado passa no checklist do sistema (vertical identificada, azul como destaque, bastante área neutra, contraste suficiente, logo íntegro).

## Como usar o protótipo
O protótipo mostra como o app deve parecer e se comportar. Este plano é a especificação: se os dois divergirem, vale o plano.

- **O que é:** um desenho interativo em formato de design (`.dc.html`, com `sc-if`, `sc-for` e uma classe `DCLogic`). Não é código de Apps Script e não roda lá.

- **O que o agente deve fazer:** reproduzir layout, textos e comportamento das telas (editor, pré-visualização, lista de e-mails, abrir, excluir, rascunho) e escrever o código do zero, com as regras da seção do iframe.

- **O que o agente não deve fazer:** copiar, converter ou portar o arquivo do protótipo. Foi esse tipo de porte que falhou na versão anterior.

- **Como entregar:** anexe ao agente este plano, o arquivo MD do design system da empresa e capturas de tela das telas do protótipo, sem o código dele.

- **Itens que o protótipo só simula:** salvar no Drive, importar planilha, enviar imagem ao Drive, criar rascunho no Gmail e arrastar blocos com o mouse (no protótipo há só Subir e Descer).

- **Ordem de construção:** seguir as fases do roadmap abaixo, começando por um esqueleto que roda no Apps Script com salvar e abrir.
Texto sugerido para o início da conversa com o agente:
Siga o plano anexo como especificação. O protótipo é só referência visual: reproduza layout, textos e comportamento, mas escreva o código do zero para Apps Script (HtmlService, `google.script.run`, textarea transparente para edição, sem contenteditable, sem `alert`, `confirm` ou `prompt`, sem armazenamento local). Não copie nem converta o arquivo do protótipo. Se o plano e o protótipo divergirem, vale o plano.

## Roadmap, forma de trabalho com o agente e riscos
O app sai em cinco fases curtas. Cada fase termina com algo que roda e que o agente (Claude ou Gemini) testa antes de seguir. A estimativa abaixo é de trabalho do agente com revisão humana, e não um prazo garantido.
Fase
 | Entrega
 | Critério de aceite
 | Estimativa
 | 
0. Preparação
 | Planilha com as 4 abas, pasta no Drive, projeto Apps Script, `appsscript.json`
 | Web App abre para um usuário do domínio e lê a aba `Config`
 | 0,5 dia
 | 
1. Editor
 | Paleta, canvas, painel, 6 blocos básicos (cabeçalho, título, texto, divisória, KPIs, rodapé), edição direta de todo texto, arrastar, desfazer, modo de pré-visualização
 | Montar um boletim de 8 blocos sem erro no console e reordenar com mouse
 | 2 a 3 dias
 | 
2. Nuvem
 | Novo, Abrir, Salvar, Excluir, salvamento automático, bloqueio de edição
 | Salvar, fechar, reabrir em outro navegador e ver o mesmo boletim
 | 1 a 2 dias
 | 
3. Mídia e gráficos
 | Imagem, GIF, mockup de tela (desktop ou mobile), gráficos de barras e linha, entregas, erros em andamento, destaque, botão
 | Trocar imagem pelo painel; gráfico aparece igual no canvas e no e-mail
 | 2 a 3 dias
 | 
4. E-mail e lista de e-mails
 | `renderEmail`, copiar HTML, rascunho no Gmail, importação de lista, rascunho com `bcc` em lotes, log
 | Rascunho abre no Gmail e no Outlook com visual correto; 120 contatos importados sem duplicados
 | 2 a 3 dias
 | 
5. Acabamento
 | Tema/cores da marca, modelo de boletim semanal pré-pronto, ajuda curta, teste com 3 usuários
 | Equipe monta o boletim real da semana sem apoio
 | 1 a 2 dias
 | 
**Como conduzir o agente de IA**

- Entregar este documento como especificação e pedir uma fase por vez, sempre começando por: "leia a seção de regras do iframe e não use nada da coluna Evitar".

- Pedir o código arquivo por arquivo, conforme a tabela de estrutura, e não um único arquivo gigante.

- Em cada fase, pedir que o agente liste o que testou e o que não pôde testar. Como o agente não executa o Apps Script por conta própria, o teste final no navegador é humano: abrir o console (F12) e colar de volta qualquer erro.

- Para publicar, usar `clasp` (CLI do Apps Script) se o agente tiver acesso ao terminal; senão, copiar arquivo por arquivo no editor do Apps Script.

- Cada nova versão do Web App exige "Nova implantação"; o endereço `/dev` serve para testes.
**Riscos e como reduzi-los**
Risco
 | Impacto
 | Mitigação
 | 
Recurso do iframe não funciona (arrastar, copiar, upload)
 | Alto
 | Regras obrigatórias acima; alternativas por botão; teste da fase 1 antes de seguir
 | 
E-mail aparece diferente no Outlook
 | Médio
 | Layout em tabelas, teste de rascunho no Outlook e no Gmail na fase 4
 | 
Imagens do Drive não carregam para quem recebe
 | Médio
 | `inlineImages` no rascunho; evitar link do Drive no HTML final
 | 
Envio acidental para a lista errada
 | Alto
 | Rascunho como padrão, resumo e confirmação antes do envio, log na aba `Envios`
 | 
Duas pessoas editam o mesmo boletim
 | Baixo
 | Bloqueio com expiração e aviso "em edição por"
 | 
Política de TI do domínio bloqueia Web App ou escopos de Gmail
 | Médio
 | Confirmar com TI na fase 0
 | 
**D****ec****i****s****õ****es ****t****o****madas**
Decisão
 | Efeito
 | 
Só rascunho
 | Sem envio direto na v1. O app cria o rascunho no Gmail de quem clicou, e a pessoa revisa e envia. O escopo `gmail.send` não é pedido
 | 
Só internos
 | Imagens podem ficar no Drive com acesso restrito à organização. `inlineImages` continua como plano B se alguma imagem não carregar
 | 
Identidade Porto
 | Tema vem do design system Porto Seguro selecionado; os valores estão na seção "Design system Porto Seguro: tema do app"
 | 
Report semanal de produto digital
 | Modelo pré-montado, descrito na seção "Modelo padrão do boletim"
 | 
Usuário que acessa
 | Cada rascunho nasce na conta de quem clicou; cada pessoa autoriza o app uma vez e precisa de acesso à planilha e à pasta do Drive
 | 
Claude Code
 | Há terminal: publicar com `clasp` e deixar um arquivo `CLAUDE.md` na raiz com as regras do iframe e do tema, para valer em toda sessão
 | 
