/**
 * Gerador de Boletins - servidor (Fase 0).
 * IDs abaixo sao fixos nesta fase; na migracao para a empresa, trocar aqui
 * (ou mover para a aba Config / Script Properties).
 */
var PLANILHA_ID = '152msMcmi4niKrZ-McGUOF3YB-aYcqaqQSwTCucoFuco';
var PASTA_RAIZ_ID = '1iaR60TprN5GHUI4yX1Tv3FMYKwugoT74';
var PASTA_BOLETINS_ID = '1t1I42hObTK8BaSNj4xwFUZO5SEPPKDdM';
var PASTA_MIDIA_ID = '1CRNqPoHD1-4bNEQNabgVdOWBSxK7-txl';
var LOGO_SVG_ID = '1Mi-0y8OztrMAQXwI1gc_wn7-ujKlA7Vc';
var LOGO_PNG_ID = '1YUuAx1t7zbCw48Pgy9SrcLPaNBXrsVbu';

var ABAS = {
  Boletins: ['id', 'nome', 'autor', 'criado_em', 'atualizado_em', 'status', 'id_arquivo_drive', 'editando_por', 'editando_desde'],
  Listas: ['lista', 'nome', 'email', 'ativo'],
  Envios: ['data_hora', 'boletim_id', 'usuario', 'lista', 'qtd_destinatarios', 'tipo', 'resultado'],
  Config: ['chave', 'valor']
};

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Gerador de Boletins');
}

/** Inclui outro arquivo HTML: <?!= include('Tema') ?> */
function include(nome) {
  return HtmlService.createHtmlOutputFromFile(nome).getContent();
}

/** Cria as abas e a configuracao padrao se ainda nao existirem. Idempotente. */
function garantirEstrutura_() {
  var ss = SpreadsheetApp.openById(PLANILHA_ID);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    Object.keys(ABAS).forEach(function (nome) {
      var aba = ss.getSheetByName(nome);
      if (!aba) { aba = ss.insertSheet(nome); }
      var cab = ABAS[nome];
      var atual = aba.getRange(1, 1, 1, cab.length).getValues()[0];
      if (atual.join('|') !== cab.join('|')) {
        aba.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
        aba.setFrozenRows(1);
      }
    });
    var padrao = TEMA_CONFIG_PADRAO_();
    var config = ss.getSheetByName('Config');
    // Remetente = sempre o usuario que envia (v0); chave antiga removida.
    var dados = config.getDataRange().getValues();
    for (var i = dados.length - 1; i >= 1; i--) {
      if (dados[i][0] === 'remetente') { config.deleteRow(i + 1); }
    }
    dados = config.getDataRange().getValues();
    var existentes = {};
    dados.slice(1).forEach(function (l, j) {
      existentes[l[0]] = true;
      // Preenche valores vazios com o padrao (nao sobrescreve o que a pessoa editou).
      if (l[1] === '' && padrao[l[0]]) { config.getRange(j + 2, 2).setValue(padrao[l[0]]); }
    });
    var novas = [];
    Object.keys(padrao).forEach(function (k) { if (!existentes[k]) { novas.push([k, padrao[k]]); } });
    if (novas.length) { config.getRange(config.getLastRow() + 1, 1, novas.length, 2).setValues(novas); }
    ['Página1', 'Planilha1', 'Sheet1'].forEach(function (nome) {
      var aba = ss.getSheetByName(nome);
      if (aba && ss.getSheets().length > 1 && aba.getLastRow() === 0) { ss.deleteSheet(aba); }
    });
  } finally {
    lock.releaseLock();
  }
  return ss;
}

function TEMA_CONFIG_PADRAO_() {
  return {
    pasta_raiz_id: PASTA_RAIZ_ID,
    pasta_boletins_id: PASTA_BOLETINS_ID,
    pasta_midia_id: PASTA_MIDIA_ID,
    logo_svg_id: LOGO_SVG_ID,
    logo_png_id: LOGO_PNG_ID,
    assunto_padrao: 'Boletim semanal de produto digital',
    rodape_texto: 'Boletim interno, de uso exclusivo da equipe. Dúvidas ou sugestões: responda este e-mail. Não encaminhe para fora da empresa.'
  };
}

/** Le a aba Config como objeto {chave: valor}. */
function lerConfig_() {
  var ss = garantirEstrutura_();
  var obj = {};
  ss.getSheetByName('Config').getDataRange().getValues().slice(1).forEach(function (l) {
    if (l[0]) { obj[l[0]] = String(l[1]); }
  });
  return obj;
}

/** Chamado pela interface ao abrir: valida acesso e devolve o estado inicial. */
function statusInicial() {
  var cfg = lerConfig_();
  var ss = SpreadsheetApp.openById(PLANILHA_ID);
  return {
    usuario: Session.getActiveUser().getEmail(),
    abas: ss.getSheets().map(function (s) { return s.getName(); }),
    config: cfg,
    logo: logoDataUrl_(),
    tema: TEMA,
    ultimo: ultimoBoletim_(),
    quando: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm')
  };
}

