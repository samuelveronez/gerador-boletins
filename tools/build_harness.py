"""Monta uma pagina de teste local: troca os include() do Index.html e simula google.script.run.
Uso: python3 build_harness.py <saida.html>"""
import re, base64, sys, os, json
raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(raiz, 'src') + '/'
t = open(src + 'Index.html').read()
t = re.sub(r"<\?!= include\('(\w+)'\) \?>", lambda m: open(src + m.group(1) + '.html').read(), t)
ts = open(os.path.join(raiz, 'src/TemaEmail.gs')).read()
m = re.search(r"var TEMA = (\{.*?\n\});", ts, re.S)
tema = m.group(1) if m else '{}'
logo = 'data:image/png;base64,' + base64.b64encode(open(os.path.join(raiz, 'ref/logo/Porto_2022.png'), 'rb').read()).decode()
stub = r"""<script>
window.__midias = {}; window.__n = 0; window.__falhar = false;
window.__backend = {
  statusInicial: function () { if (window.__falhar) { throw new Error('falha simulada'); }
    return { usuario: 'samuelvnz@gmail.com', config: { modelo_inicial: 'branco', assunto_padrao: 'Boletim semanal de produto digital', rodape_texto: 'Boletim interno, de uso exclusivo da equipe.' }, logo: '%s', tema: %s, ultimo: window.__ultimo || '', abas: [], quando: '' }; },
  uploadMidia: function (o) { var id = 'img' + (++window.__n); window.__midias[id] = 'data:' + o.mime + ';base64,' + o.base64; return { id: id }; },
  midiaDataUrl: function (id) { if (!window.__midias[id]) { throw new Error('nao encontrado'); } return window.__midias[id]; },
  listarMidia: function (pg) { var ids = Object.keys(window.__midias).reverse(), por = 2, f = ids.slice(pg * por, pg * por + por);
    return { itens: f.map(function (id) { return { id: id, nome: id, quando: '01/01/2027 10:00', tipo: 'image/png', miniatura: window.__midias[id] }; }), total: ids.length, pagina: pg, temMais: ids.length > (pg + 1) * por }; },
  usoMidia: function (id) { return { boletins: window.__usoMidia || [] }; },
  excluirMidia: function (id) { delete window.__midias[id]; window.__excluidas.push(id); return { ok: true }; },
  listarEnvios: function () { return window.__envios; },
  /* Fase 4: listas e rascunho simulados */
  dadosEnvio: function () { return { usuario: 'samuelvnz@gmail.com', listas: window.__resumoListas() }; },
  criarRascunhos: function (o) { window.__rascunhos.push(o); if (window.__falharRascunho) { throw new Error('Gmail indisponivel'); }
    var end = (window.__listas[o.lista] || []).filter(function (c) { return c.ativo && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c.email); });
    var n = Math.max(1, Math.ceil(end.length / 50)), r = [];
    for (var i = 0; i < n; i++) { r.push({ lote: i + 1, qtd: Math.min(50, end.length - i * 50), link: 'https://mail.google.com/mail/u/0/#drafts?compose=m' + (i + 1) }); }
    return { rascunhos: r, erros: [] }; },
  listarListas: function () { return window.__resumoListas(); },
  lerLista: function (n) { return { contatos: JSON.parse(JSON.stringify(window.__listas[n] || [])) }; },
  salvarLista: function (o) { if (!o.nome) { throw new Error('Dê um nome à lista.'); }
    if (o.nome !== o.nomeAntigo && window.__listas[o.nome]) { throw new Error('Já existe uma lista com o nome.'); }
    var v = {}, out = [], dup = 0; o.contatos.forEach(function (c) { var k = c.email.toLowerCase(); if (c.email && v[k]) { dup++; return; } v[k] = 1; out.push(c); });
    if (o.nomeAntigo) { delete window.__listas[o.nomeAntigo]; } window.__listas[o.nome] = out; window.__salvasListas++;
    return { ok: true, total: out.length, duplicados: dup }; },
  excluirLista: function (n) { delete window.__listas[n]; return { ok: true }; },
  importarPlanilha: function (ref) { if (!/spreadsheets\/d\//.test(ref)) { throw new Error('Não reconheci o link.'); }
    return { contatos: [{ nome: 'Ana', email: 'ana@x.com', ativo: true }, { nome: 'Bia', email: 'bia@x.com', ativo: true }], duplicados: 1, origem: 'Planilha de teste' }; },
  /* Nuvem simulada: banco em memoria; __outro marca ids bloqueados por outra pessoa. */
  listarBoletins: function () { if (window.__falharLista) { throw new Error('falha na lista'); }
    return Object.keys(window.__bol).map(function (id) { var b = window.__bol[id];
      return { id: id, nome: b.json.nome, autor: 'samuelvnz@gmail.com', atualizado: '01/01/2027 10:00', ms: b.ms, status: 'rascunho', bloqueadoPor: window.__outro[id] || '' }; }); },
  abrirBoletim: function (id) { if (window.__outro[id]) { return { bloqueadoPor: window.__outro[id] }; }
    window.__ultimo = id; return { id: id, boletim: JSON.parse(JSON.stringify(window.__bol[id].json)), status: 'rascunho' }; },
  salvarBoletim: function (o) { if (window.__falharSalvar) { throw new Error('Boletim em edição por outra@x.com.'); }
    var id = o.id || 'bol' + (++window.__n); window.__bol[id] = { json: JSON.parse(JSON.stringify(o.boletim)), ms: Date.now() }; window.__salvos++; window.__ultimo = id; return { id: id, hora: '10:00' }; },
  excluirBoletim: function (id) { delete window.__bol[id]; if (window.__ultimo === id) { window.__ultimo = ''; } return { ok: true }; },
  liberarBoletim: function (id) { window.__liberados.push(id); return { ok: true }; },
  renovarBloqueio: function (id) { window.__renovados++; return { ok: true }; }
};
window.__excluidas = []; window.__usoMidia = []; window.__envios = [];
window.__listas = {}; window.__rascunhos = []; window.__salvasListas = 0;
window.__resumoListas = function () { return Object.keys(window.__listas).sort().map(function (n) { var l = window.__listas[n];
  return { lista: n, total: l.length, validos: l.filter(function (c) { return c.ativo && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c.email); }).length }; }); };
window.__bol = {}; window.__outro = {}; window.__salvos = 0; window.__liberados = []; window.__renovados = 0;
(function () {
  function runner() {
    var ok, falha;
    return new Proxy({}, { get: function (_, nome) {
      if (nome === 'withSuccessHandler') { return function (f) { ok = f; return this; }; }
      if (nome === 'withFailureHandler') { return function (f) { falha = f; return this; }; }
      return function () { var a = arguments; setTimeout(function () {
        try { var r = window.__backend[nome].apply(null, a); if (ok) { ok(r); } } catch (e) { if (falha) { falha(e); } } }, 10); };
    } });
  }
  window.google = { script: {} };
  Object.defineProperty(window.google.script, 'run', { get: runner });
})();
</script>""" % (logo, tema)
t = t.replace('<base target="_blank">', '<base target="_blank">' + stub)
open(sys.argv[1], 'w').write(t)
