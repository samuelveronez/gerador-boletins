/**
 * Gerador de Boletins - Fase 4: listas de e-mails (aba Listas: lista, nome, email, ativo).
 */
var EMAIL_RE_ = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]{2,}$/;
var LISTA_MAX_CONTATOS_ = 3000;

function emailValido_(e) {
  e = String(e == null ? '' : e).trim();
  return e.length <= 254 && EMAIL_RE_.test(e);
}

function abaListas_() {
  var aba = SpreadsheetApp.openById(PLANILHA_ID).getSheetByName('Listas');
  if (!aba) { throw new Error('Aba Listas não encontrada. Recarregue o app.'); }
  return aba;
}

function ativo_(v) { return !(v === false || String(v).toLowerCase() === 'false'); }

/** Todas as linhas da aba como objetos. */
function linhasListas_(aba) {
  var n = aba.getLastRow() - 1;
  if (n < 1) { return []; }
  return aba.getRange(2, 1, n, 4).getValues().map(function (l) {
    return { lista: String(l[0]), nome: String(l[1]), email: String(l[2]), ativo: ativo_(l[3]) };
  }).filter(function (l) { return l.lista; });
}

/** Resumo das listas: [{lista, total, validos}] por ordem alfabetica. */
function resumoListas_() {
  var mapa = {};
  linhasListas_(abaListas_()).forEach(function (l) {
    var r = mapa[l.lista] || (mapa[l.lista] = { lista: l.lista, total: 0, validos: 0 });
    r.total++;
    if (l.ativo && emailValido_(l.email)) { r.validos++; }
  });
  return Object.keys(mapa).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); }).map(function (k) { return mapa[k]; });
}

function listarListas() { return resumoListas_(); }

function lerLista(nome) {
  var out = linhasListas_(abaListas_()).filter(function (l) { return l.lista === String(nome); })
    .map(function (l) { return { nome: l.nome, email: l.email, ativo: l.ativo }; });
  return { contatos: out };
}

/** Enderecos validos, ativos e sem repeticao (minusculos) de uma lista. */
function enderecosDaLista_(nome) {
  var vistos = {}, out = [];
  linhasListas_(abaListas_()).forEach(function (l) {
    var e = l.email.trim().toLowerCase();
    if (l.lista === String(nome) && l.ativo && emailValido_(e) && !vistos[e]) { vistos[e] = true; out.push(e); }
  });
  return out;
}

/** Grava {nomeAntigo, nome, contatos:[{nome,email,ativo}]}: troca todas as linhas da lista. */
function salvarLista(o) {
  if (!o || typeof o !== 'object') { throw new Error('Lista inválida.'); }
  var nome = String(o.nome || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
  if (!nome) { throw new Error('Dê um nome à lista.'); }
  var antigo = String(o.nomeAntigo || '');
  var contatos = Array.isArray(o.contatos) ? o.contatos : [];
  if (contatos.length > LISTA_MAX_CONTATOS_) { throw new Error('Lista grande demais (máximo ' + LISTA_MAX_CONTATOS_ + ' contatos).'); }
  var vistos = {}, limpos = [], duplicados = 0;
  contatos.forEach(function (c) {
    var email = String((c && c.email) || '').trim(), n = String((c && c.nome) || '').trim().slice(0, 120);
    if (!email && !n) { return; }
    var k = email.toLowerCase();
    if (email && vistos[k]) { duplicados++; return; }
    if (email) { vistos[k] = true; }
    limpos.push([nome, n, email.slice(0, 254), !(c && c.ativo === false)]);
  });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaListas_(), todas = linhasListas_(aba);
    if (nome !== antigo && todas.some(function (l) { return l.lista === nome; })) { throw new Error('Já existe uma lista com o nome “' + nome + '”.'); }
    var resto = todas.filter(function (l) { return l.lista !== antigo && l.lista !== nome; })
      .map(function (l) { return [l.lista, l.nome, l.email, l.ativo]; });
    var novas = resto.concat(limpos);
    var n = aba.getLastRow() - 1;
    if (n > 0) { aba.getRange(2, 1, n, 4).clearContent(); }
    if (novas.length) { aba.getRange(2, 1, novas.length, 4).setValues(novas); }
    return { ok: true, total: limpos.length, duplicados: duplicados };
  } finally {
    lock.releaseLock();
  }
}

function excluirLista(nome) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var aba = abaListas_(), resto = linhasListas_(aba).filter(function (l) { return l.lista !== String(nome); })
      .map(function (l) { return [l.lista, l.nome, l.email, l.ativo]; });
    var n = aba.getLastRow() - 1;
    if (n > 0) { aba.getRange(2, 1, n, 4).clearContent(); }
    if (resto.length) { aba.getRange(2, 1, resto.length, 4).setValues(resto); }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Le colunas nome e email da primeira aba de outra planilha (link ou id). Nao grava nada. */
function importarPlanilha(ref) {
  var m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(ref || '')) || /^([a-zA-Z0-9_-]{25,})$/.exec(String(ref || '').trim());
  if (!m) { throw new Error('Não reconheci o link. Cole o endereço completo da planilha Google.'); }
  var ss;
  try { ss = SpreadsheetApp.openById(m[1]); }
  catch (e) { throw new Error('Não consegui abrir a planilha. Confira o link e se você tem acesso a ela.'); }
  var aba = ss.getSheets()[0], vals = aba.getDataRange().getValues();
  if (vals.length < 2) { throw new Error('A primeira aba da planilha está vazia.'); }
  var cab = vals[0].map(function (c) { return String(c).trim().toLowerCase(); });
  var iEmail = cab.map(function (c) { return /^(e-?mail|email)$/.test(c); }).indexOf(true);
  var iNome = cab.map(function (c) { return /^(nome|name)$/.test(c); }).indexOf(true);
  if (iEmail < 0) { throw new Error('Não achei a coluna “email” na primeira linha da primeira aba.'); }
  if (vals.length - 1 > LISTA_MAX_CONTATOS_) { throw new Error('Planilha grande demais (máximo ' + LISTA_MAX_CONTATOS_ + ' linhas).'); }
  var vistos = {}, contatos = [], duplicados = 0;
  vals.slice(1).forEach(function (l) {
    var email = String(l[iEmail] || '').trim(), nome = iNome >= 0 ? String(l[iNome] || '').trim() : '';
    if (!email) { return; }
    var k = email.toLowerCase();
    if (vistos[k]) { duplicados++; return; }
    vistos[k] = true;
    contatos.push({ nome: nome.slice(0, 120), email: email.slice(0, 254), ativo: true });
  });
  return { contatos: contatos, duplicados: duplicados, origem: ss.getName() };
}
