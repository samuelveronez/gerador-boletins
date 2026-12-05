/**
 * Gerador de Boletins - Fase 4: rascunhos no Gmail.
 * O HTML vem pronto do navegador (renderEmail); aqui so se montam os rascunhos, as imagens inline e o log.
 * Nada e enviado: so GmailApp.createDraft (escopo gmail.compose).
 */
var LOTE_BCC_ = 50;

/** Dados do modal de rascunho: listas com contagem de enderecos validos. */
function dadosEnvio() {
  return { usuario: emailAtual_(), listas: resumoListas_() };
}

function blobImagem_(id) {
  var arq = DriveApp.getFileById(String(id));
  var ok = false, pais = arq.getParents();
  while (pais.hasNext()) { if (pais.next().getId() === PASTA_MIDIA_ID) { ok = true; } }
  if (!ok) { throw new Error('Imagem fora da pasta de mídia.'); }
  var blob = arq.getBlob();
  if (!MIDIA_MIMES_[blob.getContentType()]) { throw new Error('Tipo de imagem não suportado.'); }
  return blob;
}

function registrarEnvio_(linha) {
  try {
    var aba = SpreadsheetApp.openById(PLANILHA_ID).getSheetByName('Envios');
    if (aba) { aba.appendRow(linha); }
  } catch (e) { console.warn('Log de envio: ' + e.message); }
}

/**
 * o = {assunto, lista, boletimId, html, texto, imagens:[{cid,id}], graficos:[{cid,base64}]}
 * Cria 1 rascunho (sem lista) ou 1 por lote de ate 50 contatos em Cco. Devolve {rascunhos:[{lote,qtd,link}], erros}.
 */
function criarRascunhos(o) {
  if (!o || typeof o !== 'object') { throw new Error('Pedido inválido.'); }
  var assunto = String(o.assunto || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  if (!assunto) { throw new Error('Informe o assunto.'); }
  var html = String(o.html || '');
  if (!html || html.length > 3000000) { throw new Error('HTML do e-mail inválido ou grande demais.'); }
  if (/<script/i.test(html)) { throw new Error('O HTML não pode conter scripts.'); }
  var usuario = emailAtual_(), lista = String(o.lista || '');
  var enderecos = lista ? enderecosDaLista_(lista) : [];
  if (lista && !enderecos.length) { throw new Error('A lista “' + lista + '” não tem endereços válidos e ativos.'); }

  var inline = {};
  (o.imagens || []).forEach(function (im) {
    if (!/^[A-Za-z0-9_]+$/.test(String(im.cid))) { throw new Error('Imagem inválida.'); }
    inline[im.cid] = blobImagem_(im.id).setName(im.cid);
  });
  (o.graficos || []).forEach(function (g) {
    if (!/^[A-Za-z0-9_]+$/.test(String(g.cid)) || String(g.base64 || '').length > 4000000) { throw new Error('Gráfico inválido.'); }
    inline[g.cid] = Utilities.newBlob(Utilities.base64Decode(g.base64), 'image/png', g.cid + '.png');
  });
  if (/cid:logo/.test(html)) { inline.logo = DriveApp.getFileById(LOGO_PNG_ID).getBlob().setName('logo.png'); }

  var lotes = [];
  if (!enderecos.length) { lotes.push([]); }
  for (var i = 0; i < enderecos.length; i += LOTE_BCC_) { lotes.push(enderecos.slice(i, i + LOTE_BCC_)); }
  var rascunhos = [], erros = [];
  lotes.forEach(function (bcc, k) {
    try {
      var op = { htmlBody: html, inlineImages: inline };
      if (bcc.length) { op.bcc = bcc.join(','); }
      var d = GmailApp.createDraft(usuario, assunto, String(o.texto || ''), op);
      rascunhos.push({ lote: k + 1, qtd: bcc.length, link: 'https://mail.google.com/mail/u/0/#drafts?compose=' + d.getMessageId() });
      registrarEnvio_([new Date(), String(o.boletimId || ''), usuario, lista, bcc.length, 'rascunho', 'ok (lote ' + (k + 1) + ' de ' + lotes.length + ')']);
    } catch (e) {
      erros.push('lote ' + (k + 1) + ': ' + e.message);
      registrarEnvio_([new Date(), String(o.boletimId || ''), usuario, lista, bcc.length, 'rascunho', 'erro (lote ' + (k + 1) + '): ' + e.message]);
    }
  });
  if (!rascunhos.length) { throw new Error('Não foi possível criar o rascunho: ' + erros.join(' | ')); }
  return { rascunhos: rascunhos, erros: erros };
}

/** Historico da aba Envios (mais recentes primeiro, ate 200), com o nome do boletim. */
function listarEnvios() {
  var ss = SpreadsheetApp.openById(PLANILHA_ID), aba = ss.getSheetByName('Envios');
  if (!aba || aba.getLastRow() < 2) { return []; }
  var nomes = {};
  var ab = ss.getSheetByName('Boletins');
  if (ab && ab.getLastRow() > 1) { ab.getRange(2, 1, ab.getLastRow() - 1, 2).getValues().forEach(function (l) { nomes[String(l[0])] = String(l[1]); }); }
  var n = aba.getLastRow() - 1, ini = Math.max(2, aba.getLastRow() - 199), tz = Session.getScriptTimeZone();
  var vals = aba.getRange(ini, 1, aba.getLastRow() - ini + 1, 7).getValues();
  return vals.map(function (l) {
    var d = l[0] instanceof Date ? l[0] : null;
    return { ms: d ? d.getTime() : 0, quando: d ? Utilities.formatDate(d, tz, 'dd/MM/yyyy HH:mm') : String(l[0]),
      boletim: nomes[String(l[1])] || (l[1] ? 'Boletim removido' : '(sem boletim salvo)'), usuario: String(l[2]), lista: String(l[3] || '(sem lista)'),
      qtd: Number(l[4]) || 0, tipo: String(l[5]), resultado: String(l[6]) };
  }).sort(function (a, b) { return b.ms - a.ms; }).map(function (x) { delete x.ms; return x; });
}
