/**
 * Gerador de Boletins - Fase 2 (nuvem).
 * O indice fica na aba Boletins; o conteudo de cada boletim e um JSON em boletins/ no Drive.
 * Bloqueio de edicao: colunas editando_por + editando_desde, expira em 15 minutos.
 */
var BLOQUEIO_MIN_ = 15;
var COL_ = { id: 0, nome: 1, autor: 2, criado: 3, atualizado: 4, status: 5, arquivo: 6, por: 7, desde: 8 };
var STATUS_EXCLUIDO_ = 'excluído';

function abaBoletins_() {
  var aba = SpreadsheetApp.openById(PLANILHA_ID).getSheetByName('Boletins');
  if (!aba) { throw new Error('Aba Boletins não encontrada. Recarregue o app.'); }
  return aba;
}

function emailAtual_() { return Session.getActiveUser().getEmail(); }

/** Ultimo boletim aberto/salvo por este usuario (propriedade do usuario; nao exige escopo extra). */
function lembrarUltimo_(id) {
  try { PropertiesService.getUserProperties().setProperty('ultimo_boletim', String(id)); } catch (e) { console.warn('ultimo: ' + e.message); }
}
function esquecerUltimo_(id) {
  try { var p = PropertiesService.getUserProperties(); if (p.getProperty('ultimo_boletim') === String(id)) { p.deleteProperty('ultimo_boletim'); } } catch (e) {}
}
function ultimoBoletim_() {
  try { return PropertiesService.getUserProperties().getProperty('ultimo_boletim') || ''; } catch (e) { return ''; }
}

/** Numero da linha (1-based) do boletim na aba, ou 0. */
function linhaDe_(aba, id) {
  var n = aba.getLastRow() - 1;
  if (n < 1 || !id) { return 0; }
  var ids = aba.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < ids.length; i++) { if (String(ids[i][0]) === String(id)) { return i + 2; } }
  return 0;
}

function lerLinha_(aba, linha) { return aba.getRange(linha, 1, 1, ABAS.Boletins.length).getValues()[0]; }

/** E-mail de quem esta editando, se for outra pessoa e o bloqueio ainda valer; senao ''. */
function bloqueadoPor_(l, email) {
  var por = String(l[COL_.por] || ''), desde = l[COL_.desde];
  if (!por || por === email || !(desde instanceof Date)) { return ''; }
  return (Date.now() - desde.getTime()) < BLOQUEIO_MIN_ * 60000 ? por : '';
}

function fmt_(d, padrao) {
  return d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), padrao || 'dd/MM/yyyy HH:mm') : '';
}

function limparNome_(nome) {
  var n = String(nome == null ? '' : nome).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
  return n || 'Sem título';
}

function arquivoDoBoletim_(l) {
  var arq = DriveApp.getFileById(String(l[COL_.arquivo]));
  var ok = false, pais = arq.getParents();
  while (pais.hasNext()) { if (pais.next().getId() === PASTA_BOLETINS_ID) { ok = true; } }
  if (!ok) { throw new Error('Arquivo do boletim fora da pasta boletins.'); }
  return arq;
}

/** Lista para o modal "Abrir". Nao devolve os excluidos. */
function listarBoletins() {
  var aba = abaBoletins_(), n = aba.getLastRow() - 1, email = emailAtual_();
  if (n < 1) { return []; }
  var out = [];
  aba.getRange(2, 1, n, ABAS.Boletins.length).getValues().forEach(function (l) {
    if (!l[COL_.id] || l[COL_.status] === STATUS_EXCLUIDO_) { return; }
    var ms = l[COL_.atualizado] instanceof Date ? l[COL_.atualizado].getTime() : 0;
    out.push({
      id: String(l[COL_.id]), nome: String(l[COL_.nome]), autor: String(l[COL_.autor]),
      atualizado: fmt_(l[COL_.atualizado]), ms: ms, status: String(l[COL_.status]),
      bloqueadoPor: bloqueadoPor_(l, email)
    });
  });
  out.sort(function (a, b) { return b.ms - a.ms; });
  return out;
}