/** Logo PNG como data URL (evita depender de cookies do Drive dentro do iframe). */
function logoDataUrl_() {
  try {
    var blob = DriveApp.getFileById(LOGO_PNG_ID).getBlob();
    return 'data:image/png;base64,' + Utilities.base64Encode(blob.getBytes());
  } catch (e) {
    return '';
  }
}

var MIDIA_MIMES_ = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' };

/** Recebe {nome, mime, base64} do navegador e grava em midia/. Devolve {id}. */
function uploadMidia(o) {
  if (!o || !MIDIA_MIMES_[o.mime]) { throw new Error('Arquivo recusado: envie uma imagem JPG, PNG ou GIF.'); }
  if (!o.base64 || o.base64.length > 6000000) { throw new Error('Imagem grande demais.'); }
  var tz = Session.getScriptTimeZone();
  var nome = 'img_' + Utilities.formatDate(new Date(), tz, 'yyyyMMdd_HHmmss') + '_' + Math.floor(Math.random() * 1000) + '.' + MIDIA_MIMES_[o.mime];
  var blob = Utilities.newBlob(Utilities.base64Decode(o.base64), o.mime, nome);
  var arq = DriveApp.getFolderById(PASTA_MIDIA_ID).createFile(blob);
  try {
    // Visivel a toda a organizacao em modo leitura (so funciona em conta Workspace).
    arq.setSharing(DriveApp.Access.DOMAIN, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('setSharing(DOMAIN) indisponivel nesta conta: ' + e.message);
  }
  return { id: arq.getId() };
}

/** Data URL de uma imagem. So le arquivos que estao na pasta midia/. */
function midiaDataUrl(id) {
  var arq = DriveApp.getFileById(String(id));
  var ok = false, pais = arq.getParents();
  while (pais.hasNext()) { if (pais.next().getId() === PASTA_MIDIA_ID) { ok = true; } }
  if (!ok) { throw new Error('Arquivo fora da pasta de mídia.'); }
  var blob = arq.getBlob(), mime = blob.getContentType();
  if (!MIDIA_MIMES_[mime]) { throw new Error('Tipo de arquivo não suportado.'); }
  return 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

/** Imagens ja enviadas a midia/ (mais recentes primeiro), com miniatura em data URL. 18 por pagina. */
function listarMidia(pagina) {
  var it = DriveApp.getFolderById(PASTA_MIDIA_ID).getFiles(), todos = [], tz = Session.getScriptTimeZone();
  while (it.hasNext()) {
    var f = it.next(), m = f.getMimeType();
    if (!MIDIA_MIMES_[m] || f.getId() === LOGO_PNG_ID) { continue; }
    var d = f.getDateCreated();
    todos.push({ id: f.getId(), nome: f.getName(), ms: d.getTime(), quando: Utilities.formatDate(d, tz, 'dd/MM/yyyy HH:mm'), tipo: m });
  }
  todos.sort(function (a, b) { return b.ms - a.ms; });
  var por = 18, pg = Math.max(0, Number(pagina) || 0), fatia = todos.slice(pg * por, pg * por + por);
  fatia.forEach(function (x) {
    x.miniatura = '';
    try {
      var t = DriveApp.getFileById(x.id).getThumbnail();
      if (t) { x.miniatura = 'data:' + t.getContentType() + ';base64,' + Utilities.base64Encode(t.getBytes()); }
    } catch (e) {}
    delete x.ms;
  });
  return { itens: fatia, total: todos.length, pagina: pg, temMais: todos.length > (pg + 1) * por };
}

function arquivoDaMidia_(id) {
  if (String(id) === LOGO_PNG_ID) { throw new Error('O logo não pode ser excluído.'); }
  var arq = DriveApp.getFileById(String(id)), ok = false, pais = arq.getParents();
  while (pais.hasNext()) { if (pais.next().getId() === PASTA_MIDIA_ID) { ok = true; } }
  if (!ok) { throw new Error('Arquivo fora da pasta de mídia.'); }
  return arq;
}

/** Nomes dos boletins salvos que usam a imagem (para avisar antes de excluir). */
function usoMidia(id) {
  arquivoDaMidia_(id);
  var it = DriveApp.getFolderById(PASTA_BOLETINS_ID).getFiles(), nomes = [];
  while (it.hasNext()) {
    var f = it.next();
    try { if (f.getBlob().getDataAsString('UTF-8').indexOf(String(id)) >= 0) { nomes.push(f.getName().replace(/\s*\[[^\]]*\]\.json$/, '')); } } catch (e) {}
  }
  return { boletins: nomes };
}

/** Move a imagem para a lixeira do Drive. */
function excluirMidia(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { arquivoDaMidia_(id).setTrashed(true); return { ok: true }; } finally { lock.releaseLock(); }
}
