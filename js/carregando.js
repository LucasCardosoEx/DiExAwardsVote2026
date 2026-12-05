// =====================================================================
//  Tela de carregamento: memes da galera passando + frase aleatória.
//  Roda antes de todo o resto (é bem pequeno) e some quando o site carrega.
//  Para trocar as imagens: coloque os arquivos em img/carregando/ e
//  ajuste a quantidade abaixo (1.webp, 2.webp, ...).
// =====================================================================
(function () {
  "use strict";
  var QUANTIDADE = 9;
  var IMAGENS = [];
  for (var n = 1; n <= QUANTIDADE; n++)
    IMAGENS.push("img/carregando/" + n + ".webp");

  var FRASES = [
    "Polindo os troféus",
    "Contando os votos na mão",
    "Esperando o Half-Life 3",
    "Ensaiando o discurso de agradecimento",
    "Pulando o trailer de jogo mobile",
    "Desenrolando o tapete vermelho",
    "Abrindo o envelope do Jogo do Ano",
    "Convencendo o Discord a colaborar",
  ];

  var tela = document.getElementById("carregamento");
  if (!tela) return;
  var fotos = tela.querySelectorAll(".carr-foto");
  var frase = tela.querySelector(".carr-frase");

  // ordem aleatória: passa por todas antes de repetir
  var ordem = IMAGENS.slice();
  for (var k = ordem.length - 1; k > 0; k--) {
    var j = Math.floor(Math.random() * (k + 1));
    var tmp = ordem[k];
    ordem[k] = ordem[j];
    ordem[j] = tmp;
  }
  var i = 0,
    camada = 0;
  function proxima() {
    var img = fotos[camada];
    var url = ordem[i++ % ordem.length];
    var pre = new Image();
    pre.onload = function () {
      img.src = url;
      img.classList.remove("sai");
      img.classList.add("entra");
      fotos[1 - camada].classList.remove("entra");
      fotos[1 - camada].classList.add("sai");
      camada = 1 - camada;
    };
    pre.src = url;
  }
  var f = Math.floor(Math.random() * FRASES.length);
  function trocaFrase() {
    frase.textContent = FRASES[f++ % FRASES.length];
  }
  proxima();
  var t1 = setInterval(proxima, 1300);
  var t2 = null;
  // 2% das vezes (ou com ?hl3 no endereço): "Carregando Half-Life 3…" travado em 99%
  if (Math.random() < 0.02 || /hl3/.test(location.search)) {
    frase.textContent = "Carregando Half-Life 3…";
    tela.classList.add("raro");
  } else {
    trocaFrase();
    t2 = setInterval(trocaFrase, 2200);
  }
  var inicio = Date.now();

  // chamado pelo app.js quando a primeira carga termina
  window.fimCarregamento = function () {
    if (!tela.isConnected || tela.classList.contains("fim")) return;
    // fica pelo menos 0,8 s para dar tempo de ver um meme
    var falta = Math.max(0, 800 - (Date.now() - inicio));
    setTimeout(function () {
      clearInterval(t1);
      clearInterval(t2);
      tela.classList.add("fim");
      setTimeout(function () {
        tela.remove();
      }, 450);
    }, falta);
  };
  // segurança: nunca prende ninguém na tela de carregamento
  setTimeout(window.fimCarregamento, 10000);
})();