/** Abre um boletim e assume o bloqueio. Se outra pessoa edita, devolve {bloqueadoPor}. */
function abrirBoletim(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaBoletins_(), linha = linhaDe_(aba, id);
    if (!linha) { throw new Error('Boletim não encontrado.'); }
    var l = lerLinha_(aba, linha), email = emailAtual_();
    if (l[COL_.status] === STATUS_EXCLUIDO_) { throw new Error('Este boletim foi excluído.'); }
    var outro = bloqueadoPor_(l, email);
    if (outro) { return { bloqueadoPor: outro }; }
    var boletim = JSON.parse(arquivoDoBoletim_(l).getBlob().getDataAsString('UTF-8'));
    aba.getRange(linha, COL_.por + 1, 1, 2).setValues([[email, new Date()]]);
    lembrarUltimo_(id);
    return { id: String(id), boletim: boletim, status: String(l[COL_.status]) };
  } finally {
    lock.releaseLock();
  }
}

/** Grava {id (vazio = novo), boletim}. Devolve {id, hora}. */
function salvarBoletim(o) {
  if (!o || !o.boletim || typeof o.boletim !== 'object' || !Array.isArray(o.boletim.blocos)) {
    throw new Error('Boletim inválido.');
  }
  var json = JSON.stringify(o.boletim);
  if (json.length > 3000000) { throw new Error('Boletim grande demais para salvar.'); }
  var nome = limparNome_(o.boletim.nome);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaBoletins_(), email = emailAtual_(), agora = new Date();
    var linha = o.id ? linhaDe_(aba, o.id) : 0, id = o.id;
    if (o.id && !linha) { throw new Error('Boletim não encontrado na lista. Use "Novo" e salve de novo.'); }
    if (linha) {
      var l = lerLinha_(aba, linha);
      if (l[COL_.status] === STATUS_EXCLUIDO_) { throw new Error('Este boletim foi excluído.'); }
      var outro = bloqueadoPor_(l, email);
      if (outro) { throw new Error('Boletim em edição por ' + outro + '. Suas alterações não foram salvas.'); }
      var arq = arquivoDoBoletim_(l);
      arq.setContent(json);
      arq.setName(nome.replace(/[\\\/:*?"<>|]/g, '') + ' [' + id + '].json');
      aba.getRange(linha, COL_.nome + 1).setValue(nome);
      aba.getRange(linha, COL_.atualizado + 1).setValue(agora);
      aba.getRange(linha, COL_.por + 1, 1, 2).setValues([[email, agora]]);
    } else {
      id = 'bol' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
      var novo = DriveApp.getFolderById(PASTA_BOLETINS_ID)
        .createFile(nome.replace(/[\\\/:*?"<>|]/g, '') + ' [' + id + '].json', json, MimeType.PLAIN_TEXT);
      aba.appendRow([id, nome, email, agora, agora, 'rascunho', novo.getId(), email, agora]);
    }
    lembrarUltimo_(id);
    return { id: id, hora: fmt_(agora, 'HH:mm') };
  } finally {
    lock.releaseLock();
  }
}

/** Move o JSON para a lixeira e marca a linha como excluida. */
function excluirBoletim(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaBoletins_(), linha = linhaDe_(aba, id);
    if (!linha) { throw new Error('Boletim não encontrado.'); }
    var l = lerLinha_(aba, linha), email = emailAtual_();
    var outro = bloqueadoPor_(l, email);
    if (outro) { throw new Error('Boletim em edição por ' + outro + '. Não foi excluído.'); }
    try { arquivoDoBoletim_(l).setTrashed(true); } catch (e) { console.warn('Lixeira: ' + e.message); }
    aba.getRange(linha, COL_.atualizado + 1).setValue(new Date());
    aba.getRange(linha, COL_.status + 1).setValue(STATUS_EXCLUIDO_);
    aba.getRange(linha, COL_.por + 1, 1, 2).clearContent();
    esquecerUltimo_(id);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Solta o bloqueio se for de quem chama. */
function liberarBoletim(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaBoletins_(), linha = linhaDe_(aba, id);
    if (linha && String(aba.getRange(linha, COL_.por + 1).getValue()) === emailAtual_()) {
      aba.getRange(linha, COL_.por + 1, 1, 2).clearContent();
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Renova o bloqueio (a cada ~5 min com o boletim aberto e sem alteracoes). */
function renovarBloqueio(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaBoletins_(), linha = linhaDe_(aba, id);
    if (!linha) { throw new Error('Boletim não encontrado.'); }
    var l = lerLinha_(aba, linha), email = emailAtual_();
    var outro = bloqueadoPor_(l, email);
    if (outro) { return { bloqueadoPor: outro }; }
    aba.getRange(linha, COL_.por + 1, 1, 2).setValues([[email, new Date()]]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
