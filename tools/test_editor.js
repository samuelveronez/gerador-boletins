// Uso: NODE_PATH=$(npm root -g) node test_editor.js <pasta-com-index.html>
const { chromium } = require('playwright');
const zlib = require('zlib');
function png(w, h) { // PNG retangular simples (w x h) para testar o recorte quadrado
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (tp, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(tp), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = x < w / 2 ? 255 : 0; raw[o + 1] = 70; raw[o + 2] = 192; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
  const erros = []; p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource|CORS policy/.test(m.text())) erros.push(m.text()); }); p.on('pageerror', e => erros.push('PAGEERROR ' + e.message));
  let falhas = 0; const ok = (c, msg) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + msg); };
  await p.goto('file://' + dir + '/index.html'); await p.waitForSelector('#app:not([hidden])');
  const n = () => p.$$eval('#folha .bloco', e => e.length);
  const tipo = (i) => p.$$eval('#folha .bloco', (e, i) => { const x = e[i]; return x.querySelector('.kpis') ? 'kpis' : x.querySelector('hr') ? 'div' : x.querySelector('.cab') ? 'cab' : x.querySelector('.rich') ? 'texto' : x.querySelector('.rod') ? 'rod' : 'titulo'; }, i);
  const ordem = async () => { const r = []; for (let i = 0; i < await n(); i++) r.push(await tipo(i)); return r; };

  // seleção: clicar fora do canvas tira a seleção; painel/paleta/menu mantêm
  await p.locator('#folha .bloco').nth(2).click({ position: { x: 300, y: 12 } });
  const sel = () => p.$$eval('#folha .bloco.sel', e => e.length);
  ok(await sel() === 1, 'clicar no bloco seleciona');
  await p.click('#painel h2'); ok(await sel() === 1, 'clicar no painel mantém a seleção');
  await p.click('#bt-previa'); await p.click('#bt-previa'); ok(await sel() === 1, 'menu superior mantém a seleção');
  await p.mouse.click(300, 900); ok(await sel() === 0, 'clicar no fundo (fora do canvas) tira a seleção');
  ok((await p.$eval('#painel', e => e.innerText)).includes('Selecione um bloco'), 'painel volta ao estado sem seleção');
  await p.locator('#folha .bloco').nth(2).click({ position: { x: 300, y: 12 } });
  await p.mouse.click(680, 960); ok(await sel() === 0, 'clicar abaixo do canvas também tira a seleção');
  await p.locator('#folha .bloco').nth(1).click({ position: { x: 300, y: 12 } });
  await p.click('[data-add="texto"]'); ok(await sel() === 1 && await n() === 7, 'paleta adiciona após o bloco selecionado e seleciona o novo'); await p.click('#bt-desfazer');
  await p.mouse.click(300, 900);
  // ---- inserir entre blocos: "+" na divisa e arraste da lateral
  const novo = async (tipo) => { await p.click('#bt-novo'); if (await p.$('[role="dialog"] >> text=Descartar')) await p.click('text=Descartar'); await p.click('#modal-raiz button >> text=' + (tipo || 'Em branco')); };
  const reset = async () => { await novo(); await p.mouse.click(300, 900); };
  await reset();
  const fb = await p.locator('#folha').boundingBox(); const cx = fb.x + fb.width / 2;
  const caixas = () => p.locator('#folha .bloco').evaluateAll(e => e.map(x => { const r = x.getBoundingClientRect(); return { t: r.top, b: r.bottom }; }));
  ok(await p.$$eval('.ins', e => e.length) === 7, '7 zonas de inserção (6 divisas incluindo topo, mais o fim)');
  let bx = await caixas(); await p.mouse.move(5, 5);
  const opz = (pos) => p.$eval('.ins[data-pos="' + pos + '"] .ins-bt', e => getComputedStyle(e).opacity);
  ok(await opz(2) === '0', '"+" oculto sem o mouse na divisa');
  await p.mouse.move(cx + 150, bx[2].t); ok(await opz(2) === '1' && await p.$eval('.ins[data-pos="2"] .ins-linha', e => getComputedStyle(e).opacity) === '1', '"+" e linha aparecem ao passar o mouse entre dois blocos');
  await p.mouse.move(cx, bx[2].t); await p.mouse.click(cx, bx[2].t);
  ok(await p.locator('#menu-ins').isVisible() && await p.locator('#menu-ins button').count() === 14, 'lista com os 14 tipos de bloco');
  ok(await sel() === 0, 'clicar no "+" não seleciona o bloco ao lado');
  await p.click('#menu-ins [data-tipo="kpis"]');
  let o = await ordem(); ok(o.length === 7 && o[2] === 'kpis' && o[3] === 'texto', 'bloco inserido exatamente na divisa clicada: ' + o.join(','));
  ok(await sel() === 1 && await p.$eval('#folha .bloco.sel', e => !!e.querySelector('.kpis')), 'bloco novo fica selecionado');
  await p.click('#bt-desfazer'); ok(await n() === 6, 'desfazer a inserção');
  // topo, fim
  await p.mouse.click(300, 900); bx = await caixas();
  await p.mouse.move(cx, bx[0].t); await p.mouse.click(cx, bx[0].t); await p.click('#menu-ins [data-tipo="titulo"]');
  o = await ordem(); ok(o[0] === 'titulo' && o.length === 7, 'inserir no topo (antes do primeiro)');
  await p.mouse.click(300, 900); bx = await caixas(); const ult = bx[bx.length - 1];
  await p.mouse.move(cx, ult.b); await p.mouse.click(cx, ult.b); await p.click('#menu-ins [data-tipo="divisoria"]');
  o = await ordem(); ok(o[o.length - 1] === 'div' && o.length === 8, 'inserir no fim (depois do último)');
  // menu fecha com Esc e com clique fora
  await p.mouse.click(300, 900); bx = await caixas();
  await p.mouse.move(cx, bx[1].t); await p.mouse.click(cx, bx[1].t); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape');
  ok(!(await p.locator('#menu-ins').isVisible()), 'Esc fecha a lista de tipos');
  await p.mouse.move(cx, bx[1].t); await p.mouse.click(cx, bx[1].t); await p.mouse.click(300, 900);
  ok(!(await p.locator('#menu-ins').isVisible()) && await n() === 8, 'clique fora fecha a lista sem inserir');
  await reset();
  // arrastar da lateral
  const pal = async (tipo, destino, soltarEm) => {
    const pb = await p.locator('[data-add="' + tipo + '"]').boundingBox();
    await p.mouse.move(pb.x + 20, pb.y + 10); await p.mouse.down(); await p.mouse.move(pb.x + 60, pb.y + 40, { steps: 4 });
    const fant = await p.$('.fantasma');
    await p.mouse.move(destino.x, destino.y, { steps: 8 });
    const linha = await p.$eval('#linha-queda', e => !e.hidden);
    if (soltarEm) await p.mouse.move(soltarEm.x, soltarEm.y, { steps: 4 });
    await p.mouse.up();
    return { fant: !!fant, linha };
  };
  bx = await caixas();
  let r = await pal('divisoria', { x: cx, y: bx[2].t + 2 });
  o = await ordem(); ok(r.fant && r.linha, 'durante o arraste: fantasma segue o mouse e linha mostra o destino');
  ok(o.length === 7 && o[2] === 'div' && o[3] === 'texto', 'arrastar da lateral insere entre os blocos: ' + o.join(','));
  ok(await p.$('.fantasma') === null && await p.$eval('#linha-queda', e => e.hidden) && await p.$eval('body', e => !e.classList.contains('arrastando')), 'fantasma e linha somem ao soltar');
  await p.click('#bt-desfazer'); bx = await caixas();
  r = await pal('kpis', { x: cx, y: bx[5].b + 2 }); o = await ordem(); ok(o[o.length - 1] === 'kpis' && o.length === 7, 'arrastar para depois do último bloco');
  await p.click('#bt-desfazer'); bx = await caixas();
  r = await pal('texto', { x: cx, y: bx[0].t + 2 }); o = await ordem(); ok(o[0] === 'texto' && o.length === 7, 'arrastar para antes do primeiro bloco');
  await p.click('#bt-desfazer');
  r = await pal('texto', { x: 1250, y: 400 }); ok(await n() === 6, 'soltar fora do canvas (no painel) não insere nada');
  const pb2 = await p.locator('[data-add="texto"]').boundingBox();
  await p.mouse.move(pb2.x + 20, pb2.y + 10); await p.mouse.down(); await p.mouse.move(pb2.x + 120, pb2.y + 10, { steps: 4 }); await p.mouse.move(pb2.x + 20, pb2.y + 10, { steps: 4 }); await p.mouse.up();
  ok(await n() === 6, 'arrastar e soltar de volta no botão não insere (sem clique duplo)');
  await p.mouse.move(pb2.x + 20, pb2.y + 10); await p.mouse.down(); await p.mouse.move(cx, bx[2].t, { steps: 6 }); await p.keyboard.press('Escape'); await p.mouse.up();
  ok(await n() === 6 && await p.$('.fantasma') === null, 'Esc cancela o arraste da lateral');
  await p.click('[data-add="texto"]'); ok(await n() === 7, 'clique simples na lateral continua inserindo');
  await p.click('#bt-previa'); ok(await p.$$eval('.ins', e => e.length) === 0, 'prévia não tem zonas de inserção'); await p.click('#bt-previa');
  await reset();
  // 3. sem rótulos de bloco
  ok(await p.$$eval('.chip, .rotulo-bloco', e => e.length) === 0, 'sem rótulos identificando o bloco');
  // 4. fontes
  ok((await p.$eval('body', e => getComputedStyle(e).fontFamily)).startsWith('Inter'), 'sistema usa Inter');
  ok((await p.$eval('#folha', e => getComputedStyle(e).fontFamily)).startsWith('Poppins'), 'boletim usa Poppins');
  ok((await p.$eval('#folha textarea', e => getComputedStyle(e).fontFamily)).startsWith('Poppins'), 'campos do boletim herdam Poppins');
  ok(await p.$eval('#painel', e => !/Poppins/.test(getComputedStyle(e).fontFamily)), 'painel (sistema) não usa Poppins');

  // 5 e 6. ícones só no hover/seleção; alça fora do canvas; ações à direita
  const bl = p.locator('#folha .bloco').nth(2);
  await p.mouse.move(5, 5);
  await p.click('#painel h2'); // tira seleção de foco
  await p.evaluate(() => { Estado.selId = null; Canvas.marcarSelecao(); });
  const op = (sel) => bl.locator(sel).evaluate(e => getComputedStyle(e).opacity);
  ok(await op('.alca') === '0' && await op('.acoes') === '0', 'ícones ocultos sem hover');
  await bl.hover({ position: { x: 300, y: 10 } });
  ok(await op('.alca') === '1' && await op('.acoes') === '1', 'ícones aparecem com o mouse sobre o bloco');
  const f = await p.locator('#folha').boundingBox(), al = await bl.locator('.alca').boundingBox(), ac = await bl.locator('.acoes').boundingBox();
  ok(al.x + al.width <= f.x, 'alça de arrastar fora do canvas (à esquerda)');
  ok(ac.x >= f.x + f.width, 'ações fora do canvas, à direita');
  ok(await bl.locator('.acoes button').count() === 4, '4 ações: subir, descer, duplicar, excluir: ' + await bl.locator('.acoes button').evaluateAll(e => e.map(x => x.getAttribute('aria-label')).join(' | ')));
  // alcançar o ícone pela lateral sem perder o hover
  await bl.hover({ position: { x: 300, y: 10 } });
  await p.mouse.move(ac.x - 20, ac.y + 10, { steps: 5 }); await p.mouse.move(ac.x + 10, ac.y + 14, { steps: 4 });
  ok(await op('.acoes') === '1', 'hover mantido ao ir até os ícones laterais');
  await p.mouse.move(5, 5); await p.evaluate(() => { Estado.selId = null; Canvas.marcarSelecao(); });
  await bl.click({ position: { x: 300, y: 12 } });
  await p.mouse.move(5, 5);
  ok(await op('.acoes') === '1', 'ícones ficam visíveis com o bloco clicado/selecionado');
  // ações funcionam
  const o0 = await ordem(); await bl.locator('[data-acao="subir"]').click(); const o1 = await ordem();
  ok(o1[1] === o0[2] && o1[2] === o0[1], 'ícone subir');
  const c0 = await n(); await p.locator('#folha .bloco.sel [data-acao="duplicar"]').click(); ok(await n() === c0 + 1, 'ícone duplicar');
  await p.locator('#folha .bloco.sel [data-acao="remover"]').click(); ok(await n() === c0, 'ícone excluir'); await p.click('#bt-desfazer'); ok(await n() === c0 + 1, 'desfazer exclusão'); await p.click('#bt-desfazer');
  // arrastar pela alça continua funcionando
  const t0 = await ordem(); const hv = p.locator('#folha .bloco').nth(1); await hv.hover({ position: { x: 300, y: 8 } });
  const g = await hv.locator('.alca').boundingBox(); const alvo = await p.locator('#folha .bloco').nth(5).boundingBox();
  await p.mouse.move(g.x + 8, g.y + 8); await p.mouse.down(); await p.mouse.move(g.x + 8, g.y + 60, { steps: 4 }); await p.mouse.move(g.x + 8, alvo.y + alvo.height - 4, { steps: 6 });
  ok(await p.$eval('#linha-queda', e => !e.hidden), 'linha de queda ao arrastar'); await p.mouse.up();
  const t1 = await ordem(); ok(t1[5] === t0[1], 'arrastar pela alça externa move o bloco');

  // 1. rich text
  const ti = (await ordem()).indexOf('texto'); const ed = p.locator('#folha .rich').first();
  await ed.click(); await p.keyboard.press('Control+a'); await p.keyboard.type('Primeira linha com negrito');
  await p.keyboard.press('Home'); await p.keyboard.press('Shift+End'); // seleciona a linha
  ok(await p.locator('#folha .bloco.sel .rich-bar').isVisible(), 'barra de formatação visível com o bloco selecionado');
  await p.click('.rich-bar [data-rich="negrito"]');
  ok(await ed.evaluate(e => e.innerHTML.includes('<b>')), 'negrito aplicado');
  ok(await p.evaluate(() => document.activeElement.classList.contains('rich')), 'editor mantém o foco após o botão');
  await p.click('.rich-bar [data-rich="italico"]'); ok(await ed.evaluate(e => e.innerHTML.includes('<i>')), 'itálico aplicado');
  await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('item um');
  await p.click('.rich-bar [data-rich="lista"]'); await p.keyboard.press('Enter'); await p.keyboard.type('item dois');
  ok(await ed.evaluate(e => e.querySelectorAll('ul li').length === 2), 'lista com marcadores (2 itens)');
  await p.click('.rich-bar [data-rich="numerada"]'); ok(await ed.evaluate(e => !!e.querySelector('ol')), 'lista numerada');
  // link
  await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('site aqui');
  await p.keyboard.press('Shift+Home');
  await p.click('.rich-bar [data-rich="link"]'); ok(await p.locator('.rich-link').isVisible(), 'formulário de link (sem prompt())');
  await p.fill('.rl-url', 'javascript:alert(1)'); await p.click('[data-rich="link-ok"]');
  ok(await p.locator('.rich-erro').isVisible() && !(await ed.evaluate(e => e.innerHTML.includes('javascript'))), 'link javascript: recusado');
  await p.fill('.rl-url', 'exemplo.com.br/pagina'); await p.keyboard.press('Enter');
  ok(await ed.evaluate(e => !!e.querySelector('a[href="https://exemplo.com.br/pagina"]')), 'link criado com https:// automático');
  const salvo = await p.evaluate(() => Estado.boletim.blocos.find(b => b.type === 'texto').props.texto);
  ok(/<b>/.test(salvo) && /<i>/.test(salvo) && /<ul>/.test(salvo) && /<a href="https:\/\/exemplo/.test(salvo) && !/<div|style=|class=/.test(salvo), 'HTML guardado é limpo: ' + salvo.slice(0, 90) + '…');
  // colar = texto puro
  await ed.click(); await p.keyboard.press('Control+End');
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'colado\nsegunda <b>linha</b>'); dt.setData('text/html', '<p style="color:red"><img src=x onerror="window.__x=1"><b>HTML</b></p>'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  const h = await ed.innerHTML();
  ok(h.includes('colado') && h.includes('&lt;b&gt;linha&lt;/b&gt;') && !h.includes('<img') && !h.includes('color:red') && await p.evaluate(() => window.__x) === undefined, 'colar entra como texto puro (HTML do clipboard ignorado)');
  // sanitizador direto
  const s = await p.evaluate(() => [
    Rich.limpar('<script>alert(1)</script><p onclick="x()" style="color:red">oi <strong>você</strong><img src=x onerror=1></p>'),
    Rich.limpar('<a href="javascript:alert(1)">x</a><a href="HTTP://ok.com" target=_blank onclick=1>y</a>'),
    Rich.limpar('<div><div>a</div><div>b</div></div><span style="font-weight:bold">c</span>'),
    Rich.limpar('<ul><li>um<ul><li>aninhado</li></ul></li></ul>'), Rich.limpar(''), Rich.limpar('texto solto')]);
  ok(s[0] === '<p>oi <b>você</b></p>', 'sanitizador remove script/atributos/img: ' + s[0]);
  ok(s[1] === '<p>x<a href="HTTP://ok.com">y</a></p>', 'sanitizador: javascript: vira texto, link ok mantido: ' + s[1]);
  ok(s[2] === '<p>a</p><p>b</p><p>c</p>', 'sanitizador normaliza div aninhado: ' + s[2]);
  ok(/^<ul><li>/.test(s[3]) && !/<ul><li>um<ul>/.test(s[3]), 'sanitizador achata lista aninhada: ' + s[3]);
  ok(s[4] === '' && s[5] === '<p>texto solto</p>', 'sanitizador: vazio e texto solto');
  // desfazer no rich
  await p.click('#painel h2'); const antes = await p.evaluate(() => Estado.boletim.blocos.find(b => b.type === 'texto').props.texto);
  await ed.click(); await p.keyboard.press('Control+End'); await p.keyboard.type(' extra'); await p.click('#painel h2');
  await p.keyboard.press('Control+z'); ok(await p.evaluate(() => Estado.boletim.blocos.find(b => b.type === 'texto').props.texto) === antes, 'Ctrl+Z desfaz a digitação no rich text');
  // prévia mostra rich renderizado e travado
  await p.click('#bt-previa'); ok(await p.$$eval('#folha [contenteditable], #folha textarea, #folha input, #folha .rich-bar, #folha .acoes, #folha .alca', e => e.length) === 0 && await p.$$eval('#folha table', e => e.length) > 0, 'prévia: e-mail renderizado, sem campos editáveis nem controles');
  await p.screenshot({ path: dir + '/previa.png', fullPage: true }); await p.click('#bt-previa');

  // 7. imagem lateral no cabeçalho
  await p.locator('#folha .bloco').first().click({ position: { x: 300, y: 20 } });
  await p.selectOption('#painel select[data-k="imagemLado"]', 'direita');
  ok(await p.$('#folha .cab-vazio') !== null, 'placeholder da imagem aparece (lado direito)');
  const fch = p.waitForEvent('filechooser'); await p.click('#folha .cab-vazio'); const fc = await fch;
  await fc.setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png(400, 200) });
  await p.waitForSelector('#folha .cab-img img');
  const d = await p.$eval('#folha .cab-img', e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  ok(d[0] === 128 && d[1] === 128, 'imagem quadrada 128x128 no cabeçalho');
  const lado = await p.evaluate(() => { const c = document.querySelector('.cab'), i = c.querySelector('.cab-img').getBoundingClientRect(), t = c.querySelector('.cab-txt').getBoundingClientRect(); return i.left > t.left; });
  ok(lado, 'imagem na lateral direita'); 
  const dim = await p.evaluate(() => new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = Object.values(window.__midias)[0]; }));
  ok(dim[0] === 480 && dim[1] === 480, 'upload recortado em quadrado 480x480 (original 400x200)');
  await p.selectOption('#painel select[data-k="imagemLado"]', 'esquerda');
  ok(await p.evaluate(() => { const c = document.querySelector('.cab'), i = c.querySelector('.cab-img').getBoundingClientRect(), t = c.querySelector('.cab-txt').getBoundingClientRect(); return i.left < t.left; }), 'imagem na lateral esquerda');
  await p.selectOption('#painel select[data-k="imagemTam"]', '160'); ok(await p.$eval('#folha .cab-img', e => e.getBoundingClientRect().width) === 160, 'tamanho 160');
  await p.fill('#painel input[data-k="imagemAlt"]', 'Foto da equipe'); ok(await p.$eval('#folha .cab-img img', e => e.alt) === 'Foto da equipe', 'texto alternativo');
  // arquivo que não é imagem
  const fch2 = p.waitForEvent('filechooser'); await p.click('#painel [data-acao="img-escolher"]'); const fc2 = await fch2;
  await fc2.setFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  ok((await p.$eval('#aviso', e => e.textContent)).includes('recusado'), 'arquivo que não é imagem é recusado com aviso');
  // desfazer remove imagem; refazer traz de volta (recarrega do servidor)
  await p.click('#painel [data-acao="img-remover"]'); ok(await p.$('#folha .cab-img img') === null, 'remover imagem');
  await p.click('#bt-desfazer'); await p.waitForSelector('#folha .cab-img img'); ok(true, 'desfazer restaura a imagem');
  await p.evaluate(() => { Estado.midia = {}; Midia.carregando = {}; Canvas.render(); }); await p.waitForSelector('#folha .cab-img img'); ok(true, 'imagem recarregada do servidor (midiaDataUrl)');

  // ===== Fase 2: nuvem =====
  const st = () => p.$eval('#nuvem-status', e => e.textContent);
  const aviso = () => p.$eval('#aviso', e => e.textContent);
  const esperar = (f) => p.waitForFunction(f, null, { timeout: 3000 });
  await p.evaluate(() => { Estado.novo(); Nuvem.hora = ''; Nuvem.mostrar(); });
  ok(await st() === 'Ainda não salvo' && await p.$eval('#bt-excluir', e => e.disabled), 'novo boletim: "Ainda não salvo" e Excluir desabilitado');
  await p.fill('#nome-boletim', 'Semana 49'); ok(await st() === 'Alterações não salvas', 'editar o nome marca alterações não salvas');
  await p.click('#bt-salvar'); await esperar(() => Estado.id);
  ok(await st() === 'Salvo às 10:00' && await p.evaluate(() => window.__salvos) === 1 && !(await p.$eval('#bt-excluir', e => e.disabled)), 'Salvar grava, mostra "Salvo às" e habilita Excluir');
  ok((await p.evaluate(() => Object.values(window.__bol)[0].json.nome)) === 'Semana 49', 'nome gravado no JSON');
  // salvar de novo mantém o mesmo id (atualiza, não duplica)
  await p.click('#folha .bloco >> nth=1'); await p.click('#painel [data-acao="duplicar"]'); ok(await st() === 'Alterações não salvas', 'duplicar bloco marca alterações');
  await p.keyboard.press('Control+s'); await esperar(() => window.__salvos === 2);
  ok(await p.evaluate(() => Object.keys(window.__bol).length) === 1, 'Ctrl+S atualiza o mesmo boletim (sem duplicar)');
  // salvamento automático
  await p.click('#painel [data-acao="duplicar"]'); await p.evaluate(() => Nuvem.tique()); await esperar(() => window.__salvos === 3);
  ok(await st() === 'Salvo às 10:00', 'tique (60 s) salva sozinho quando há alterações');
  await p.evaluate(() => { Nuvem.renovadoEm = Date.now() - 6 * 60000; Nuvem.tique(); }); await esperar(() => window.__renovados === 1);
  ok(true, 'sem alterações, renova o bloqueio a cada ~5 min');
  // falha ao salvar
  await p.click('#painel [data-acao="duplicar"]'); await p.evaluate(() => { window.__falharSalvar = true; }); await p.click('#bt-salvar');
  await esperar(() => !Nuvem.salvando && document.querySelector('#aviso').textContent.includes('Não foi possível'));
  ok(await st() === 'Alterações não salvas' && (await aviso()).includes('outra@x.com') && await p.$eval('#aviso', e => e.classList.contains('aviso-erro')), 'falha ao salvar: avisa em vermelho e mantém "não salvas"');
  await p.evaluate(() => { window.__falharSalvar = false; }); await p.click('#bt-salvar'); await esperar(() => Estado.sujo === false);
  // Novo com alterações: modal de 3 opções
  const idAntigo = await p.evaluate(() => Estado.id), nBlocos = await p.evaluate(() => Estado.boletim.blocos.length);
  await p.click('#painel [data-acao="duplicar"]'); await p.click('#bt-novo');
  ok(await p.locator('#modal-raiz button').count() === 3 && (await p.$eval('#modal-raiz', e => e.innerText)).includes('alterações não salvas'), 'Novo com alterações pergunta: cancelar, descartar, salvar');
  await p.click('#modal-raiz button >> text=Cancelar'); ok(await p.evaluate(() => Estado.id) === idAntigo && await p.evaluate(() => Estado.sujo), 'Cancelar mantém o boletim');
  await p.click('#bt-novo'); await p.click('#modal-raiz button >> text=Salvar e continuar'); await p.click('#modal-raiz button >> text=Em branco'); await esperar(() => Estado.id === null && !Estado.sujo);
  await p.waitForTimeout(100);
  ok(await p.evaluate(() => window.__bol[Object.keys(window.__bol)[0]].json.blocos.length) === nBlocos + 1 && await p.evaluate(() => window.__liberados.includes(Estado.id) || window.__liberados.length > 0), 'Salvar e continuar grava, libera o bloqueio e abre um novo');
  ok(await st() === 'Ainda não salvo', 'novo boletim sem id');
  // Abrir
  await p.evaluate(() => { window.__bol['bolX'] = { json: { versao: 1, nome: 'Da outra pessoa', blocos: [{ id: 'z1', type: 'titulo', props: { texto: 'Olá' } }] }, ms: 1 }; window.__outro['bolX'] = 'maria@x.com'; });
  await p.click('#bt-abrir'); await p.waitForSelector('.bol-item');
  ok(await p.locator('.bol-item').count() === 2 && await p.locator('.bol-item:disabled').count() === 1 && (await p.$eval('.bol-item:disabled', e => e.innerText)).includes('Em edição por maria@x.com'), 'lista mostra 2 boletins; o bloqueado fica desabilitado com o nome de quem edita');
  await p.press('body', 'Escape'); ok(await p.locator('#modal-raiz .modal').count() === 0, 'Esc fecha o modal');
  await p.click('#bt-abrir'); await p.waitForSelector('.bol-item'); await p.click('.bol-item:not(:disabled)');
  await esperar(() => Estado.id && Estado.id !== 'bolX');
  ok(await p.inputValue('#nome-boletim') === 'Semana 49' && await p.evaluate(() => Estado.boletim.blocos.length) === nBlocos + 1 && await st() === 'Salvo', 'abrir carrega o JSON, o nome e os blocos');
  ok(await p.evaluate(() => Estado.desfazer.length) === 0, 'histórico de desfazer zerado ao abrir');
  // bloqueio recusado pelo servidor
  await p.evaluate(() => { window.__bol['bolX'].json.nome = 'Da outra pessoa'; Estado.id = 'bolA'; });
  await p.evaluate(() => Nuvem.carregar('bolX')); await esperar(() => document.querySelector('#aviso').textContent.includes('maria@x.com'));
  ok(await p.evaluate(() => Estado.id) === 'bolA', 'abrir boletim bloqueado é recusado e mantém o atual');
  // falha ao listar
  await p.evaluate(() => { Estado.id = Object.keys(window.__bol).find(k => k !== 'bolX'); window.__falharLista = true; });
  await p.click('#bt-abrir'); await p.waitForSelector('#modal-raiz .erro'); ok((await p.$eval('#modal-raiz .erro', e => e.innerText)).includes('falha na lista'), 'falha ao listar mostra o erro no modal');
  await p.press('body', 'Escape'); await p.evaluate(() => { window.__falharLista = false; });
  // Excluir
  await p.click('#bt-excluir'); ok((await p.$eval('#modal-raiz', e => e.innerText)).includes('lixeira do Drive'), 'Excluir pede confirmação');
  await p.click('#modal-raiz button >> text=Cancelar'); ok(await p.evaluate(() => !!Estado.id), 'Cancelar não exclui');
  const qtd = await p.evaluate(() => Object.keys(window.__bol).length);
  await p.click('#bt-excluir'); await p.click('#modal-raiz button >> text=Excluir'); await esperar(() => Estado.id === null);
  ok(await p.evaluate(() => Object.keys(window.__bol).length) === qtd - 1 && (await aviso()).includes('excluído') && await p.$eval('#bt-excluir', e => e.disabled), 'excluir remove do índice, abre boletim novo e desabilita Excluir');
  // Salvar como
  await p.fill('#nome-boletim', 'Original'); await p.click('#bt-salvar'); await esperar(() => !Estado.sujo && Estado.id);
  const idOrig = await p.evaluate(() => Estado.id);
  await p.evaluate(() => { window.__liberados.length = 0; });
  await p.click('#bt-salvar-como'); ok(await p.inputValue('#sc-nome') === 'Original (cópia)', 'Salvar como sugere "nome (cópia)"');
  await p.fill('#sc-nome', 'Edição 50'); await p.keyboard.press('Enter'); await esperar(() => Estado.id && Estado.boletim.nome === 'Edição 50');
  const idNovo = await p.evaluate(() => Estado.id);
  ok(idNovo !== idOrig && await p.inputValue('#nome-boletim') === 'Edição 50' && await p.evaluate((i) => window.__bol[i].json.nome, idNovo) === 'Edição 50', 'Enter confirma; a cópia nasce com outro id e o nome novo');
  ok(await p.evaluate((i) => window.__bol[i].json.nome, idOrig) === 'Original' && await p.evaluate((i) => window.__liberados.includes(i), idOrig), 'o original fica intacto e tem o bloqueio liberado');
  await p.click('#bt-salvar-como'); await p.click('#modal-raiz button >> text=Cancelar'); ok(await p.evaluate(() => Estado.id) === idNovo, 'Cancelar não cria cópia');

  // ===== Fase 3: mídia, gráficos e listas =====
  await p.evaluate(() => { Estado.novo(); Nuvem.mostrar(); });
  ok(await p.locator('#paleta .pal-grupo').count() === 4 && await p.locator('#paleta .pal-bt').count() === 14, 'paleta com 4 grupos e 14 blocos');
  for (const t of ['imagem', 'mockup', 'grafico', 'gantt', 'entregas', 'erros', 'destaque', 'botao']) {
    await novo();
    await p.click('[data-add="' + t + '"]');
    ok(await p.evaluate((tt) => Estado.boletim.blocos.some(b => b.type === tt) && !!document.querySelector('#folha .bloco.sel'), t) && await p.locator('#painel .rot-sel').count() === 1, 'bloco ' + t + ' entra no canvas e no painel');
  }
  // gráfico de barras: proporção e lista no painel
  await novo();
  await p.click('[data-add="grafico"]');
  let w = await p.$$eval('.gb-barra', e => e.map(x => Math.round(parseFloat(x.style.width))));
  ok(w[0] === 100 && w[1] === 83 && w[3] === 36, 'barras proporcionais ao maior valor: ' + w.join(','));
  await p.fill('#painel input[data-l="itens"][data-i="1"][data-k="valor"]', '1.234,5'); await p.fill('#painel input[data-l="itens"][data-i="0"][data-k="valor"]', '617,25');
  w = await p.$$eval('.gb-barra', e => e.map(x => Math.round(parseFloat(x.style.width))));
  ok(w[1] === 100 && w[0] === 50, 'valores em pt-BR (1.234,5 e 617,25) são lidos certo: ' + w.join(','));
  await p.fill('#painel input[data-k="unidade"]', '%'); ok((await p.$eval('.gb-val', e => e.textContent)).endsWith('%'), 'unidade aparece nos valores');
  await p.selectOption('#painel select[data-k="cor"]', 'porto'); ok(await p.$eval('.gb-barra', e => e.style.background.includes('--chart-3')), 'cor da barra vem do token de gráfico');
  await p.click('#painel [data-acao="add-item"]'); ok(await p.locator('.gb-linha').count() === 5, 'adicionar barra');
  for (let i = 0; i < 3; i++) await p.click('#painel [data-acao="rem-item"] >> nth=0'); ok(await p.locator('.gb-linha').count() === 2 && await p.$eval('#painel [data-acao="rem-item"]', e => e.disabled), 'remover até o mínimo de 2 barras');
  // linha
  await novo();
  await p.click('[data-add="grafico"]'); await p.selectOption('#painel select[data-k="tipo"]', 'linha');
  ok(await p.locator('svg.gl circle').count() === 4 && await p.locator('svg.gl polyline').count() === 1, 'gráfico de linha: 4 pontos e uma linha');
  // entregas / erros / destaque / botão
  await novo();
  await p.click('[data-add="entregas"]'); await p.selectOption('#painel select[data-i="0"][data-k="status"]', 'andamento');
  ok((await p.$eval('.badge', e => e.value)) === 'Em andamento', 'status da entrega vira selo com texto');
  await p.click('[data-add="erros"]'); await p.selectOption('#painel select[data-i="0"][data-k="severidade"]', 'critico');
  ok(await p.$eval('.bd-critico', e => e.value) === 'Crítico', 'severidade do erro vira selo com texto');
  await p.click('[data-add="destaque"]'); await p.selectOption('#painel select[data-k="tipo"]', 'critico');
  ok(await p.$eval('.dest', e => e.classList.contains('dest-critico')) && (await p.$eval('.dest-rot', e => e.value)) === 'Crítico', 'destaque crítico (cor + texto)');
  await p.click('[data-add="botao"]'); await p.selectOption('#painel select[data-k="alinhar"]', 'centro');
  ok(await p.$eval('.btn-linha', e => e.classList.contains('al-cen')), 'botão centralizado');
  // imagem livre: reduz para 1280 mantendo proporção; GIF passa direto; mockup mobile
  const pngB64 = (w, h) => p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#0046c0'; x.fillRect(0, 0, w, h); return c.toDataURL('image/png').split(',')[1]; }, [w, h]);
  await novo();
  await p.click('[data-add="imagem"]');
  const fcA = p.waitForEvent('filechooser'); await p.click('#folha .zona-vazia'); const f1 = await fcA;
  await f1.setFiles({ name: 'larga.png', mimeType: 'image/png', buffer: Buffer.from(await pngB64(2000, 500), 'base64') });
  await p.waitForSelector('#folha .zona-livre img');
  const dimL = await p.$eval('#folha .zona-livre img', e => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = e.src; }));
  ok(dimL[0] === 1280 && dimL[1] === 320, 'imagem 2000x500 vira 1280x320 (sem recortar): ' + dimL.join('x'));
  await p.selectOption('#painel select[data-k="largura"]', '50'); ok(Math.round(await p.$eval('#folha .zona-livre', e => e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width * 100)) === 50, 'largura 50%');
  ok(await p.evaluate(() => Object.values(window.__midias).some(m => m.startsWith('data:image/png'))), 'PNG segue como PNG no servidor');
  await p.fill('#painel input[data-k="imagemAlt"]', 'Painel'); ok(await p.$eval('#folha .zona-livre img', e => e.alt) === 'Painel', 'texto alternativo ao vivo');
  // GIF
  await novo();
  await p.click('[data-add="imagem"]');
  const fcB = p.waitForEvent('filechooser'); await p.click('#folha .zona-vazia'); const f2 = await fcB;
  await f2.setFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') });
  await p.waitForSelector('#folha .zona-livre img');
  ok(await p.evaluate(() => Object.values(window.__midias).some(m => m.startsWith('data:image/gif;base64,R0lGOD'))), 'GIF é enviado intacto (mantém animação)');
  const fcC = p.waitForEvent('filechooser'); await p.click('#painel [data-acao="img-escolher"]'); const f3 = await fcC;
  await f3.setFiles({ name: 'grande.gif', mimeType: 'image/gif', buffer: Buffer.alloc(4 * 1024 * 1024 + 10) });
  await p.waitForFunction(() => document.querySelector('#aviso').textContent.includes('GIF grande demais'));
  ok(true, 'GIF acima de 4 MB é recusado com aviso');
  // mockup
  await novo();
  await p.click('[data-add="mockup"]'); ok(await p.locator('.mk-desktop .mk-barra').count() === 1, 'mockup desktop tem barra de navegador');
  await p.selectOption('#painel select[data-k="dispositivo"]', 'mobile'); ok(await p.locator('.mk-mobile').count() === 1 && await p.locator('.mk-barra').count() === 0, 'mockup mobile');
  // salvar e reabrir mantém os blocos novos
  await p.click('[data-add="grafico"]'); await p.click('#bt-salvar'); await esperar(() => Estado.id && !Estado.sujo);
  const tipos0 = await p.evaluate(() => Estado.boletim.blocos.map(b => b.type).join());
  await p.evaluate(() => { const id = Estado.id; Estado.id = null; Nuvem.carregar(id); }); await esperar(() => Estado.id && Estado.boletim.blocos.length > 0);
  ok(await p.evaluate(() => Estado.boletim.blocos.map(b => b.type).join()) === tipos0, 'salvar e reabrir preserva os blocos novos');

  // ===== Rodada 2: gráfico único, edição por duplo clique, rich nos blocos, Gantt =====
  const novoBol = async () => { await p.evaluate(() => { Estado.novo(); Estado.boletim.blocos = []; Nuvem.mostrar(); }); };
  await novoBol(); await p.click('[data-add="grafico"]');
  ok(await p.locator('#paleta [data-add="grafico_barras"]').count() === 0 && await p.locator('#paleta [data-add="gantt"]').count() === 1, 'paleta: um só bloco Gráfico, mais o Gantt');
  ok(await p.$$eval('#painel select[data-k="tipo"] option', o => o.map(x => x.textContent).join('|')) === 'Barras horizontais|Barras verticais|Linha', 'painel oferece barras horizontais, verticais ou linha');
  await p.selectOption('#painel select[data-k="tipo"]', 'barras-v');
  ok(await p.locator('svg.gl rect').count() === 4 && await p.locator('.gb').count() === 0, 'barras verticais: 4 colunas em SVG');
  await p.selectOption('#painel select[data-k="tipo"]', 'linha'); ok(await p.locator('svg.gl polyline').count() === 1 && await p.locator('svg.gl rect').count() === 0, 'linha: polilinha');
  // duplo clique no rótulo e no valor (linha)
  await p.dblclick('svg.gl text[data-edit="rotulo"][data-i="1"]'); await p.waitForSelector('.edit-flut');
  await p.fill('.edit-flut', 'Fev'); await p.keyboard.press('Enter');
  ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[1].rotulo) === 'Fev' && await p.inputValue('#painel input[data-l="itens"][data-i="1"][data-k="rotulo"]') === 'Fev' && await p.locator('.edit-flut').count() === 0, 'duplo clique no rótulo: edita, grava e atualiza o painel');
  await p.dblclick('svg.gl text[data-edit="valor"][data-i="2"]'); await p.fill('.edit-flut', '99'); await p.keyboard.press('Enter');
  ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[2].valor) === '99', 'duplo clique no valor (linha)');
  await p.selectOption('#painel select[data-k="tipo"]', 'barras-v'); await p.dblclick('svg.gl text[data-edit="valor"][data-i="0"]'); await p.fill('.edit-flut', '7'); await p.keyboard.press('Escape');
  ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[0].valor) === '42' && await p.locator('.edit-flut').count() === 0, 'Esc cancela a edição');
  await p.selectOption('#painel select[data-k="tipo"]', 'barras-h'); await p.dblclick('.gb-val >> nth=3'); await p.fill('.edit-flut', '50'); await p.click('#painel h2');
  ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[3].valor) === '50' && await p.$$eval('.gb-barra', e => e.map(x => Math.round(parseFloat(x.style.width)))).then(w => w[3] === 51), 'barras horizontais: duplo clique no valor (confirma ao sair) e a barra acompanha');
  await p.click('#bt-desfazer'); ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[3].valor) === '15', 'desfazer volta a edição do gráfico');
  // blocos antigos viram "grafico" ao abrir
  await p.evaluate(() => { Estado.carregar({ versao: 1, nome: 'Antigo', blocos: [{ id: 'g1', type: 'grafico_linha', props: { titulo: 'X', cor: 'porto', unidade: '', itens: [{ rotulo: 'a', valor: '1' }, { rotulo: 'b', valor: '2' }] } }, { id: 'd1', type: 'destaque', props: { tipo: 'atencao', texto: 'Texto <simples>' } }] }, null); Nuvem.mostrar(); });
  ok(await p.evaluate(() => Estado.boletim.blocos[0].type === 'grafico' && Estado.boletim.blocos[0].props.tipo === 'linha') && await p.locator('svg.gl polyline').count() === 1, 'boletim antigo (gráfico de linha) abre como Gráfico do tipo linha');
  ok(await p.$eval('.dest-rot', e => e.value) === 'Atenção' && (await p.$eval('.dest .rich', e => e.textContent)).includes('Texto <simples>'), 'destaque antigo (texto simples): selo completado e texto preservado');
  // rich no destaque
  await novoBol(); await p.click('[data-add="destaque"]');
  await p.click('.dest .rich'); await p.keyboard.press('Control+a'); await p.keyboard.type('Aviso'); await p.keyboard.press('Control+a'); await p.click('.bloco.sel .rich-bar [data-rich="negrito"]');
  ok(await p.locator('.rich-bar').count() === 1 && (await p.evaluate(() => Estado.boletim.blocos[0].props.texto)).includes('<b>'), 'destaque: barra de formatação e negrito gravado como HTML limpo');
  // selo: lista no painel troca cor e texto; edição no canvas troca só o texto
  await p.selectOption('#painel select[data-k="tipo"]', 'critico');
  ok(await p.$eval('.dest-rot', e => e.value) === 'Crítico' && await p.$eval('.dest', e => e.classList.contains('dest-critico')), 'tipo da lista define cor e texto do selo');
  await p.fill('.dest-rot', 'Urgente'); ok(await p.$eval('.dest', e => e.classList.contains('dest-critico')) && await p.evaluate(() => Estado.boletim.blocos[0].props.rotulo) === 'Urgente', 'editar o selo no canvas troca o texto e mantém a cor');
  await p.selectOption('#painel select[data-k="tipo"]', 'info'); ok(await p.$eval('.dest-rot', e => e.value) === 'Informação', 'escolher outro tipo na lista refaz o texto do selo');
  // entregas e erros: rich em vários itens, cada um com o seu texto
  await novoBol(); await p.click('[data-add="entregas"]');
  await p.click('.li >> nth=1 >> .rich'); await p.keyboard.press('Control+a'); await p.keyboard.type('Segundo'); await p.keyboard.press('Control+a'); await p.click('.bloco.sel .rich-bar [data-rich="italico"]');
  const ent = await p.evaluate(() => Estado.boletim.blocos[0].props.itens.map(i => i.descricao));
  ok(ent[0] === '<p>Descrição curta do que mudou.</p>' && ent[1].includes('<i>') && ent[1].includes('Segundo'), 'entregas: o rich vale para o item editado e não mexe nos outros');
  await p.selectOption('#painel select[data-i="1"][data-k="status"]', 'planejado'); ok(await p.$eval('.li >> nth=1 >> .badge', e => e.value) === 'Planejado', 'status do item 2 define o selo do item 2');
  await p.fill('.li >> nth=0 >> .badge', 'Publicado'); ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[0].statusRot) === 'Publicado' && await p.$eval('.li >> nth=0 >> .badge', e => e.classList.contains('bd-entregue')), 'selo da entrega editável no canvas');
  ok(await p.locator('#painel textarea').count() === 0, 'painel de entregas não mostra HTML cru');
  await p.click('[data-add="erros"]'); await p.click('.li-grade .rich'); await p.keyboard.press('Control+a'); await p.keyboard.type('Impacto'); await p.click('.bloco.sel .rich-bar [data-rich="lista"]');
  ok((await p.evaluate(() => Estado.boletim.blocos[1].props.itens[0].impacto)).includes('<ul><li>'), 'erros: lista com marcadores no impacto');
  await p.selectOption('#painel select[data-k="severidade"]', 'critico'); ok(await p.$eval('.bloco.sel .badge', e => e.value) === 'Crítico', 'severidade define o selo');
  // Gantt
  await novoBol(); await p.click('[data-add="gantt"]');
  ok(await p.locator('.gt-cab .gt-col').count() === 6 && await p.locator('.gt-barra').count() === 4, 'Gantt: 6 meses e 4 barras');
  const col = (i) => p.$eval('.gt-linha:not(.gt-cab) >> nth=' + i + ' >> .gt-barra', e => e.style.gridColumn);
  ok(await col(0) === '2 / 3' && await col(1) === '3 / 6' && await col(3) === '7 / 8', 'barras ocupam as colunas dos meses certos: ' + await col(0) + ' | ' + await col(1) + ' | ' + await col(3));
  await p.fill('#painel input[data-l="itens"][data-i="0"][data-k="fim"]', await p.evaluate(() => { const o = Blocos.data(Estado.boletim.blocos[0].props.inicio); return Blocos.iso(new Date(o.getFullYear(), o.getMonth() + 2, 15)); }));
  ok(await col(0) === '2 / 5', 'mudar a data no painel estica a barra');
  await p.selectOption('#painel select[data-k="escala"]', 'semanas'); await p.selectOption('#painel select[data-k="periodos"]', '12');
  ok(await p.locator('.gt-cab .gt-col').count() === 12 && /^\d\d\/\d\d$/.test(await p.$eval('.gt-col', e => e.textContent)), 'escala em semanas: 12 colunas com data');
  await p.selectOption('#painel select[data-k="escala"]', 'meses');
  await p.fill('.gt-nome .ed >> nth=0', 'Pesquisa de campo'); ok(await p.inputValue('#painel input[data-l="itens"][data-i="0"][data-k="nome"]') === 'Pesquisa de campo', 'nome do item editável no canvas (espelha no painel)');
  await p.fill('.gt-barra .ed >> nth=0', 'Q1'); ok(await p.evaluate(() => Estado.boletim.blocos[0].props.itens[0].rotulo) === 'Q1', 'texto da barra editável no canvas');
  await p.selectOption('#painel select[data-l="itens"][data-i="0"][data-k="status"]', 'atrasado'); ok(await p.$eval('.gt-barra', e => e.classList.contains('gt-atrasado')) && (await p.$eval('.gt-leg', e => e.textContent)).includes('Atrasado'), 'status colore a barra e a legenda traz o texto');
  await p.fill('#painel input[data-l="itens"][data-i="1"][data-k="inicio"]', '2020-01-01'); await p.fill('#painel input[data-l="itens"][data-i="1"][data-k="fim"]', '2020-02-01');
  ok((await p.$$eval('.gt-nome .tx-label', e => e[1].textContent)).includes('Fora do período') === false && await p.locator('.gt-barra').count() === 3, 'item fora do período não desenha barra');
  await p.click('#painel [data-acao="add-item"]'); ok(await p.locator('.gt-nome').count() === 5, 'adicionar item ao roadmap');
  await p.click('#bt-salvar'); await esperar(() => Estado.id && !Estado.sujo);
  await p.evaluate(() => { const id = Estado.id; Estado.id = null; Nuvem.carregar(id); }); await esperar(() => Estado.id && Estado.boletim.blocos.length === 1);
  ok(await p.locator('.gt-barra').count() === 4 && await p.evaluate(() => Estado.boletim.blocos[0].props.itens[0].nome) === 'Pesquisa de campo', 'Gantt salva e reabre igual');

  // ===== Rodada 3: imagem/GIF por link e blocos vazios na prévia =====
  const GIF1 = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  const URL_GIF = 'https://help.sistemaquality.com.br/wp-content/uploads/2023/03/2023-03-28-estoque-01.gif';
  await p.route('https://help.sistemaquality.com.br/**', r => r.fulfill({ contentType: 'image/gif', body: GIF1 }));
  await p.route('https://quebrado.exemplo.com/**', r => r.abort());
  const nUp = await p.evaluate(() => window.__n);
  await novoBol(); await p.click('[data-add="imagem"]');
  await p.fill('#painel input[data-k="imagemUrl"]', URL_GIF); await p.keyboard.press('Tab');
  await p.waitForSelector('#folha img[data-ext]');
  ok(await p.$eval('#folha img[data-ext]', e => e.getAttribute('src')) === URL_GIF && await p.evaluate(() => Estado.boletim.blocos[0].props.imagemUrl) === URL_GIF && await p.evaluate(() => window.__n) === nUp, 'GIF por link: mostra a imagem do endereço, sem enviar nada ao Drive');
  ok(!(await p.$eval('#painel [data-acao="img-remover"]', e => e.disabled)) && (await p.inputValue('#painel input[data-k="imagemUrl"]')) === URL_GIF, 'painel mantém o link e habilita Remover');
  await p.fill('#painel input[data-k="imagemUrl"]', 'http://exemplo.com/a.gif'); await p.keyboard.press('Tab');
  ok((await p.$eval('#aviso', e => e.textContent)).includes('Link inválido') && await p.evaluate(() => Estado.boletim.blocos[0].props.imagemUrl) === URL_GIF && await p.inputValue('#painel input[data-k="imagemUrl"]') === URL_GIF, 'link http:// é recusado com aviso e o anterior continua');
  await p.fill('#painel input[data-k="imagemUrl"]', 'javascript:alert(1)'); await p.keyboard.press('Tab'); ok(await p.evaluate(() => Estado.boletim.blocos[0].props.imagemUrl) === URL_GIF, 'javascript: é recusado');
  await p.click('#bt-desfazer'); ok(await p.evaluate(() => Estado.boletim.blocos[0].props.imagemUrl) === '' , 'desfazer volta ao estado sem link');
  await p.click('#painel [data-acao="img-remover"]', { force: true, timeout: 1000 }).catch(() => {});
  // imagem por link + remover
  await novoBol(); await p.click('[data-add="imagem"]');
  await p.fill('#painel input[data-k="imagemUrl"]', URL_GIF); await p.keyboard.press('Tab'); await p.waitForSelector('#folha .zona-livre img');
  await p.click('#painel [data-acao="img-remover"]'); ok(await p.evaluate(() => Estado.boletim.blocos[0].props.imagemUrl) === '' && await p.locator('#folha .zona-vazia').count() === 1, 'Remover limpa o link');
  // link que não carrega
  await p.fill('#painel input[data-k="imagemUrl"]', 'https://quebrado.exemplo.com/x.png'); await p.keyboard.press('Tab');
  await p.waitForSelector('#folha [role="alert"]'); ok((await p.$eval('#folha [role="alert"]', e => e.textContent)).includes('Não foi possível carregar'), 'link que não carrega mostra aviso no bloco');
  // link + upload: o arquivo enviado substitui o link
  await p.fill('#painel input[data-k="imagemUrl"]', URL_GIF); await p.keyboard.press('Tab'); await p.waitForSelector('#folha img[data-ext]');
  const fcL = p.waitForEvent('filechooser'); await p.click('#painel [data-acao="img-escolher"]'); const fL = await fcL;
  await fL.setFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: GIF1 }); await esperar(() => Estado.boletim.blocos[0].props.imagem);
  ok(await p.evaluate(() => Estado.boletim.blocos[0].props.imagemUrl) === '' && await p.locator('#folha img[data-ext]').count() === 0, 'enviar arquivo troca o link pelo arquivo');
  // mockup também aceita link
  await novoBol(); await p.click('[data-add="mockup"]'); ok(await p.locator('#painel input[data-k="imagemUrl"]').count() === 1, 'mockup também tem campo de link');
  await novoBol(); await p.click('[data-add="cabecalho"]'); await p.selectOption('#painel select[data-k="imagemLado"]', 'direita'); ok(await p.locator('#painel input[data-k="imagemUrl"]').count() === 0, 'cabeçalho (quadrado recortado) segue só com arquivo');

  await p.evaluate(() => { Estado.carregar({ versao: 1, nome: 'Antigo', blocos: [{ id: 'g9', type: 'gif', props: { imagem: '', legenda: 'Demo', imagemAlt: '', link: '' } }] }, null); Nuvem.mostrar(); });
  ok(await p.evaluate(() => Estado.boletim.blocos[0].type === 'imagem' && Estado.boletim.blocos[0].props.legenda === 'Demo' && Estado.boletim.blocos[0].props.largura === '100'), 'bloco GIF de boletim antigo abre como Imagem / GIF');
  // blocos vazios não aparecem na prévia
  await p.evaluate(() => {
    const mk = (t, f) => { const b = Blocos.criar(t); if (f) f(b.props); return b; };
    Estado.boletim.blocos = [
      mk('titulo', q => { q.texto = '  '; }), mk('texto', q => { q.texto = '<p><br></p>'; }), mk('destaque', q => { q.texto = ''; }), mk('botao'),
      mk('imagem'), mk('mockup'), mk('kpis', q => { q.itens.forEach(i => { i.valor = ''; i.rotulo = ''; i.variacao = ''; i.comparativo = ''; }); }),
      mk('grafico', q => { q.itens.forEach(i => { i.rotulo = ''; i.valor = ''; }); }), mk('gantt', q => { q.itens.forEach(i => { i.nome = ''; }); }),
      mk('entregas', q => { q.itens.forEach(i => { i.titulo = ''; i.descricao = '<p></p>'; }); }), mk('erros', q => { q.itens.forEach(i => { i.titulo = ''; i.impacto = ''; }); }),
      mk('rodape', q => { q.contato = ''; q.texto = ''; q.descadastro = ''; }),
      mk('titulo', q => { q.texto = 'Visível'; }), mk('divisoria'), mk('cabecalho')];
    Estado.selId = null; Canvas.render(); Painel.render();
  });
  ok(await p.locator('#folha .bloco').count() === 15, 'no editor todos os 15 blocos aparecem (mesmo vazios)');
  await p.click('#bt-previa');
  ok((await p.$eval('#folha', e => e.innerText)).includes('Visível') && (await p.$eval('#previa-vazios', e => e.textContent)).includes('12 blocos vazios'), 'prévia mostra só o que tem conteúdo e informa os vazios: ' + await p.$eval('#previa-vazios', e => e.textContent));
  await p.click('#bt-previa'); ok(await p.locator('#folha .bloco').count() === 15, 'voltar a editar traz os blocos vazios de volta');
  await p.evaluate(() => { Estado.boletim.blocos = [Blocos.criar('texto')]; Estado.boletim.blocos[0].props.texto = ''; Canvas.render(); });
  await p.click('#bt-previa'); ok((await p.$eval('#folha', e => e.innerText)).includes('todos os blocos estão vazios'), 'prévia com tudo vazio mostra aviso');
  await p.click('#bt-previa');

  // ===== Fase 5: modelo, ajuda, último boletim, imagens do Drive =====
  await novo('Modelo semanal');
  ok(await p.evaluate(() => Estado.boletim.blocos.map(b => b.type).join(',')) === 'cabecalho,titulo,texto,kpis,entregas,erros,gantt,divisoria,rodape', 'Novo > Modelo semanal traz a estrutura do boletim semanal');
  await p.click('#bt-ajuda'); ok((await p.$eval('#modal-raiz', e => e.innerText)).includes('Como usar') && await p.$$eval('#modal-raiz dt', e => e.length) >= 6, 'Ajuda curta abre em modal');
  await p.keyboard.press('Escape');
  // imagens ja enviadas
  await novo();
  await p.evaluate(() => { window.__midias = {}; });
  const px = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  await p.evaluate(px => { ['a1', 'a2', 'a3'].forEach(id => { window.__midias[id] = 'data:image/png;base64,' + px; }); const b = Blocos.criar('imagem'); Estado.boletim.blocos.push(b); Estado.selId = b.id; Canvas.render(); Painel.render(); }, px);
  await p.click('#painel [data-acao="img-drive"]'); await p.waitForSelector('.md-item');
  ok(await p.$$eval('.md-item', e => e.length) === 2 && await p.$$eval('[data-md-mais]', e => e.length) === 1, 'Já enviadas: grade com miniaturas e "Carregar mais"');
  await p.click('[data-md-mais]'); await p.waitForFunction(() => document.querySelectorAll('.md-item').length === 3);
  await p.click('.md-item >> nth=0');
  ok(await p.evaluate(() => Estado.boletim.blocos.find(b => b.type === 'imagem').props.imagem) !== '' && await p.evaluate(() => Estado.sujo), 'Já enviadas: escolher aplica a imagem ao bloco');
  await p.waitForSelector('#folha .bloco.sel img'); ok(true, 'Já enviadas: imagem aparece no canvas');
  // excluir imagem ja enviada
  await p.evaluate(() => { window.__usoMidia = ['Boletim antigo']; });
  await p.click('#painel [data-acao="img-drive"]'); await p.waitForSelector('.md-item');
  const nAntes = await p.$$eval('.md-item', e => e.length);
  await p.click('.md-del >> nth=0'); await p.waitForSelector('.md-prev, #modal-raiz .bt-perigo');
  ok((await p.$eval('#modal-raiz', e => e.innerText)).includes('Boletim antigo'), 'Excluir imagem: avisa em quais boletins ela é usada');
  await p.click('#modal-raiz button >> text=Cancelar'); await p.waitForSelector('.md-item');
  ok(await p.evaluate(() => window.__excluidas.length) === 0 && await p.$$eval('.md-item', e => e.length) === nAntes, 'Excluir imagem: cancelar não apaga nada');
  await p.click('.md-del >> nth=0'); await p.waitForSelector('#modal-raiz .bt-perigo'); await p.click('#modal-raiz .bt-perigo');
  await p.waitForFunction(() => window.__excluidas.length === 1);
  await p.waitForSelector('.md-item');
  ok(await p.evaluate(() => Object.keys(window.__midias).length) === 2 && await p.$$eval('[data-md-mais]', e => e.length) === 0, 'Excluir imagem: some da lista e é excluída no Drive');
  await p.keyboard.press('Escape');
  // reabrir ultimo boletim ao recarregar
  await novo(); await p.fill('#nome-boletim', 'Boletim do reload'); await p.click('#bt-salvar'); await esperar(() => !Estado.sujo && Estado.id);
  const idR = await p.evaluate(() => Estado.id);
  await p.evaluate(() => { iniciarApp(); }); await esperar(() => Estado.id !== null && !document.querySelector('#app').hidden);
  ok(await p.evaluate(() => Estado.id) === idR && await p.inputValue('#nome-boletim') === 'Boletim do reload', 'Ao recarregar abre o último boletim');
  await p.evaluate(() => { Estado.novo(); Nuvem.mostrar(); });
  await p.evaluate(id => { window.__ultimo = id; window.__outro[id] = 'colega@x.com'; }, idR);
  await p.evaluate(() => { iniciarApp(); }); await p.waitForTimeout(200);
  ok(await p.evaluate(() => Estado.id) === null, 'Último boletim em edição por outra pessoa: começa um novo');
  await p.evaluate(id => { delete window.__outro[id]; }, idR);

  // ===== Fase 4: renderEmail =====
  await p.evaluate(() => { Estado.novo(); const B = Estado.boletim; B.blocos = [];
    ['cabecalho','titulo','texto','destaque','botao','divisoria','kpis','grafico','gantt','entregas','erros','rodape'].forEach(t => B.blocos.push(Blocos.criar(t)));
    const g2 = Blocos.criar('grafico'); g2.props.tipo = 'linha'; B.blocos.push(g2);
    const g3 = Blocos.criar('grafico'); g3.props.tipo = 'barras-v'; B.blocos.push(g3);
    const im = Blocos.criar('imagem'); im.props.imagemUrl = 'https://exemplo.com/a.gif'; im.props.imagemAlt = 'Exemplo'; B.blocos.push(im);
    const bt = Blocos.criar('botao'); bt.props.texto = 'Abrir'; bt.props.url = 'javascript:alert(1)'; B.blocos.push(bt);
    Canvas.render(); });
  const html4 = await p.evaluate(() => RenderEmail.email(Estado.boletim, { modo: 'copiar', tema: Estado.tema, documento: true, nome: 'X', assunto: 'A', logo: 'https://l/x.png', imgSrc: i => 'https://t/' + i, grafSrc: b => 'https://t/g.png' }));
  ok(/<table/.test(html4) && !/display:\s*(flex|grid)|var\(|<script|<svg|position:\s*(absolute|fixed)/i.test(html4), 'renderEmail: só tabelas, sem flex/grid/var()/script/svg');
  ok(/width="640"/.test(html4), 'renderEmail: largura 640');
  ok(await p.evaluate(h => { const d = new DOMParser().parseFromString(h, 'text/html'); const im = [...d.images]; return im.length > 0 && im.every(i => i.hasAttribute('alt') && i.getAttribute('width')); }, html4), 'renderEmail: toda imagem tem alt e largura');
  ok(!/javascript:/i.test(html4), 'renderEmail: botão com URL inválida fica de fora');
  ok(/exemplo\.com\/a\.gif/.test(html4), 'renderEmail: imagem por link usa a URL direto');
  ok(!/Poppins|fonts\.googleapis|<link/.test(html4) && /Arial/.test(html4), 'renderEmail: só Arial (sem web font)');
  ok(/width:640px;max-width:100%/.test(html4), 'renderEmail: cartão com largura fixa de 640 px');
  ok(/<img[^>]+https:\/\/t\/g\.png/.test(html4), 'renderEmail: gráfico de linha vira imagem PNG');
  ok(await p.evaluate(() => RenderEmail.texto(Estado.boletim).length > 20), 'versão em texto puro gerada');
  const pngOk = await p.evaluate(() => { const b = Estado.boletim.blocos.find(x => x.type === 'grafico' && x.props.tipo === 'linha'); return RenderEmail.pngLinha(b.props, Estado.tema).startsWith('data:image/png;base64,'); });
  ok(pngOk, 'pngLinha gera PNG');
  await p.click('#bt-previa'); ok(await p.$eval('#folha', e => e.classList.contains('folha-email')), 'prévia usa o e-mail'); await p.click('#bt-previa');
  ok(await p.$eval('#folha', e => !e.classList.contains('folha-email')), 'ao voltar a editar a folha deixa de ser e-mail');

  // ===== Copiar HTML =====
  await p.click('#bt-copiar'); await p.waitForSelector('#env-corpo');
  ok(await p.$$eval('#env-corpo table', e => e.length) > 0 && !(await p.$eval('#env-corpo', e => e.innerText)).includes('<table'), 'Copiar boletim: mostra o boletim formatado, não código');
  ok((await p.$eval('#bt-copiar', e => e.getAttribute('aria-label'))) === 'Copiar boletim', 'botão se chama Copiar boletim');
  await p.click('#env-copiar'); ok((await p.$eval('#env-copiado', e => e.textContent)).length > 0, 'Copiar boletim: retorno ao copiar');
  ok((await p.evaluate(() => window.getSelection().toString().length)) > 20, 'Copiar boletim: conteúdo selecionado para copiar');
  ok(await p.$eval('#env-corpo > table', e => Math.round(e.getBoundingClientRect().width)) === 640, 'Copiar boletim: tabela com 640 px, sem esticar');
  await p.keyboard.press('Escape');
  // ===== Exportar imagem =====
  await p.click('#bt-imagem'); await p.waitForSelector('#env-img');
  await p.waitForFunction(() => document.querySelector('#env-img').complete);
  const dimI = await p.$eval('#env-img', e => [e.naturalWidth, e.naturalHeight]);
  ok(dimI[0] === 1280 && dimI[1] > 800, 'Exportar imagem: PNG 1280 px de largura (2x de 640), altura ' + dimI[1]);
  ok((await p.$eval('#env-baixar', e => e.getAttribute('href').startsWith('data:image/png') && e.download === 'boletim.png')), 'Exportar imagem: link de download do PNG');
  await p.click('#env-copiar-img'); ok((await p.$eval('#env-copiado', e => e.textContent)).length > 0, 'Exportar imagem: retorno ao copiar');
  await p.screenshot({ path: dir + '/export-modal.png' });
  await p.evaluate(() => { const a = document.createElement('a'); a.id = 'tmp-png'; a.href = document.querySelector('#env-img').src; document.body.appendChild(a); });
  require('fs').writeFileSync(dir + '/exportado.png', Buffer.from((await p.$eval('#env-img', e => e.src)).split(',')[1], 'base64'));
  await p.keyboard.press('Escape');

  // ===== Listas =====
  await p.click('#bt-listas'); await p.waitForSelector('#ls-corpo #ls-nome');
  ok(await p.$eval('#tela-listas', e => !e.hidden) && await p.$eval('.area', e => getComputedStyle(e).display === 'none'), 'Listas: tela própria no lugar do editor');
  await p.fill('#ls-nome', 'Equipe A');
  await p.click('[data-acao="add"]');
  await p.fill('#ls-linhas tr:last-child [data-k="nome"]', 'Ana'); await p.fill('#ls-linhas tr:last-child [data-k="email"]', 'ana@x.com');
  await p.click('[data-acao="add"]');
  await p.fill('#ls-linhas tr:last-child [data-k="email"]', 'invalido');
  ok(await p.$eval('#ls-linhas tr:last-child .ls-erro', e => !e.hidden && /inválido/.test(e.textContent)), 'Listas: aviso de e-mail inválido na linha');
  ok(/1 válido|1 de 2/.test(await p.$eval('#ls-contador', e => e.textContent)), 'Listas: contador: ' + await p.$eval('#ls-contador', e => e.textContent));
  await p.click('[data-acao="salvar"]'); await p.waitForFunction(() => window.__salvasListas === 1);
  ok(await p.evaluate(() => window.__listas['Equipe A'].length) === 2, 'Listas: lista gravada no servidor');
  await p.waitForSelector('.ls-aba[data-lista]');
  ok(await p.$$eval('.ls-aba[data-lista]', e => e.length) === 1, 'Listas: aba da lista aparece');
  await p.click('[data-acao="add"]'); await p.click('#ls-voltar');
  ok(await p.$eval('.modal h2', e => /alterações/i.test(e.textContent)), 'Listas: avisa de alterações não salvas ao sair');
  await p.click('.modal button:has-text("Cancelar")');
  await p.click('[data-acao="importar"]'); await p.fill('#ls-url', 'https://docs.google.com/spreadsheets/d/abc123456789012345678/edit');
  await p.click('.modal .bt-prim'); await p.waitForFunction(() => [...document.querySelectorAll('#ls-linhas [data-k="email"]')].some(i => i.value === 'bia@x.com'));
  ok(await p.$$eval('#ls-linhas [data-k="email"]', e => e.filter(i => i.value === 'ana@x.com').length) === 1, 'Listas: importação acrescenta Bia e ignora o e-mail repetido (Ana)');
  await p.click('[data-acao="salvar"]'); await p.waitForFunction(() => window.__salvasListas === 2);
  await p.evaluate(() => { window.__envios = [{ quando: '05/12/2026 10:00', boletim: 'Boletim X', usuario: 'a@x.com', lista: 'Equipe A', qtd: 2, tipo: 'rascunho', resultado: 'ok (lote 1 de 1)' }]; });
  await p.click('#ls-hist'); await p.waitForSelector('#env-hist');
  ok(await p.$$eval('#env-hist tbody tr', e => e.length) === 1 && (await p.$eval('#env-hist', e => e.innerText)).includes('Boletim X'), 'Envios realizados: histórico da aba Envios');
  await p.click('#ls-hist'); await p.waitForSelector('.ls-aba[data-lista]');
  ok((await p.$eval('#ls-titulo', e => e.textContent)) === 'Listas de e-mails', 'Envios realizados: voltar às listas');
  await p.click('#ls-voltar'); await p.waitForSelector('#tela-listas', { state: 'hidden' });
  ok(await p.$eval('.area', e => getComputedStyle(e).display !== 'none'), 'Listas: voltar ao editor');

  // ===== Rascunho no Gmail =====
  await p.evaluate(() => { window.__listas['Grande'] = Array.from({ length: 120 }, (_, i) => ({ nome: 'n' + i, email: 'u' + i + '@x.com', ativo: true })); });
  await p.click('#bt-rascunho'); await p.waitForSelector('#env-assunto');
  ok((await p.inputValue('#env-assunto')).length > 0, 'Rascunho: assunto vem preenchido');
  await p.selectOption('#env-lista', 'Grande');
  ok(/3 rascunhos/.test(await p.$eval('#env-resumo', e => e.textContent)) && /120/.test(await p.$eval('#env-resumo', e => e.textContent)), 'Rascunho: resumo mostra 3 lotes de 50 (120 endereços): ' + await p.$eval('#env-resumo', e => e.textContent));
  await p.fill('#env-assunto', 'Boletim da semana');
  await p.click('.modal .bt-prim'); await p.waitForSelector('.env-rasc');
  const rq = await p.evaluate(() => window.__rascunhos[window.__rascunhos.length - 1]);
  ok(rq.assunto === 'Boletim da semana' && rq.lista === 'Grande' && /cid:logo/.test(rq.html) && !/<script/i.test(rq.html), 'Rascunho: pedido ao servidor com assunto, lista e HTML com cid');
  ok(await p.$$eval('.env-rasc a', e => e.length) === 3 && await p.$eval('.env-rasc a', e => e.target === '_blank' && /rel/.test(e.outerHTML)), 'Rascunho: 3 links para os rascunhos');
  await p.keyboard.press('Escape');
  await p.evaluate(() => { const t = Blocos.criar('texto'); t.props.texto = ''; Estado.boletim.blocos = [t]; Canvas.render(); });
  await p.click('#bt-rascunho'); await p.waitForTimeout(100);
  ok(await p.$$eval('#env-assunto', e => e.length) === 0, 'Rascunho: boletim sem conteúdo não abre o modal');
  await p.screenshot({ path: dir + '/editor.png', fullPage: true });
  console.log(falhas ? 'FALHAS: ' + falhas : 'TUDO OK', '| erros de console:', JSON.stringify(erros));
  await b.close(); process.exit(falhas || erros.length ? 1 : 0);
})();
