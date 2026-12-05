/** Tema Porto Seguro para o e-mail: hex fixo, sem var(). Unica fonte de cor/fonte do renderEmail. */
var TEMA = {
  fonte: "Arial, Helvetica, sans-serif", // e-mail: so fontes seguras (Gmail/Outlook nao carregam web fonts)
  cor: {
    fundo: '#eff4ef', card: '#ffffff', marcaSuave: '#f1fafc',
    texto: '#1f1f1f', textoSec: '#4a4f55',
    azul: '#0046c0', azulPorto: '#00a1fc', azulMedio: '#2662c9', azulClaro: '#66cafc', azulPalido: '#b3e4fd', sobreAzul: '#ffffff', sobreAzulPorto: '#1f1f1f',
    borda: '#dde2e6', bordaCampo: '#737a82'
  },
  status: {
    sucesso: { ponto: '#328a62', bg: '#e9f5ef', tinta: '#1e5c41' },
    atencao: { ponto: '#d79324', bg: '#fff4de', tinta: '#7a4f00' },
    critico: { ponto: '#c84c4c', bg: '#fbeaea', tinta: '#8f2a2a' },
    info: { ponto: '#0075d5', bg: '#e9f4fc', tinta: '#0075d5' },
    neutro: { ponto: '#737a82', bg: '#eff4ef', tinta: '#4a4f55' }
  },
  grafico: ['#0046c0', '#2662c9', '#00a1fc', '#66cafc', '#b3e4fd'],
  raio: { botao: 8, card: 12 }
};
