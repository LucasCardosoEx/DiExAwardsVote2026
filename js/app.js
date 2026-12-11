// =====================================================================
//  The Game Awards DiEx Edition — lógica do site
//  Você não precisa mexer aqui: categorias, indicados e chaves ficam em js/config.js
// =====================================================================
"use strict";

// Versão deste código. Precisa ser igual ao versao.json e aos ?v= do index.html/404.html.
const VERSAO = "20261208a";

const CFG = window.DIEX_CONFIG;

// Cada categoria ganha um "slug", que vira o endereço da página:
//   .../categorias/jogo-mais-aguardado
const CATS = CFG.categorias.map((c) => ({
  ...c,
  slug: c.slug || slugify(c.nome),
}));

// Pasta raiz do site (definida pela tag <base> no index.html)
const BASE = new URL(document.baseURI).pathname;

const $ = (s) => document.querySelector(s);

let sb = null;
let session = null;
let perfis = {};
let votos = {};
let ocupado = false;
let controle = null; // { votacao_aberta, encerra_em } vindo do Supabase
let vencedores = {}; // categoria -> indicado
let souAdmin = false;
let adminVerificado = false;

// ---------------------------------------------------------------------
//  Utilidades
// ---------------------------------------------------------------------
function slugify(texto) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function iniciais(texto) {
  return texto
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

// Gradiente fixo para cada indicado sem imagem (sempre a mesma cor para o mesmo nome)
function corPadrao(texto) {
  let h = 0;
  for (const ch of texto) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const matiz = h % 360;
  return `linear-gradient(160deg, hsl(${matiz} 35% 42%), hsl(${matiz} 45% 12%))`;
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}

function link(href, classe, texto) {
  const a = el("a", classe, texto);
  a.href = href;
  a.dataset.link = "";
  return a;
}

function linkTodas() {
  const a = link(urlHome(), "todas", "Ver todas");
  a.append(el("span", "longo", " as categorias"));
  return a;
}

function toast(msg, alerta = false, duracao = 3500) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  // destaque vermelho que "pisca" de novo a cada clique
  t.classList.remove("alerta");
  if (alerta) {
    void t.offsetWidth;
    t.classList.add("alerta");
  }
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), duracao);
}

function aviso(msg, erro) {
  const a = $("#aviso");
  if (!a) {
    if (msg) console.warn(msg);
    return;
  }
  a.textContent = msg || "";
  a.hidden = !msg;
  a.classList.toggle("err", !!erro);
}

function avatar(p, classe = "") {
  if (p && p.avatar) {
    const i = el("img", "av " + classe);
    i.src = p.avatar;
    i.alt = p.nick || "";
    i.title = p.nick || "";
    i.loading = "lazy";
    i.onerror = () => i.replaceWith(avatar({ nick: p.nick }, classe));
    return i;
  }
  const d = el("span", "av " + classe, ((p && p.nick) || "?")[0].toUpperCase());
  d.title = (p && p.nick) || "";
  return d;
}

function nickDoDiscord(u) {
  const m = u.user_metadata || {};
  return (
    (m.custom_claims && m.custom_claims.global_name) ||
    m.full_name ||
    m.name ||
    m.user_name ||
    "Sem nome"
  );
}

// O painel (tabela "controle" no Supabase) manda. Sem ela, vale o config.js.
function prazo() {
  if (controle)
    return controle.encerra_em ? new Date(controle.encerra_em) : null;
  return CFG.votacaoEncerra ? new Date(CFG.votacaoEncerra) : null;
}
function ligada() {
  return controle ? !!controle.votacao_aberta : !!CFG.votacaoAberta;
}
// Relógio: usa a hora do servidor (o relógio do celular/PC pode estar adiantado
// ou atrasado e fechar/abrir a votação na tela na hora errada)
let relogioOffset = 0;
const agora = () => Date.now() + relogioOffset;
function acertarRelogio(resposta) {
  const d = Date.parse((resposta && resposta.headers.get("date")) || "");
  if (!isNaN(d)) relogioOffset = d - Date.now();
}
function votacaoAberta() {
  const p = prazo();
  return ligada() && (!p || agora() < p.getTime());
}
function textoPrazo(data = prazo()) {
  const PRAZO = data;
  if (!PRAZO) return "";
  const d = PRAZO.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  const h = PRAZO.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  })
    .replace(":00", "h")
    .replace(":", "h");
  return `${d} às ${h}`;
}

const meuId = () => session && session.user.id;
const meuVoto = (catId) => {
  const id = meuId();
  return id && votos[id] ? votos[id][catId] : undefined;
};
const totalVotados = () => CATS.filter((c) => meuVoto(c.id)).length;

// ---------------------------------------------------------------------
//  Rotas: "/" (todas as categorias) e "/categorias/<slug>"
// ---------------------------------------------------------------------
const urlHome = () => BASE;
const urlAdmin = () => BASE + "admin";
const urlResultados = () => BASE + "resultados";
const urlBingo = () => BASE + "bingo";
const urlCategoria = (c) => BASE + "categorias/" + c.slug;

function rotaAtual() {
  const caminho = location.pathname;
  const rel = caminho.startsWith(BASE) ? caminho.slice(BASE.length) : "";
  if (
    rel === "" ||
    rel === "index.html" ||
    rel === "categorias" ||
    rel === "categorias/"
  ) {
    return { tipo: "home" };
  }
  if (rel === "admin" || rel === "admin/") return { tipo: "admin" };
  if (rel === "resultados" || rel === "resultados/")
    return { tipo: "resultados" };
  if (rel === "bingo" || rel === "bingo/") return { tipo: "bingo" };
  const m = rel.match(/^categorias\/([^/]+)\/?$/);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    const i = CATS.findIndex((c) => c.slug === slug);
    if (i >= 0) return { tipo: "categoria", cat: CATS[i], indice: i };
  }
  return { tipo: "naoEncontrada" };
}

function navegar(href) {
  if (href === location.href) return;
  history.pushState({}, "", href);
  render();
  window.scrollTo(0, 0);
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-link]");
  if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
    return;
  e.preventDefault();
  navegar(a.href);
});

window.addEventListener("popstate", render);

// Setas do teclado trocam de categoria
document.addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea, select")) return;
  const r = rotaAtual();
  if (r.tipo !== "categoria") return;
  if (e.key === "ArrowLeft" && r.indice > 0)
    navegar(urlCategoria(CATS[r.indice - 1]));
  if (e.key === "ArrowRight" && r.indice < CATS.length - 1)
    navegar(urlCategoria(CATS[r.indice + 1]));
});

// ---------------------------------------------------------------------
//  Topo: login / conta
// ---------------------------------------------------------------------
const ICONE_DISCORD =
  '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.6 19.6 0 0 0-4.9 1.5C.6 9.1-.3 13.7.1 18.2a19.8 19.8 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.7 19.7 0 0 0 6-3c.5-5.2-.8-9.8-3.6-13.8ZM8.3 15.5c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm7.4 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>';

const URL_AMIGO_OCULTO = "https://lucascardosoex.github.io/amigo-oculto-diex/";

let chaveConta = null;
function renderConta() {
  const box = $("#me");
  if (!box) return;

  const p0 = session ? perfis[meuId()] : null;
  const chave = [
    !!sb,
    session ? meuId() : "",
    p0 ? p0.nick + p0.avatar : "",
    votacaoAberta(),
    souAdmin,
  ].join("|");
  if (chave === chaveConta) return;
  chaveConta = chave;
  box.replaceChildren();

  // atalho para o site do Amigo Oculto (abre numa aba nova)
  const ao = el("a", "botao-ao");
  ao.href = URL_AMIGO_OCULTO;
  ao.target = "_blank";
  ao.rel = "noopener";
  ao.title = "Amigo Oculto do DiEx";
  ao.setAttribute("aria-label", "Abrir o Amigo Oculto do DiEx");
  const aoIc = el("img", "ao-icone");
  aoIc.src = "img/amigo-oculto.png";
  aoIc.alt = "";
  aoIc.width = aoIc.height = 22;
  ao.append(aoIc, el("span", "ao-txt", "Amigo Oculto"));
  box.append(ao);

  if (!sb) return;

  const linkResultados = () => {
    const f = document.createDocumentFragment();
    f.append(
      link(urlBingo(), "botao ghost painel-link", "BinGEx"),
      link(urlResultados(), "botao ghost painel-link", "Resultados"),
    );
    return f;
  };

  if (!session) {
    box.append(linkResultados());
    if (!votacaoAberta()) return;
    const b = el("button", "discord");
    b.type = "button";
    b.innerHTML = ICONE_DISCORD + "<span>Entrar com Discord</span>";
    b.onclick = entrar;
    box.append(b);
    return;
  }

  const p = perfis[meuId()] || {
    nick: nickDoDiscord(session.user),
    avatar: (session.user.user_metadata || {}).avatar_url,
  };
  const quem = el("div", "quem");
  quem.append(avatar(p), el("b", null, p.nick));
  const sair = el("button", "ghost", "Sair");
  sair.type = "button";
  sair.onclick = () => sairDaConta(sair);
  box.append(quem);
  box.append(linkResultados());
  if (souAdmin)
    box.append(link(urlAdmin(), "botao ghost painel-link", "Admin"));
  box.append(sair);
}

// ---------------------------------------------------------------------
//  Barra de navegação entre categorias
// ---------------------------------------------------------------------
let chaveBarra = null;
let contadorBarra = null;
const textoContador = () => `${session ? totalVotados() : 0}/${CATS.length}`;

function renderBarra(rota) {
  const barra = $("#barra");
  const fixos = $("#fixos");
  if (!barra) return;
  const chave = rota.tipo + (rota.cat ? rota.cat.slug : "");
  if (chave === chaveBarra) {
    if (contadorBarra) contadorBarra.textContent = textoContador();
    return;
  }
  chaveBarra = chave;
  contadorBarra = null;
  barra.replaceChildren();
  const passosBox = $("#passos");
  if (passosBox) passosBox.replaceChildren();
  const visivel = rota.tipo === "categoria";
  if (fixos) fixos.hidden = !visivel;
  else barra.hidden = !visivel;
  if (!visivel) return;

  const sair = link(urlHome(), "sair", "← Sair");
  sair.append(el("span", "longo", " da votação"));

  const meio = el("div", "meio");
  meio.append(linkTodas());

  const contador = el("div", "contador");
  contador.append(el("span", "longo", "Seus votos"));
  const n = el("b");
  n.textContent = textoContador();
  contadorBarra = n;
  contador.append(n);

  barra.append(sair, meio, contador);

  // Anterior / próxima: logo abaixo da barra, presos no topo ao rolar
  if (passosBox) {
    const ant = CATS[rota.indice - 1];
    const prox = CATS[rota.indice + 1];
    if (ant) {
      const a = link(urlCategoria(ant), "passo ant");
      a.append(el("small", null, "← Anterior"), el("span", null, ant.nome));
      passosBox.append(a);
    } else passosBox.append(el("span"));
    if (prox) {
      const a = link(urlCategoria(prox), "passo prox");
      a.append(el("small", null, "Próxima →"), el("span", null, prox.nome));
      passosBox.append(a);
    } else {
      const a = link(urlHome(), "passo prox");
      a.append(
        el("small", null, "Fim das categorias"),
        el("span", null, "Ver todas →"),
      );
      passosBox.append(a);
    }
  }
}

// ---------------------------------------------------------------------
//  Página inicial: todas as categorias
// ---------------------------------------------------------------------
function viewHome() {
  const frag = document.createDocumentFragment();

  const hero = el("header", "hero");
  hero.innerHTML =
    '<img class="hero-img" src="img/hero.jpg" alt="">' +
    "<h1>The Game Awards <em>DiEx Edition</em></h1>";
  const trofeu = el("button", "hero-trofeu");
  trofeu.type = "button";
  trofeu.tabIndex = -1;
  trofeu.setAttribute("aria-hidden", "true");
  trofeu.onclick = cliqueNoTrofeu;
  hero.append(trofeu, faixaEvento());
  frag.append(hero);

  const sec = el("section", "todas-cats");
  const topo = el("div", "todas-topo");
  topo.append(el("h2", null, "Categorias"));
  const progresso = el("span", "hint");
  topo.append(progresso);
  sec.append(topo);

  const rodapes = {};
  const grid = el("div", "lista-cats");
  CATS.forEach((c) => {
    const card = link(urlCategoria(c), "cat-card");
    card.append(el("b", null, c.nome));
    if (c.en) card.append(el("span", "en", c.en));
    const rod = el("div", "cat-card-rodape");
    rodapes[c.id] = rod;
    card.append(rod);
    grid.append(card);
  });
  sec.append(grid);
  refs = { progresso, rodapes };
  atualizarHome();

  if (CATS.length) {
    const comecar = link(
      urlCategoria(CATS[0]),
      "botao",
      "Começar pela primeira categoria →",
    );
    const wrap = el("div", "acoes");
    wrap.append(comecar);
    sec.append(wrap);
  }

  frag.append(sec);
  return frag;
}

function atualizarHome() {
  const { progresso, rodapes } = refs;
  progresso.textContent = session
    ? `Você votou em ${totalVotados()} de ${CATS.length}`
    : "";
  const ids = Object.keys(perfis);
  for (const c of CATS) {
    const qtd = ids.filter((id) => votos[id] && votos[id][c.id]).length;
    const v = session ? meuVoto(c.id) : null;
    const nom = v && c.indicados.find((n) => n.id === v);
    const venc =
      vencedores[c.id] && c.indicados.find((n) => n.id === vencedores[c.id]);
    const chave = `${qtd}|${session ? (nom ? nom.id : "-") : ""}|${venc ? venc.id : ""}`;
    const rod = rodapes[c.id];
    if (rod.dataset.k === chave) continue;
    rod.dataset.k = chave;
    rod.replaceChildren(
      el("span", "hint", `${qtd} ${qtd === 1 ? "voto" : "votos"}`),
    );
    if (session) {
      rod.append(
        nom
          ? Object.assign(el("span", "pill ok", "Seu voto: " + nom.titulo), {
              title: nom.titulo,
            })
          : el("span", "pill", "Falta votar"),
      );
    }
    if (venc)
      rod.append(
        Object.assign(el("span", "pill verde", "Vencedor: " + venc.titulo), {
          title: venc.titulo,
        }),
      );
  }
}

// ---------------------------------------------------------------------
//  Contador do evento + link (faixa de baixo do banner)
// ---------------------------------------------------------------------
let timerContador;
function linkEvento(classe, texto) {
  const ev = CFG.evento || {};
  if (!ev.link) return null;
  const a = el("a", classe);
  a.href = ev.link;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = texto;
  return a;
}

function faixaEvento() {
  const ev = CFG.evento || {};
  const box = el("div", "hero-evento");
  const cont = el("div", "contador-ev");
  cont.setAttribute("aria-live", "off");
  box.append(cont);
  if (ev.link) {
    const a = el("a", "botao discord-link");
    a.href = ev.link;
    a.target = "_blank";
    a.rel = "noopener";
    a.innerHTML = ICONE_DISCORD + "<span>Link do evento</span>";
    box.append(a);
  }

  const inicio = ev.inicio ? new Date(ev.inicio) : null;
  const bloco = (n, rot) => {
    const b = el("div", "ct-bloco");
    b.append(el("b", null, String(n).padStart(2, "0")), el("small", null, rot));
    return b;
  };
  const tick = () => {
    if (!box.isConnected && cont.dataset.ok)
      return clearInterval(timerContador);
    cont.dataset.ok = "1";
    cont.replaceChildren();
    if (!inicio) return;
    const falta = inicio.getTime() - agora();
    if (falta <= 0) {
      const fim = inicio.getTime() + 4 * 3600e3;
      cont.append(
        el(
          "span",
          "ct-ao-vivo",
          agora() < fim ? "● Ao vivo agora" : "O evento já aconteceu",
        ),
      );
      return;
    }
    const d = Math.floor(falta / 864e5);
    const h = Math.floor((falta % 864e5) / 36e5);
    const m = Math.floor((falta % 36e5) / 6e4);
    const sgs = Math.floor((falta % 6e4) / 1e3);
    cont.append(
      el("span", "ct-rotulo", "Começa em"),
      bloco(d, d === 1 ? "dia" : "dias"),
      bloco(h, "h"),
      bloco(m, "min"),
      bloco(sgs, "s"),
    );
  };
  clearInterval(timerContador);
  tick();
  timerContador = setInterval(tick, 1000);
  return box;
}

// ---------------------------------------------------------------------
//  Página de uma categoria
// ---------------------------------------------------------------------
function viewCategoria(rota) {
  const c = rota.cat;
  const ids = Object.keys(perfis);
  const sec = el("section", "cat");

  const cab = el("header", "cat-cab");
  cab.append(el("h1", "cat-titulo", c.nome));
  if (c.en) cab.append(el("span", "cat-en", c.en));
  if (c.desc) cab.append(el("p", "cat-desc", c.desc));
  sec.append(cab);

  const grid = el("div", "grid");
  grid.style.setProperty("--n", c.indicados.length);
  const cards = {};
  for (const n of c.indicados) {
    cards[n.id] = cardIndicado(c, n);
    grid.append(cards[n.id].b);
  }
  sec.append(grid);

  // Quem ainda não votou nesta categoria
  const pend = el("div", "pend");
  const pendLbl = el("span", "lbl");
  const pendLista = el("div", "list");
  pend.append(pendLbl, pendLista);
  sec.append(pend);

  refs = { cat: c, cards, pendLbl, pendLista };
  atualizarCategoria();
  preCarregarVizinhas(rota.indice);
  return sec;
}

// Atualiza só o que mudou: bolinhas, contador, "seu voto" e pendentes
function atualizarCategoria() {
  const { cat: c, cards, pendLbl, pendLista } = refs;
  const ids = Object.keys(perfis);
  const aberta = votacaoAberta();
  const meu = meuVoto(c.id);

  for (const n of c.indicados) {
    const r = cards[n.id];
    const quem = ids.filter((id) => votos[id] && votos[id][c.id] === n.id);
    const ehMeu = meu === n.id;

    r.b.disabled = !aberta;
    r.b.classList.toggle("mine", ehMeu);
    r.b.setAttribute(
      "aria-label",
      `${n.titulo}, ${n.sub || ""}. ${quem.length} voto(s).${ehMeu ? " Seu voto." : ""}`,
    );
    trocarAvatares(r.vs, quem);
    r.count.hidden = !quem.length;
    r.count.textContent = String(quem.length);
    r.badge.hidden = !ehMeu;
    // Vencedor definido no painel: destaque na hora
    const ganhou = vencedores[c.id] === n.id;
    r.b.classList.toggle("vencedor", ganhou);
    r.b.classList.toggle("perdeu", !!vencedores[c.id] && !ganhou);
    r.trofeu.hidden = !ganhou;
  }

  const falta = ids.filter((id) => !(votos[id] && votos[id][c.id]));
  pendLbl.textContent = !ids.length
    ? "Ninguém entrou ainda"
    : falta.length
      ? "Ainda não votaram"
      : "Todo mundo já votou";
  trocarAvatares(pendLista, falta);
}

// Só refaz as bolinhas de um lugar se a lista de pessoas mudou
function trocarAvatares(box, ids) {
  const chave = ids
    .map((id) => id + ":" + ((perfis[id] && perfis[id].avatar) || ""))
    .join(",");
  if (box.dataset.k === chave) return;
  box.dataset.k = chave;
  box.replaceChildren(...ids.map((id) => avatar(perfis[id])));
}

// Imagens que já carregaram uma vez (aparecem na hora, sem piscar)
const imagensOk = new Map();

function tentativasImagem(n) {
  if (imagensOk.has(n.id)) return [imagensOk.get(n.id)];
  return n.imagem
    ? [n.imagem]
    : ["webp", "jpg", "png"].map((ext) => `img/${n.id}.${ext}`);
}

// Deixa as imagens da categoria anterior e da próxima já baixadas
function preCarregarVizinhas(indice) {
  const vizinhas = [CATS[indice - 1], CATS[indice + 1]].filter(Boolean);
  const fazer = () => {
    for (const c of vizinhas) {
      for (const n of c.indicados) {
        if (imagensOk.has(n.id)) continue;
        const lista = tentativasImagem(n);
        const im = new Image();
        im.onload = () => imagensOk.set(n.id, im.src);
        im.onerror = () => {
          if (lista.length) im.src = lista.shift();
        };
        im.src = lista.shift();
      }
    }
  };
  if ("requestIdleCallback" in window) requestIdleCallback(fazer);
  else setTimeout(fazer, 300);
}

function cardIndicado(c, n) {
  const b = el("button", "nom");
  b.type = "button";

  const art = el("div", "art");
  art.style.setProperty("--g", n.cor || corPadrao(n.titulo));
  // As iniciais só aparecem se não existir imagem nenhuma
  const mono = el("span", "mono", iniciais(n.titulo));
  mono.hidden = true;
  art.append(mono);

  const tentativas = tentativasImagem(n);
  const im = el("img", "capa");
  im.alt = "";
  im.decoding = "async";
  const pronta = () => {
    imagensOk.set(n.id, im.src);
    art.classList.add("has-img");
  };
  im.onload = pronta;
  im.onerror = () => {
    if (tentativas.length) im.src = tentativas.shift();
    else {
      im.remove();
      mono.hidden = false;
    }
  };
  im.src = tentativas.shift();
  if (im.complete && im.naturalWidth) pronta();
  art.prepend(im);

  const vs = el("div", "votes");
  const count = el("span", "count");
  const badge = el("span", "badge", "SEU VOTO");
  const trofeu = el("span", "badge-vencedor", "VENCEDOR");
  count.hidden = badge.hidden = trofeu.hidden = true;
  art.append(vs, count, badge, trofeu);

  const info = el("div", "info");
  info.append(el("b", null, n.titulo), el("span", null, n.sub || ""));

  b.append(art, info);
  b.onclick = () => votar(c.id, n.id);
  return { b, vs, count, badge, trofeu };
}

function viewNaoEncontrada() {
  const sec = el("section", "vazio");
  sec.append(el("h1", "cat-titulo", "Categoria não encontrada"));
  sec.append(
    el("p", "cat-desc", "Esse endereço não corresponde a nenhuma categoria."),
  );
  sec.append(link(urlHome(), "botao", "Ver todas as categorias"));
  return sec;
}

// ---------------------------------------------------------------------
//  Rodapé
// ---------------------------------------------------------------------
function renderRodape() {
  const st = $("#status-votacao");
  if (st) {
    const aberta = votacaoAberta();
    st.classList.toggle("ok", aberta);
    st.textContent = aberta
      ? prazo()
        ? `Votação aberta até ${textoPrazo()}`
        : "Votação aberta"
      : "Votação encerrada";
  }
  const ev = $("#rodape-evento");
  if (ev && CFG.evento)
    ev.textContent = `${CFG.evento.nome}: ${CFG.evento.data}`;
}

function configurarRodape() {
  const ano = $("#rodape-ano");
  if (ano)
    ano.textContent = String(
      prazo() ? prazo().getFullYear() : new Date().getFullYear(),
    );

  const a = CFG.autor || {};
  const gh = $("#link-github");
  if (gh && a.github) gh.href = a.github;
  const repo = $("#link-repo");
  if (repo && a.repositorio) repo.href = a.repositorio;
  const evRod = $("#link-evento-rodape");
  if (evRod && CFG.evento && CFG.evento.link) {
    evRod.href = CFG.evento.link;
    evRod.hidden = false;
  }
  const tga = $("#link-tga");
  if (tga && CFG.evento && CFG.evento.site) tga.href = CFG.evento.site;

  const copiar = $("#copiar-discord");
  if (copiar) {
    copiar.onclick = async () => {
      const nome = a.nome || "ArthasEx";
      try {
        await navigator.clipboard.writeText(nome);
        toast(`"${nome}" copiado. É só procurar no Discord.`);
      } catch {
        const alvo = $("#nome-discord");
        if (alvo) {
          const r = document.createRange();
          r.selectNodeContents(alvo);
          const sel = getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
        }
        toast("Selecionei o nome. Use Ctrl+C para copiar.");
      }
    };
  }

  agendarFechamento();
}

// Fecha a votação sozinho quando o prazo chegar com a página aberta
let timerPrazo;
function agendarFechamento() {
  clearTimeout(timerPrazo);
  const p = prazo();
  if (p && votacaoAberta()) {
    const falta = p.getTime() - agora();
    // ao bater o prazo, recarrega os dados (vencedores passam a aparecer)
    if (falta < 2 ** 31 - 1)
      timerPrazo = setTimeout(() => {
        render();
        agendarRecarga();
      }, falta + 1000);
  }
}

// ---------------------------------------------------------------------
//  Render geral
// ---------------------------------------------------------------------
let chaveView = null;
let refs = null;

function render() {
  const rota = rotaAtual();
  renderConta();
  renderBarra(rota);
  renderRodape();
  renderFaixa();
  conferirEncerramento();

  const app = $("#app");
  if (!app) return;

  // Painel: só para o admin. Enquanto confere, mostra "Carregando".
  let tipo = rota.tipo;
  if (tipo === "admin" && !souAdmin)
    tipo = adminVerificado ? "naoEncontrada" : "carregando";

  const chave =
    tipo +
    (rota.cat ? rota.cat.slug : "") +
    (votacaoAberta() ? "" : "|fechada");
  if (chave === chaveView) {
    if (tipo === "home") atualizarHome();
    else if (tipo === "categoria") atualizarCategoria();
    else if (tipo === "admin") atualizarAdmin();
    else if (tipo === "resultados") atualizarResultados();
    else if (tipo === "bingo") atualizarBingo();
  } else {
    chaveView = chave;
    refs = null;
    paginaAtual =
      tipo === "categoria"
        ? rota.cat.nome
        : tipo === "home"
          ? "Página inicial"
          : tipo === "resultados"
            ? "Resultados"
            : tipo === "admin"
              ? "Admin"
              : tipo === "bingo"
                ? "BinGEx"
                : "Outra página";
    avisarOnline();
    app.replaceChildren(
      tipo === "home"
        ? viewHome()
        : tipo === "categoria"
          ? viewCategoria(rota)
          : tipo === "admin"
            ? viewAdmin()
            : tipo === "resultados"
              ? viewResultados()
              : tipo === "bingo"
                ? viewBingo()
                : tipo === "carregando"
                  ? el("p", "hint", "Carregando…")
                  : viewNaoEncontrada(),
    );
  }

  document.title =
    rota.tipo === "categoria"
      ? `${rota.cat.nome} · DiEx Awards`
      : tipo === "admin"
        ? "Admin · DiEx Awards"
        : tipo === "resultados"
          ? "Resultados · DiEx Awards"
          : tipo === "bingo"
            ? "BinGEx · DiEx Awards"
            : "The Game Awards DiEx Edition";
}

// ---------------------------------------------------------------------
//  Ações
// ---------------------------------------------------------------------
async function entrar() {
  const volta = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: volta, scopes: "identify" },
  });
  if (error)
    aviso("Não deu para abrir o login do Discord: " + error.message, true);
}

async function votar(cat, nom) {
  if (!votacaoAberta()) return;
  if (!session) {
    toast("Entre com o Discord para votar.", true);
    // destaca o botão de login sem rolar a página
    const b = $("#me button.discord");
    if (b) {
      b.classList.remove("chamando");
      void b.offsetWidth;
      b.classList.add("chamando");
    }
    return;
  }
  if (ocupado) return;
  ocupado = true;
  if (CATS.length - totalVotados() <= 2) prepararSom();

  const id = meuId();
  const antes = { ...(votos[id] || {}) };
  const tirar = antes[cat] === nom;
  const faltavaAntes = totalVotados() < CATS.length;

  // Atualiza a tela na hora
  votos[id] = { ...antes };
  if (tirar) delete votos[id][cat];
  else votos[id][cat] = nom;
  render();

  const { error } = tirar
    ? await sb.from("votos").delete().eq("user_id", id).eq("categoria", cat)
    : await sb.from("votos").upsert(
        {
          user_id: id,
          categoria: cat,
          indicado: nom,
          votado_em: new Date().toISOString(),
        },
        { onConflict: "user_id,categoria" },
      );

  ocupado = false;
  if (error) {
    votos[id] = antes;
    render();
    const fechou = /row-level security|policy/i.test(error.message || "");
    toast(
      fechou
        ? "A votação já encerrou. Seu voto não foi salvo."
        : "Seu voto não foi salvo. Tente de novo.",
      true,
    );
    console.error(error);
    if (fechou) agendarRecarga();
    return;
  }

  // Acabou de completar todas as categorias
  if (faltavaAntes && totalVotados() === CATS.length) comemorar();
}

// ---------------------------------------------------------------------
//  Comemoração: confete + fanfarra + mensagem
// ---------------------------------------------------------------------
// Sons dos momentos marcantes (audio/<nome>.mp3), em volume baixo
const SEM_SOM = true; // true = site sem nenhum som
const VOLUME = 0.28; // volume geral (igual ao Amigo Oculto)
// multiplicador por som, para todos soarem parecidos (o tambor um pouco mais alto)
const AJUSTE = {
  tambor: 1.3,
  revelar: 1.92,
  zerou: 1.3,
  fase: 1.08,
  desistiu: 0.57,
  hl3: 0.55,
  valve: 1.07,
};
const audios = {};
function som(nome, mult = 1) {
  if (SEM_SOM) return null; // sons desligados
  const volume = Math.min(1, VOLUME * (AJUSTE[nome] || 1) * mult);
  try {
    let a = audios[nome];
    if (!a) {
      a = audios[nome] = new Audio(`audio/${nome}.mp3`);
      a.preload = "auto";
    }
    a.currentTime = 0;
    a.volume = volume;
    const p = a.play();
    if (p) p.catch(() => {});
    return a;
  } catch {
    return null;
  }
}

// Som da comemoração (audio/comemoracao.mp3). Se não tocar, usa a fanfarra.
let somComemoracao = null;
function prepararSom() {
  if (somComemoracao) return;
  try {
    somComemoracao = new Audio("audio/comemoracao.mp3");
    somComemoracao.preload = "auto";
    somComemoracao.volume = VOLUME;
  } catch {
    somComemoracao = null;
  }
}

function tocarSom() {
  if (SEM_SOM) return;
  if (!somComemoracao) prepararSom();
  if (!somComemoracao) return tocarFanfarra();
  somComemoracao.currentTime = 0;
  const p = somComemoracao.play();
  if (p && p.catch) p.catch(() => tocarFanfarra());
}

function comemorar() {
  tocarSom();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) soltarConfete();
  mostrarParabens();
}

function tocarFanfarra() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const geral = ctx.createGain();
    geral.gain.value = 0.09;
    geral.connect(ctx.destination);

    // [frequência, início (s), duração (s)]
    const notas = [
      [523.25, 0.0, 0.14], // Dó
      [659.25, 0.14, 0.14], // Mi
      [783.99, 0.28, 0.14], // Sol
      [1046.5, 0.42, 0.5], // Dó agudo
      [783.99, 0.42, 0.5],
      [659.25, 0.42, 0.5],
      [1318.5, 0.95, 0.7], // Mi agudo (final)
      [1046.5, 0.95, 0.7],
      [783.99, 0.95, 0.7],
    ];
    const t0 = ctx.currentTime + 0.05;
    for (const [f, ini, dur] of notas) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = f;
      env.gain.setValueAtTime(0, t0 + ini);
      env.gain.linearRampToValueAtTime(0.5, t0 + ini + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t0 + ini + dur);
      osc.connect(env).connect(geral);
      osc.start(t0 + ini);
      osc.stop(t0 + ini + dur + 0.05);
    }
    setTimeout(() => ctx.close(), 2500);
  } catch {
    /* sem som, tudo bem */
  }
}

function soltarConfete() {
  const cv = document.createElement("canvas");
  cv.className = "confete";
  document.body.append(cv);
  const ctx = cv.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = innerWidth;
  const H = innerHeight;
  cv.width = W * dpr;
  cv.height = H * dpr;
  ctx.scale(dpr, dpr);

  const cores = [
    "#e8b44c",
    "#f6d58a",
    "#ffffff",
    "#5865f2",
    "#4aa0b8",
    "#c98a4a",
  ];
  const pecas = Array.from({ length: 220 }, (_, i) => {
    const lado = i % 2 ? 1 : -1; // metade sai de cada canto de baixo
    return {
      x: lado > 0 ? -10 : W + 10,
      y: H * 0.75,
      vx: lado * (4 + Math.random() * 9),
      vy: -(9 + Math.random() * 11),
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 10,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      cor: cores[i % cores.length],
    };
  });

  const inicio = performance.now();
  (function quadro(agora) {
    const t = agora - inicio;
    ctx.clearRect(0, 0, W, H);
    for (const p of pecas) {
      p.vy += 0.28;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 3200) / 800);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.cor;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
      ctx.restore();
    }
    if (t < 4000) requestAnimationFrame(quadro);
    else cv.remove();
  })(inicio);
}

function mostrarParabens() {
  const antigo = $(".parabens");
  if (antigo) antigo.remove();

  const fundo = el("div", "parabens");
  const card = el("div", "parabens-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "parabens-titulo");

  const trofeu = el("div", "parabens-trofeu");
  trofeu.innerHTML =
    '<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path fill="currentColor" d="M18 2H6v2H2v3a5 5 0 0 0 4.6 5 6 6 0 0 0 4.4 3.9V19H7v3h10v-3h-4v-3.1a6 6 0 0 0 4.4-3.9A5 5 0 0 0 22 7V4h-4V2ZM4 7V6h2v3.8A3 3 0 0 1 4 7Zm16 0a3 3 0 0 1-2 2.8V6h2v1Z"/></svg>';
  const titulo = el("h2", null, "Votos completos!");
  titulo.id = "parabens-titulo";
  const texto = el(
    "p",
    null,
    `Você votou nas ${CATS.length} categorias.` +
      (prazo() ? ` Dá para mudar qualquer voto até ${textoPrazo()}.` : ""),
  );

  const acoes = el("div", "parabens-acoes");
  const todas = link(urlHome(), "botao", "Ver minhas escolhas");
  const fechar = el("button", "ghost", "Fechar");
  fechar.type = "button";
  const ev = linkEvento("botao discord-link", "Link do evento");
  acoes.append(todas);
  if (ev) acoes.append(ev);
  acoes.append(fechar);
  card.append(trofeu, titulo, texto, acoes);
  fundo.append(card);
  document.body.append(fundo);

  const sair = () => {
    fundo.remove();
    document.removeEventListener("keydown", esc);
  };
  const esc = (e) => {
    if (e.key === "Escape") sair();
  };
  fechar.onclick = sair;
  todas.addEventListener("click", sair);
  fundo.addEventListener("click", (e) => {
    if (e.target === fundo) sair();
  });
  document.addEventListener("keydown", esc);
  todas.focus();
}

async function salvarPerfil() {
  if (!session) return;
  const u = session.user;
  const p = {
    id: u.id,
    nick: nickDoDiscord(u),
    avatar: (u.user_metadata || {}).avatar_url || null,
    atualizado_em: new Date().toISOString(),
  };
  perfis[u.id] = p;
  const { error } = await sb.from("perfis").upsert(p);
  if (error) console.error(error);
}

let carregando = false;
let carregarDeNovo = false;
async function carregar() {
  if (carregando) {
    carregarDeNovo = true;
    return;
  }
  carregando = true;
  try {
    await carregarAgora();
  } finally {
    carregando = false;
    if (carregarDeNovo) {
      carregarDeNovo = false;
      carregar();
    }
  }
}
async function carregarAgora() {
  const [p, v] = await Promise.all([
    sb.from("perfis").select("id,nick,avatar"),
    sb.from("votos").select("user_id,categoria,indicado"),
  ]);
  if (p.error || v.error) {
    aviso(
      "Não deu para carregar os votos. Confira se o setup.sql foi rodado no Supabase.",
      true,
    );
    console.error(p.error || v.error);
    return;
  }
  aviso("");
  perfis = {};
  p.data.forEach((r) => (perfis[r.id] = r));
  votos = {};
  v.data.forEach((r) => {
    (votos[r.user_id] ||= {})[r.categoria] = r.indicado;
  });

  // Tabelas do painel (admin.sql). Se ainda não existirem, o site segue normal.
  const [c, w] = await Promise.all([
    sb
      .from("controle")
      .select("votacao_aberta,encerra_em")
      .eq("id", 1)
      .maybeSingle(),
    sb.from("vencedores").select("categoria,indicado"),
  ]);
  // BinGEx (bingo.sql). Se a tabela não existir ainda, a tela avisa.
  const bg = await sb
    .from("bingo")
    .select("id,texto,autor,status,posicao,marcada,oculta,contador,criado_em")
    .order("criado_em", { ascending: true });
  let bgDados = bg;
  // se o bingo.sql novo ainda não rodou (coluna nova faltando), carrega o básico
  if (bg.error && /oculta|contador|column/i.test(bg.error.message || ""))
    bgDados = await sb
      .from("bingo")
      .select("id,texto,autor,status,posicao,marcada,criado_em")
      .order("criado_em", { ascending: true });
  bingoOk = !bgDados.error;
  bingo = bgDados.error ? [] : bgDados.data || [];
  // casas ocultas: só o número da casa (o texto continua escondido)
  // itens ocultos: só o lugar deles (casa "?" e "Ocultado pelo admin"), sem o texto
  const oc = await sb.rpc("bingo_ocultas");
  const ocultos = oc.error || !oc.data ? [] : oc.data;
  bingoOcultas = new Set(
    ocultos.filter((o) => o.status === "aprovada").map((o) => o.posicao),
  );
  bingoRecOcultas = ocultos
    .filter((o) => o.status === "recusada")
    .map((o) => ({ ...o, misterio: true }));
  controle = !c.error && c.data ? c.data : null;
  const antes = vencedores;
  vencedores = {};
  if (!w.error && w.data)
    w.data.forEach((r) => (vencedores[r.categoria] = r.indicado));

  // Um vencedor novo chegou ao vivo (não na primeira carga, nem quando
  // vários aparecem juntos, como ao encerrar a votação)
  if (jaCarregou) {
    const novos = Object.keys(vencedores).filter(
      (k) => vencedores[k] !== antes[k],
    );
    if (novos.length === 1) anunciarVencedor(novos[0]);
  }
  jaCarregou = true;

  agendarFechamento();
  render();
}
let jaCarregou = false;
let bingo = [];
let bingoOk = true;
let bingoOcultas = new Set();
let bingoRecOcultas = [];

// Sair: encerra a sessão e recarrega a página do zero, para não sobrar nada
// da conta anterior na tela (painel do admin, lista de online, botões, timers)
let saindo = false;
async function sairDaConta(botao) {
  if (saindo) return;
  saindo = true;
  if (botao) {
    botao.disabled = true;
    botao.textContent = "Saindo…";
  }
  clearTimeout(timerOnline);
  try {
    const { error } = await sb.auth.signOut();
    // sem internet ou sessão já vencida: ao menos apaga a sessão deste navegador
    if (error) await sb.auth.signOut({ scope: "local" });
  } catch {
    try {
      await sb.auth.signOut({ scope: "local" });
    } catch {}
  }
  recarregarDepoisDeSair();
}
function recarregarDepoisDeSair() {
  // o Admin não faz sentido deslogado: volta para a página inicial
  const destino = location.pathname.endsWith("/admin")
    ? urlHome()
    : location.href;
  location.replace(destino);
}

async function verificarAdmin() {
  souAdmin = false;
  if (session) {
    const { data, error } = await sb
      .from("admins")
      .select("user_id")
      .eq("user_id", meuId())
      .maybeSingle();
    souAdmin = !error && !!data;
  }
  adminVerificado = true;
  render();
}

let recarga;
function agendarRecarga() {
  clearTimeout(recarga);
  recarga = setTimeout(carregar, 250);
}

// =====================================================================
//  PAINEL DO ADMIN (endereço .../admin, só para quem está na tabela admins)
// =====================================================================
let abaAdmin = "ranking";
let usuarioAberto = null;

const corAcerto = (p) => (p < 0.4 ? "verm" : p < 0.7 ? "amar" : "verd");
const nomeIndicado = (c, id) =>
  (c.indicados.find((n) => n.id === id) || {}).titulo || "—";

function placarAdmin() {
  const decididas = CATS.filter((c) => vencedores[c.id]);
  return Object.keys(perfis)
    .map((id) => {
      const v = votos[id] || {};
      return {
        id,
        p: perfis[id],
        ac: decididas.filter((c) => v[c.id] === vencedores[c.id]).length,
        tot: decididas.length,
        votou: CATS.filter((c) => v[c.id]).length,
      };
    })
    .sort(
      (a, b) =>
        b.ac - a.ac || b.votou - a.votou || a.p.nick.localeCompare(b.p.nick),
    );
}

function viewAdmin() {
  const sec = el("section", "admin");

  const cab = el("div", "adm-cab");
  const t = el("div");
  t.append(
    el("span", "adm-tag", "Só você vê esta página"),
    el("h1", null, "Admin"),
  );
  cab.append(t, link(urlHome(), "botao ghost", "← Voltar ao site"));

  const kpis = el("div", "kpis");
  const onlineBox = el("div", "online-box");
  const ctrl = el("div", "controle-box");

  const abas = el("div", "abas");
  abas.setAttribute("role", "tablist");
  const nomes = {
    ranking: "Ranking",
    vencedores: "Vencedores",
    participantes: "Participantes",
    pendentes: "Quem falta votar",
  };
  const paineis = {};
  for (const [k, rotulo] of Object.entries(nomes)) {
    const b = el("button", null, rotulo);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.dataset.aba = k;
    b.onclick = () => {
      abaAdmin = k;
      atualizarAdmin();
    };
    abas.append(b);
    paineis[k] = el("div", "painel");
  }

  sec.append(cab, onlineBox, kpis, ctrl, abas, ...Object.values(paineis));
  refs = { kpis, ctrl, abas, paineis, onlineBox };
  atualizarAdmin();
  acompanharOnline(onlineBox);
  return sec;
}

function atualizarAdmin() {
  if (!refs || !refs.paineis) return;
  const { kpis, ctrl, abas, paineis } = refs;
  const ids = Object.keys(perfis);
  const comp = ids.filter((id) =>
    CATS.every((c) => votos[id] && votos[id][c.id]),
  ).length;
  const total = ids.reduce(
    (s, id) => s + CATS.filter((c) => votos[id] && votos[id][c.id]).length,
    0,
  );
  const dec = CATS.filter((c) => vencedores[c.id]).length;

  kpis.replaceChildren(
    ...[
      [ids.length, "Participantes"],
      [`${comp}/${ids.length}`, "Votaram em tudo"],
      [total, "Votos no total"],
      [`${dec}/${CATS.length}`, "Vencedores definidos"],
    ].map(([v, l]) => {
      const d = el("div", "kpi");
      d.append(el("b", null, String(v)), el("span", null, l));
      return d;
    }),
  );

  renderControle(ctrl);

  abas
    .querySelectorAll("button")
    .forEach((b) =>
      b.setAttribute("aria-selected", String(b.dataset.aba === abaAdmin)),
    );
  for (const [k, p] of Object.entries(paineis)) p.hidden = k !== abaAdmin;
  ({
    ranking: painelRanking,
    vencedores: painelVencedores,
    participantes: painelParticipantes,
    pendentes: painelPendentes,
  })[abaAdmin](paineis[abaAdmin]);
}

// ---------- Encerrar / reabrir / prazo ----------
// Brasília não tem horário de verão: -03:00 fixo
function paraCampoData(d) {
  return d ? new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 16) : "";
}
function doCampoData(v) {
  return v ? new Date(v + ":00-03:00").toISOString() : null;
}

function renderControle(box) {
  box.replaceChildren();
  const p = prazo();
  const passou = p && agora() >= p.getTime();
  const aberta = votacaoAberta();

  const esq = el("div", "ctrl-status");
  esq.append(el("span", "adm-rotulo", "Votação"));
  const st = el(
    "b",
    aberta ? "ok" : "fechada",
    aberta
      ? p
        ? `Aberta até ${textoPrazo(p)}`
        : "Aberta, sem prazo"
      : !ligada()
        ? "Encerrada por você"
        : "Encerrada pelo prazo",
  );
  esq.append(st);
  if (!controle)
    esq.append(
      el(
        "small",
        "hint",
        "Rode o admin.sql no Supabase para estes botões funcionarem.",
      ),
    );

  const acoes = el("div", "ctrl-acoes");
  const botao = el("button", aberta ? "perigo" : "botao");
  botao.type = "button";
  if (aberta) {
    botao.textContent = "Encerrar votação agora";
    botao.onclick = () => {
      if (
        confirm(
          "Encerrar a votação agora? Ninguém vai conseguir votar até você reabrir.",
        )
      )
        salvarControle({ votacao_aberta: false });
    };
  } else {
    botao.textContent = passou ? "Reabrir sem prazo" : "Reabrir votação";
    botao.onclick = () =>
      salvarControle(
        passou
          ? { votacao_aberta: true, encerra_em: null }
          : { votacao_aberta: true },
      );
  }

  const campo = el("input");
  campo.type = "datetime-local";
  campo.id = "campo-prazo";
  campo.value = paraCampoData(p);
  const lbl = el("label", "adm-rotulo", "Prazo (Brasília)");
  lbl.htmlFor = "campo-prazo";
  const salvar = el("button", "ghost", "Salvar prazo");
  salvar.type = "button";
  salvar.onclick = () =>
    salvarControle({ encerra_em: doCampoData(campo.value) });
  const sem = el("button", "ghost", "Sem prazo");
  sem.type = "button";
  sem.onclick = () => salvarControle({ encerra_em: null });

  const prazoBox = el("div", "ctrl-prazo");
  prazoBox.append(lbl, campo, salvar, sem);
  acoes.append(botao);
  box.append(esq, acoes, prazoBox);
}

async function salvarControle(mudanca) {
  const antes = controle;
  controle = {
    ...(controle || {
      votacao_aberta: !!CFG.votacaoAberta,
      encerra_em: CFG.votacaoEncerra || null,
    }),
    ...mudanca,
  };
  render();
  const { error } = await sb.from("controle").update(mudanca).eq("id", 1);
  if (error) {
    controle = antes;
    render();
    toast("Não deu para salvar. Confira se o admin.sql foi rodado.");
    console.error(error);
    return;
  }
  agendarFechamento();
  toast("Salvo.");
}

// ---------- Abas ----------
function painelRanking(box, publico = false) {
  box.replaceChildren();
  const dec = CATS.filter((c) => vencedores[c.id]).length;
  box.append(el("h2", null, "Ranking de acertos"));
  box.append(
    el(
      "p",
      "sub",
      dec
        ? `Contando as ${dec} categorias que já têm vencedor.`
        : publico
          ? "O ranking começa assim que os vencedores forem anunciados."
          : "Defina os vencedores na aba Vencedores para o ranking começar.",
    ),
  );
  const leg = el("div", "legenda");
  [
    ["verm", "menos de 40%"],
    ["amar", "40% a 69%"],
    ["verd", "70% ou mais"],
  ].forEach(([c, t]) => {
    const sp = el("span");
    sp.append(el("i", c), t);
    leg.append(sp);
  });
  box.append(leg);

  const lista = el("div", "rank");
  let pos = 0;
  let ultimo = null;
  placarAdmin().forEach((r, i) => {
    if (r.ac !== ultimo) {
      pos = i + 1;
      ultimo = r.ac;
    }
    const pct = r.tot ? r.ac / r.tot : 0;
    const linha = el(
      "div",
      "rank-linha" +
        (pos === 1 && r.ac > 0 ? " top1" : "") +
        (r.id === meuId() ? " eu" : ""),
    );
    const barra = el("div", "barra-p");
    const fill = el("i", corAcerto(pct));
    fill.style.width = (pct * 100).toFixed(1) + "%";
    barra.append(fill);
    const pl = el("div", "placar");
    pl.append(
      el("b", null, `${r.ac}/${r.tot}`),
      el("small", null, `${Math.round(pct * 100)}% de acerto`),
    );
    linha.append(
      el("span", "pos", r.tot ? pos + "º" : "–"),
      avatar(r.p),
      el("span", "nick", r.p.nick),
      barra,
      pl,
    );
    lista.append(linha);
  });
  if (!lista.children.length)
    lista.append(el("p", "hint", "Ninguém entrou ainda."));
  box.append(lista);
}

function painelVencedores(box) {
  box.replaceChildren();
  box.append(el("h2", null, "Definir vencedores"));
  box.append(
    el(
      "p",
      "sub",
      "Clique no jogo que ganhou. Clique de novo para desfazer. O ranking atualiza na hora.",
    ),
  );
  const ids = Object.keys(perfis);
  const lista = el("div", "lista-venc");
  for (const c of CATS) {
    const art = el("article", "venc-cat");
    const h = el("header");
    h.append(
      el("b", null, c.nome),
      el(
        "span",
        "estado" + (vencedores[c.id] ? " ok" : ""),
        vencedores[c.id] ? "Vencedor definido" : "Aguardando",
      ),
    );
    const ops = el("div", "opcoes");
    for (const n of c.indicados) {
      const q = ids.filter(
        (id) => votos[id] && votos[id][c.id] === n.id,
      ).length;
      const ehV = vencedores[c.id] === n.id;
      const b = el("button", "op" + (ehV ? " venc" : ""));
      b.type = "button";
      const im = el("img");
      im.alt = "";
      im.loading = "lazy";
      const tent = tentativasImagem(n);
      im.onerror = () =>
        tent.length
          ? (im.src = tent.shift())
          : im.replaceWith(el("span", "ph"));
      im.src = tent.shift();
      const tx = el("span", "t");
      tx.append(
        el("b", null, n.titulo),
        el(
          "small",
          null,
          ehV ? "Vencedor" : `${q} ${q === 1 ? "voto" : "votos"}`,
        ),
      );
      b.append(im, tx);
      b.onclick = () => definirVencedor(c.id, n.id);
      ops.append(b);
    }
    art.append(h, ops);
    if (vencedores[c.id]) {
      const f = el("footer");
      const acertou = ids.filter(
        (id) => votos[id] && votos[id][c.id] === vencedores[c.id],
      );
      f.append(
        el("span", null, acertou.length ? "Acertaram:" : "Ninguém acertou"),
      );
      acertou.forEach((id) => f.append(avatar(perfis[id])));
      art.append(f);
    }
    lista.append(art);
  }
  box.append(lista);
}

async function definirVencedor(cat, nom) {
  const antes = vencedores[cat];
  const tirar = antes === nom;
  if (tirar) delete vencedores[cat];
  else vencedores[cat] = nom;
  render();
  const { error } = tirar
    ? await sb.from("vencedores").delete().eq("categoria", cat)
    : await sb.from("vencedores").upsert(
        {
          categoria: cat,
          indicado: nom,
          definido_em: new Date().toISOString(),
        },
        { onConflict: "categoria" },
      );
  if (error) {
    if (antes) vencedores[cat] = antes;
    else delete vencedores[cat];
    render();
    toast("Não deu para salvar o vencedor. Confira se o admin.sql foi rodado.");
    console.error(error);
    return;
  }
  if (!tirar) anunciarVencedor(cat);
}

function painelParticipantes(box) {
  box.replaceChildren();
  box.append(el("h2", null, "Participantes"));
  box.append(el("p", "sub", "Clique em um nome para ver os votos dele."));
  const wrap = el("div", "tabela-wrap");
  const t = el("table", "tabela");
  t.innerHTML =
    "<thead><tr><th>Usuário</th><th>Progresso</th><th>Acertos</th><th>Situação</th></tr></thead>";
  const tb = el("tbody");
  const P = Object.fromEntries(placarAdmin().map((r) => [r.id, r]));
  const ids = Object.keys(perfis).sort((a, b) =>
    perfis[a].nick.localeCompare(perfis[b].nick),
  );
  for (const id of ids) {
    const r = P[id];
    const tr = el("tr", "clicavel");
    tr.tabIndex = 0;
    const q = el("td");
    const qq = el("div", "quem2");
    qq.append(avatar(perfis[id]), el("span", null, perfis[id].nick));
    q.append(qq);
    const pr = el("td");
    const m = el("div", "mini");
    const b = el("div", "barra-p");
    const f = el("i", corAcerto(r.votou / CATS.length));
    f.style.width = (r.votou / CATS.length) * 100 + "%";
    b.append(f);
    m.append(b, el("span", null, `${r.votou}/${CATS.length}`));
    pr.append(m);
    const st = el("td");
    st.append(
      r.votou === CATS.length
        ? el("span", "pill verde", "Completo")
        : el("span", "pill falta", `Faltam ${CATS.length - r.votou}`),
    );
    tr.append(q, pr, el("td", null, r.tot ? `${r.ac}/${r.tot}` : "—"), st);
    const abrir = () => {
      usuarioAberto = usuarioAberto === id ? null : id;
      painelParticipantes(box);
    };
    tr.onclick = abrir;
    tr.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        abrir();
      }
    };
    tb.append(tr);
    if (usuarioAberto === id) {
      const d = el("tr", "det");
      const td = el("td");
      td.colSpan = 4;
      const g = el("div", "votos-user");
      for (const c of CATS) {
        const v = votos[id] && votos[id][c.id];
        const row = el("div");
        const cls = !v
          ? "n"
          : !vencedores[c.id]
            ? ""
            : v === vencedores[c.id]
              ? "c"
              : "e";
        row.append(
          el("span", null, c.nome),
          el(
            "span",
            cls,
            v
              ? nomeIndicado(c, v) +
                  (cls === "c" ? " ✓" : cls === "e" ? " ✗" : "")
              : "não votou",
          ),
        );
        g.append(row);
      }
      td.append(g);
      d.append(td);
      tb.append(d);
    }
  }
  t.append(tb);
  wrap.append(t);
  box.append(wrap);
}

function painelPendentes(box) {
  box.replaceChildren();
  box.append(el("h2", null, "Quem falta votar"));
  const ids = Object.keys(perfis);
  const g = el("div", "pend-cats");
  for (const c of CATS) {
    const falta = ids.filter((id) => !(votos[id] && votos[id][c.id]));
    const b = el("article", "pend-cat");
    const h = el("header");
    h.append(
      el("b", null, c.nome),
      el(
        "span",
        falta.length ? "pill falta" : "pill verde",
        falta.length ? `${falta.length} faltando` : "Todos votaram",
      ),
    );
    b.append(h);
    if (falta.length) {
      const l = el("div", "list");
      falta.forEach((id) => l.append(avatar(perfis[id])));
      b.append(l);
    }
    g.append(b);
  }
  box.append(g);
}

// =====================================================================
//  EASTER EGG: um ícone pequeno atravessa a tela de vez em quando.
//  Quem clicar ouve a intro da Valve.
// =====================================================================
const ICONE_EASTER =
  '<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="9" fill="#f47a20"/><rect x="2" y="2" width="36" height="36" rx="9" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"/><text x="17" y="29" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="24" fill="#1a1205">λ</text><text x="30" y="17" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="12" fill="#1a1205">3</text></svg>';

function iniciarEasterEgg() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const proxima = (min, max) =>
    setTimeout(soltarEasterEgg, (min + Math.random() * (max - min)) * 1000);
  // primeira vez entre 40 s e 2 min; depois a cada 2 a 5 min
  proxima(40, 120);
  soltarEasterEgg.depois = () => proxima(120, 300);
}

function soltarEasterEgg() {
  const reagendar = () => soltarEasterEgg.depois && soltarEasterEgg.depois();
  if (
    document.hidden ||
    document.querySelector(".parabens, .easter, .easter-pop")
  )
    return reagendar();

  const b = el("button", "easter");
  b.type = "button";
  b.setAttribute("aria-label", "Segredo");
  b.innerHTML = ICONE_EASTER;
  document.body.append(b);

  const W = innerWidth;
  const H = innerHeight;
  const daEsquerda = Math.random() < 0.5;
  const x0 = daEsquerda ? -50 : W + 50;
  const x1 = daEsquerda ? W + 50 : -50;
  const y0 = H * (0.15 + Math.random() * 0.6);
  const y1 = H * (0.15 + Math.random() * 0.6);
  const onda = 30 + Math.random() * 60;
  const dur = 7000 + Math.random() * 4000;
  const giro = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 360);
  const ini = performance.now();
  let ativo = true;

  function quadro(agora) {
    if (!ativo) return;
    const t = Math.min(1, (agora - ini) / dur);
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI * 4) * onda;
    b.style.transform = `translate(${x}px, ${y}px) rotate(${(giro * (agora - ini)) / 1000}deg)`;
    if (t < 1) requestAnimationFrame(quadro);
    else {
      b.remove();
      reagendar();
    }
  }
  requestAnimationFrame(quadro);

  b.onclick = () => {
    if (!ativo) return;
    ativo = false;
    b.classList.add("pego");
    mostrarEasterPopup(som("valve"));
    setTimeout(() => {
      b.remove();
      reagendar();
    }, 900);
  };
}

// Imagens sorteadas no popup do easter egg
const EASTER_IMAGENS = [
  {
    src: "img/easter-1.gif",
    alt: "Gordon Freeman sendo atingido por uma seringa de esperança",
  },
  {
    src: "img/easter-2.webp",
    alt: "Coelho com relógio de bolso com o símbolo lambda",
  },
  { src: "img/easter-3.gif", alt: "Half Life 3 Confirmed" },
  {
    src: "img/easter-4.webp",
    alt: "Montagem do Gordon Freeman com o logo do 3",
  },
  {
    src: "img/easter-5.jpg",
    alt: "Lupa mostrando três dedos: Half-Life 3 confirmado",
  },
];
let ultimaEaster = -1;

// Popup de quem achou o easter egg
function mostrarEasterPopup(som) {
  const fundo = el("div", "easter-pop");
  const card = el("div", "easter-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "Você achou o segredo");

  const fechar = el("button", "easter-fechar");
  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar");
  fechar.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7l-1.4-1.4L9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>';

  // sorteia, sem repetir a última
  let i = Math.floor(Math.random() * EASTER_IMAGENS.length);
  if (i === ultimaEaster) i = (i + 1) % EASTER_IMAGENS.length;
  ultimaEaster = i;
  const img = el("img");
  img.src = EASTER_IMAGENS[i].src;
  img.alt = EASTER_IMAGENS[i].alt;

  card.append(
    fechar,
    img,
    el("p", null, "HL3 Confirmed! Agora ArthasEx é oficialmente de Jorge."),
  );
  fundo.append(card);
  document.body.append(fundo);

  const sair = () => {
    fundo.remove();
    document.removeEventListener("keydown", esc);
    if (som) som.pause();
  };
  const esc = (e) => {
    if (e.key === "Escape") sair();
  };
  fechar.onclick = sair;
  // clicar fora NÃO fecha (evita fechar sem querer de tanto clicar)
  document.addEventListener("keydown", esc);
  fechar.focus();
}

// =====================================================================
//  FAIXA VERMELHA (aparece em todo o site quando a votação encerra)
// =====================================================================
function renderFaixa() {
  const f = $("#faixa-encerrada");
  if (!f) return;
  const fechada = !!sb && !votacaoAberta();
  f.hidden = !fechada;
  if (fechada && !f.childElementCount) {
    const t = el("span", null, "Votações encerradas");
    f.append(t, link(urlResultados(), null, "Ver resultado →"));
    const ev = linkEvento(null, "Assista com a gente →");
    if (ev) f.append(ev);
  }
}

// =====================================================================
//  RESULTADOS (abre para todos só depois que a votação encerra)
// =====================================================================
function viewResultados() {
  const sec = el("section", "resultados");
  if (votacaoAberta()) {
    sec.append(el("h1", "cat-titulo", "Resultados"));
    const p = prazo();
    sec.append(
      el(
        "p",
        "cat-desc",
        "O ranking e os vencedores aparecem aqui assim que a votação encerrar" +
          (p ? `, em ${textoPrazo(p)}.` : "."),
      ),
    );
    sec.append(link(urlHome(), "botao", "Ir votar"));
    const relBox = caixaRelatorios();
    sec.append(relBox);
    refs = { relBox };
    return sec;
  }
  const cab = el("header", "cat-cab");
  cab.append(
    el("span", "eyebrow", "The Game Awards 2026 · DiEx Edition"),
    el("h1", "cat-titulo", "Resultados"),
  );
  const resumo = el("p", "cat-desc");
  cab.append(resumo);
  const ranking = el("div", "painel");
  const venc = el("div", "painel");
  const relBox = caixaRelatorios();
  sec.append(cab, relBox, ranking, venc);
  refs = { resumo, ranking, venc, relBox };
  atualizarResultados();
  return sec;
}

function atualizarResultados() {
  if (refs && refs.relBox) refs.relBox.atualizar();
  if (!refs || !refs.venc) return;
  const { resumo, ranking, venc } = refs;
  const dec = CATS.filter((c) => vencedores[c.id]);
  const eu = meuId();
  const meus = eu
    ? dec.filter((c) => votos[eu] && votos[eu][c.id] === vencedores[c.id])
        .length
    : 0;
  resumo.textContent = !dec.length
    ? "A votação encerrou. Os vencedores vão aparecendo aqui durante o evento, em tempo real."
    : `${dec.length} de ${CATS.length} vencedores anunciados.` +
      (eu ? ` Você acertou ${meus}.` : "");

  painelRanking(ranking, true);

  venc.replaceChildren(el("h2", null, "Vencedores"));
  const ids = Object.keys(perfis);
  const grade = el("div", "res-grade");
  for (const c of CATS) {
    const vId = vencedores[c.id];
    const n = vId && c.indicados.find((x) => x.id === vId);
    const card = el("article", "res-cat" + (n ? " ok" : ""));
    card.append(el("span", "res-nome", c.nome));
    if (n) {
      const linha = el("div", "res-venc");
      const im = el("img");
      im.alt = "";
      im.loading = "lazy";
      const tent = tentativasImagem(n);
      im.onerror = () =>
        tent.length
          ? (im.src = tent.shift())
          : im.replaceWith(el("span", "ph"));
      im.src = tent.shift();
      const tx = el("div");
      tx.append(
        el("small", null, "Vencedor"),
        el("b", null, n.titulo),
        el("span", "hint", n.sub || ""),
      );
      linha.append(im, tx);
      card.append(linha);
      const acertou = ids.filter((id) => votos[id] && votos[id][c.id] === vId);
      const rod = el("div", "res-rod");
      rod.append(
        el(
          "span",
          "hint",
          acertou.length ? `${acertou.length} acertaram` : "Ninguém acertou",
        ),
      );
      const av = el("div", "list");
      acertou.forEach((id) => av.append(avatar(perfis[id])));
      rod.append(av);
      card.append(rod);
      if (eu && votos[eu] && votos[eu][c.id]) {
        const certo = votos[eu][c.id] === vId;
        card.append(
          el(
            "span",
            "res-meu " + (certo ? "c" : "e"),
            `Seu voto: ${nomeIndicado(c, votos[eu][c.id])} ${certo ? "✓" : "✗"}`,
          ),
        );
      }
    } else {
      card.append(el("span", "res-espera", "Aguardando o anúncio"));
    }
    grade.append(card);
  }
  venc.append(grade);
}

// =====================================================================
//  "E O VENCEDOR É…": tambor, revelação com confete e acertou/errou
// =====================================================================
let anunciando = null;
// tempos iguais aos da revelação do Amigo Oculto
const ESPERA_REVELAR = 8400; // ms de suspense: acompanha o tambor.mp3 (~8,2 s)
const ESPERA_RESULTADO = 2700; // depois do "revelar.mp3" (~2,6 s), mostra se acertou
function anunciarVencedor(catId) {
  const c = CATS.find((x) => x.id === catId);
  const vId = vencedores[catId];
  const n = c && vId && c.indicados.find((x) => x.id === vId);
  if (!n) return;
  clearTimeout(anunciando);
  som("tambor");
  // o "e o vencedor é…" fica na tela durante todo o tambor
  toast(`🥁 ${c.nome}: e o vencedor é…`, false, ESPERA_REVELAR + 500);
  anunciando = setTimeout(() => {
    som("revelar");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      soltarConfete();
    toast(`🏆 ${n.titulo} venceu ${c.nome}!`, false, 4500);
    // quem votou nessa categoria descobre se acertou
    const meu = meuVoto(catId);
    if (!meu) return;
    anunciando = setTimeout(() => {
      if (meu === vId) {
        som("zerou");
        toast("Você acertou essa! ✓", false, 5000);
      } else {
        som("desistiu");
        toast(`Errou essa. Seu voto: ${nomeIndicado(c, meu)}`, true, 5000);
      }
    }, ESPERA_RESULTADO);
  }, ESPERA_REVELAR);
}

// Som quando a votação fecha com a página aberta (pelo prazo ou pelo painel)
let estavaAberta = null;
function conferirEncerramento() {
  if (!sb) return;
  const aberta = votacaoAberta();
  if (estavaAberta === true && !aberta) {
    som("fase");
    toast("Votações encerradas! Veja os resultados.");
  }
  estavaAberta = aberta;
}

// =====================================================================
//  EASTER EGG 2: 5 cliques no troféu do banner = chuva de memes
// =====================================================================
const MEMES = Array.from(
  { length: 9 },
  (_, i) => `img/carregando/${i + 1}.webp`,
);
let cliquesTrofeu = [];
function cliqueNoTrofeu() {
  const agora = Date.now();
  cliquesTrofeu = cliquesTrofeu.filter((t) => agora - t < 2500);
  cliquesTrofeu.push(agora);
  if (cliquesTrofeu.length >= 5) {
    cliquesTrofeu = [];
    chuvaDeMemes();
  }
}
function chuvaDeMemes() {
  if (document.querySelector(".chuva-memes")) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  som("revelar", 0.35);
  const box = el("div", "chuva-memes");
  box.setAttribute("aria-hidden", "true");
  const total = innerWidth < 600 ? 14 : 26;
  for (let i = 0; i < total; i++) {
    const im = el("img");
    im.src = MEMES[i % MEMES.length];
    im.alt = "";
    const tam = 70 + Math.random() * 90;
    im.style.width = tam + "px";
    im.style.left = Math.random() * 100 + "vw";
    im.style.animationDelay = Math.random() * 1.6 + "s";
    im.style.animationDuration = 2.6 + Math.random() * 1.8 + "s";
    im.style.setProperty(
      "--giro",
      (Math.random() < 0.5 ? -1 : 1) * (200 + Math.random() * 400) + "deg",
    );
    box.append(im);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6500);
}

// =====================================================================
//  QUEM ESTÁ ONLINE (tabela "online", só o admin lê — online.sql)
// =====================================================================
const ONLINE_INTERVALO = 30000; // cada pessoa avisa a cada 30 s
const ONLINE_JANELA = 75000; // some da lista 75 s depois do último aviso
let paginaAtual = "Página inicial";
let onlineDesligado = false; // tabela não existe ainda: para de tentar
let timerOnline;

async function avisarOnline() {
  clearTimeout(timerOnline);
  if (!sb || !session || onlineDesligado) return;
  if (!document.hidden) {
    const { error } = await sb
      .from("online")
      .upsert(
        { user_id: meuId(), pagina: paginaAtual },
        { onConflict: "user_id" },
      );
    if (error && /online|relation|schema cache/i.test(error.message || "")) {
      onlineDesligado = true;
      return;
    }
  }
  timerOnline = setTimeout(avisarOnline, ONLINE_INTERVALO);
}
// voltou para a aba: avisa na hora
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) avisarOnline();
});

// Na tela de Admin: atualiza a lista a cada 10 s enquanto ela estiver aberta
function acompanharOnline(box) {
  const tick = async () => {
    if (!box.isConnected) return;
    const desde = new Date(Date.now() - ONLINE_JANELA).toISOString();
    const { data, error } = await sb
      .from("online")
      .select("user_id,pagina,visto_em")
      .gte("visto_em", desde)
      .order("visto_em", { ascending: false });
    desenharOnline(box, error ? null : data || []);
    setTimeout(tick, 10000);
  };
  desenharOnline(box, []);
  setTimeout(tick, 0); // espera a tela de Admin entrar na página
}

function desenharOnline(box, lista) {
  box.replaceChildren();
  const cab = el("div", "online-cab");
  const ponto = el("span", "online-ponto");
  cab.append(
    ponto,
    el("b", null, "Online agora"),
    el("span", "hint", lista ? String(lista.length) : "—"),
  );
  box.append(cab);
  if (!lista) {
    box.append(
      el(
        "span",
        "hint",
        "Rode o online.sql no Supabase para ver quem está no site.",
      ),
    );
    return;
  }
  if (!lista.length) {
    box.append(el("span", "hint", "Ninguém logado no site agora."));
    return;
  }
  const fila = el("div", "online-lista");
  for (const r of lista) {
    const p = perfis[r.user_id] || { nick: "Alguém" };
    const item = el("div", "online-item");
    const av = avatar(p);
    av.classList.add("on");
    const tx = el("div");
    tx.append(el("b", null, p.nick), el("small", null, r.pagina || ""));
    item.append(av, tx);
    item.title = `${p.nick} · ${r.pagina}`;
    fila.append(item);
  }
  box.append(fila);
}

// =====================================================================
//  BinGEx: cartela da comunidade (bingo.sql)
//  - qualquer pessoa logada sugere (até a votação fechar)
//  - o admin aprova (entra na próxima casa livre) ou recusa (fica riscada)
//  - no dia do evento o admin marca as casas; linha/coluna/diagonal
//    completa ganha um risco, som e confete
// =====================================================================
// 25 casas, todas disponíveis (sem casa livre no centro)
const BINGO_CASAS = [...Array(25).keys()];
const BINGO_LINHAS = [
  ...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)),
  ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)),
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];
let bingoLinhasAntes = null;

function bingoGrade() {
  const g = Array(25).fill(null);
  for (const b of bingo)
    if (b.status === "aprovada" && b.posicao != null) g[b.posicao] = b;
  return g;
}
function bingoMarcada(g, i) {
  return !!(g[i] && g[i].marcada);
}
function bingoFechadas(g) {
  return BINGO_LINHAS.filter((L) => L.every((i) => bingoMarcada(g, i)));
}

function viewBingo() {
  const sec = el("section", "bingo");

  const cab = el("div", "bingo-cab");
  const tit = el("div");
  const logo = el("h1", "bingo-logo");
  logo.setAttribute("aria-label", "BinGEx");
  for (const l of "BinGEx") logo.append(el("span", null, l));
  tit.append(
    logo,
    el(
      "p",
      "bingo-sub",
      "A cartela da comunidade para a noite do TGA. Sugira o que você acha que vai acontecer; durante o evento o admin marca o que rolar.",
    ),
  );
  const placar = el("div", "bingo-placar");
  const nMarc = el("b", null, "0");
  const nLin = el("b", null, "0");
  const boxLin = el("div");
  const boxMarc = el("div");
  boxMarc.append(nMarc, el("span", null, "Aconteceram"));
  boxLin.append(nLin, el("span", null, "Linhas fechadas"));
  placar.append(boxMarc, boxLin);
  cab.append(tit, placar);

  const banner = el("div", "bingo-banner", "BINGO! 🎉 Linha fechada");
  banner.setAttribute("role", "status");
  const aviso = el("p", "notice err");
  aviso.hidden = true;

  const corpo = el("div", "bingo-corpo");
  const esq = el("div");
  const wrap = el("div", "cartela-wrap");
  const cartela = el("div", "cartela");
  const riscos = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  riscos.setAttribute("class", "riscos");
  riscos.setAttribute("viewBox", "0 0 100 100");
  riscos.setAttribute("preserveAspectRatio", "none");
  riscos.setAttribute("aria-hidden", "true");
  wrap.append(cartela, riscos);
  const legenda = el("p", "cartela-legenda");
  // admin: liga/desliga os botões −1/+1 em todas as casas (útil no celular)
  const modo = el("button", "ghost btn-modo", "🔢 Contadores");
  modo.type = "button";
  modo.hidden = true;
  let modoLigado = false;
  try {
    modoLigado = localStorage.getItem("diex-bingo-contador") === "1";
  } catch {}
  const aplicarModo = () => {
    cartela.classList.toggle("modo-contador", modoLigado);
    modo.setAttribute("aria-pressed", String(modoLigado));
    modo.textContent = modoLigado ? "✓ Contadores ligados" : "🔢 Contadores";
  };
  modo.onclick = () => {
    modoLigado = !modoLigado;
    try {
      localStorage.setItem("diex-bingo-contador", modoLigado ? "1" : "0");
    } catch {}
    aplicarModo();
  };
  aplicarModo();
  const relBingo = botoesBingo();
  esq.append(wrap, modo, legenda, relBingo);

  const dir = el("div", "sug");
  dir.append(el("h2", null, "Sugestões"));
  const form = el("form", "sug-form");
  const lbl = el("label", "vh", "Sua sugestão");
  lbl.htmlFor = "bingo-nova";
  const inp = el("input");
  inp.id = "bingo-nova";
  inp.maxLength = 60;
  inp.placeholder = "Ex.: Anunciam Half-Life 3";
  inp.autocomplete = "off";
  const enviar = el("button", "botao", "Sugerir");
  enviar.type = "submit";
  form.append(lbl, inp, enviar);
  form.onsubmit = (e) => {
    e.preventDefault();
    sugerirBingo(inp, enviar);
  };
  const formAviso = el("p", "hint");
  const subPend = el("p", "sug-sub");
  const pend = el("div", "sug-lista");
  const subRec = el("p", "sug-sub", "Recusadas");
  const rec = el("div", "sug-lista");
  dir.append(form, formAviso, subPend, pend, subRec, rec);
  corpo.append(esq, dir);

  sec.append(cab, banner, aviso, corpo);
  refs = {
    cartela,
    riscos,
    legenda,
    modo,
    relBingo,
    nMarc,
    nLin,
    boxLin,
    banner,
    aviso,
    form,
    formAviso,
    subPend,
    pend,
    subRec,
    rec,
  };
  bingoLinhasAntes = null;
  atualizarBingo();
  return sec;
}

function atualizarBingo() {
  if (!refs || !refs.cartela) return;
  const r = refs;
  const g = bingoGrade();
  const admin = souAdmin;

  r.aviso.hidden = bingoOk;
  r.aviso.textContent =
    "O BinGEx ainda não está ativo. Rode o bingo.sql no Supabase.";

  // cartela: só refaz a casa que mudou (sem piscar a cada atualização)
  r.cartela.classList.toggle("admin", admin);
  g.forEach((b, i) => {
    const autor = b
      ? (perfis[b.autor] && perfis[b.autor].nick) || "alguém"
      : "";
    const chave = b
      ? [
          b.id,
          b.texto,
          b.marcada,
          !!b.oculta,
          b.contador || 0,
          autor,
          admin,
        ].join("|")
      : bingoOcultas.has(i)
        ? "misterio"
        : "vazia";
    const atual = r.cartela.children[i];
    if (atual && atual.dataset.k === chave) return;
    const c = casaBingo(b, autor, admin, bingoOcultas.has(i));
    c.dataset.k = chave;
    if (atual) atual.replaceWith(c);
    else r.cartela.append(c);
  });

  // riscos das linhas fechadas
  const fechadas = bingoFechadas(g);
  const chaveRiscos = fechadas.map((L) => L.join("-")).join(",");
  const refazRiscos = r.riscos.dataset.k !== chaveRiscos;
  r.riscos.dataset.k = chaveRiscos;
  if (refazRiscos) r.riscos.replaceChildren();
  const cx = (i) => (i % 5) * 20 + 10;
  const cy = (i) => Math.floor(i / 5) * 20 + 10;
  const ext = (p, q) => p + (p - q) * 0.09;
  for (const L of refazRiscos ? fechadas : []) {
    const a = L[0];
    const z = L[4];
    for (const [cls, j] of [
      ["r1", 0],
      ["r2", 1.4],
      ["r2", -1.2],
    ]) {
      const ln = document.createElementNS("http://www.w3.org/2000/svg", "line");
      ln.setAttribute("x1", ext(cx(a), cx(z)) + j);
      ln.setAttribute("y1", ext(cy(a), cy(z)) - j * 0.6);
      ln.setAttribute("x2", ext(cx(z), cx(a)) - j * 0.4);
      ln.setAttribute("y2", ext(cy(z), cy(a)) + j);
      ln.setAttribute("class", cls);
      ln.setAttribute("vector-effect", "non-scaling-stroke");
      r.riscos.append(ln);
    }
  }
  const marcadas = g.filter((b) => b && b.marcada).length;
  r.nMarc.textContent = String(marcadas);
  r.nLin.textContent = String(fechadas.length);
  r.boxLin.classList.toggle("bingo-on", fechadas.length > 0);
  if (bingoLinhasAntes !== null && fechadas.length > bingoLinhasAntes) {
    r.banner.classList.remove("on");
    void r.banner.offsetWidth;
    r.banner.classList.add("on");
    som("revelar");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      soltarConfete();
  }
  if (fechadas.length === 0) r.banner.classList.remove("on");
  bingoLinhasAntes = fechadas.length;
  const ocupadas = g.filter((b) => b).length;
  if (r.modo) r.modo.hidden = !admin;
  if (r.relBingo) r.relBingo.atualizar();
  r.legenda.textContent = admin
    ? `Admin: clique numa casa para marcar ou desmarcar o que aconteceu. ↩ tira da cartela, 👁 oculta, −1/+1 contam quantas vezes aconteceu. ${ocupadas}/25 casas preenchidas.`
    : `Passe o mouse numa casa para ver quem sugeriu. ${ocupadas}/25 casas preenchidas.`;

  // formulário
  const aberta = votacaoAberta();
  const podeSugerir = bingoOk && !!session && (aberta || admin);
  r.form.hidden = !podeSugerir;
  r.formAviso.textContent = !bingoOk
    ? ""
    : !session
      ? "Entre com o Discord para sugerir."
      : !aberta && !admin
        ? "As sugestões fecharam junto com a votação."
        : "";
  r.formAviso.hidden = !r.formAviso.textContent;

  // pendentes e recusadas
  const pendentes = bingo.filter((b) => b.status === "pendente");
  const recusadas = bingo
    .filter((b) => b.status === "recusada")
    .concat(admin ? [] : bingoRecOcultas)
    .sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
  r.subPend.textContent = `Aguardando o admin (${pendentes.length})`;
  r.subRec.hidden = !recusadas.length;
  const nick = (b) => (perfis[b.autor] && perfis[b.autor].nick) || "";
  const chaveLista = (l) =>
    admin +
    "|" +
    l
      .map(
        (b) => b.id + nick(b) + (b.oculta ? "o" : "") + (b.misterio ? "?" : ""),
      )
      .join(",");
  if (r.pend.dataset.k !== chaveLista(pendentes)) {
    r.pend.dataset.k = chaveLista(pendentes);
    r.pend.replaceChildren(
      ...pendentes.map((b) => itemSugestao(b, admin, ocupadas)),
    );
    if (!pendentes.length)
      r.pend.append(el("p", "hint", "Nenhuma sugestão esperando."));
  }
  if (r.rec.dataset.k !== chaveLista(recusadas)) {
    r.rec.dataset.k = chaveLista(recusadas);
    r.rec.replaceChildren(
      ...recusadas.map((b) => itemSugestao(b, admin, ocupadas)),
    );
  }
}

function casaBingo(b, autor, admin, misterio) {
  if (!b && misterio) {
    const c = el("div", "casa misterio");
    c.append(el("span", null, "?"));
    c.title = "Surpresa: o admin escondeu esta casa";
    return c;
  }
  if (!b) {
    const c = el("div", "casa vazia");
    c.append(el("span", null, "aguardando sugestão"));
    return c;
  }
  const c = el(
    admin ? "button" : "div",
    "casa" + (b.marcada ? " marcada" : "") + (b.oculta ? " oculta" : ""),
  );
  c.title = `Sugerido por ${autor}`;
  c.append(el("span", null, b.texto));
  if (admin) {
    c.type = "button";
    c.setAttribute("aria-pressed", String(!!b.marcada));
    c.onclick = () => {
      // no modo contador, tocar na casa não marca (evita marcar sem querer)
      if (c.closest(".modo-contador")) return;
      bingoAtualizarItem(b, { marcada: !b.marcada });
    };
    const tirar = el("span", "casa-tirar", "↩");
    tirar.title = "Tirar da cartela (volta para as sugestões)";
    tirar.setAttribute("role", "button");
    tirar.onclick = (e) => {
      e.stopPropagation();
      bingoAtualizarItem(b, {
        status: "pendente",
        posicao: null,
        marcada: false,
      });
    };
    const olho = el("span", "casa-olho", b.oculta ? "🙈" : "👁");
    olho.title = b.oculta ? "Mostrar para todo mundo" : "Ocultar (só você vê)";
    olho.setAttribute("role", "button");
    olho.onclick = (e) => {
      e.stopPropagation();
      bingoAtualizarItem(b, { oculta: !b.oculta });
    };
    c.append(tirar, olho);
    // contador: -1 no canto inferior esquerdo, +1 no direito
    const conta = (delta) => (e) => {
      e.stopPropagation();
      const novo = Math.max(0, (b.contador || 0) + delta);
      if (novo !== (b.contador || 0)) bingoAtualizarItem(b, { contador: novo });
    };
    const menos = el("span", "casa-menos", "−1");
    menos.title = "Contador −1";
    menos.setAttribute("role", "button");
    menos.onclick = conta(-1);
    const mais = el("span", "casa-mais", "+1");
    mais.title = "Contador +1";
    mais.setAttribute("role", "button");
    mais.onclick = conta(1);
    c.append(menos, mais);
  }
  if (b.contador > 0) {
    const n = el(
      "span",
      "casa-cont" + (b.contador > 0 ? "" : " zero"),
      "×" + (b.contador || 0),
    );
    n.title = `Aconteceu ${b.contador || 0} ${b.contador === 1 ? "vez" : "vezes"}`;
    c.append(n);
  }
  return c;
}

function itemSugestao(b, admin, ocupadas) {
  if (b.misterio) {
    const it = el("div", "sug-item recusada misterio");
    const tx = el("div", "tx");
    tx.append(el("b", null, "Ocultado pelo admin"));
    it.append(tx, el("span", "selo-rec", "Não entra"));
    return it;
  }
  const rec = b.status === "recusada";
  const it = el(
    "div",
    "sug-item" + (rec ? " recusada" : "") + (b.oculta ? " oculta" : ""),
  );
  const tx = el("div", "tx");
  const autor = (perfis[b.autor] && perfis[b.autor].nick) || "alguém";
  tx.append(el("b", null, b.texto), el("small", null, "sugerido por " + autor));
  it.append(tx);
  if (b.oculta) it.append(el("span", "selo-oculta", "Oculta"));
  if (rec) it.append(el("span", "selo-rec", "Não entra"));
  if (admin) {
    const ac = el("div", "acoes");
    const ok = el("button", "btn-ok", "✓");
    ok.type = "button";
    ok.title = "Aprovar (vai para a cartela)";
    ok.setAttribute("aria-label", `Aprovar: ${b.texto}`);
    ok.onclick = () => {
      const livre = BINGO_CASAS.find((i) => !bingoGrade()[i]);
      if (livre === undefined)
        return toast("A cartela está cheia: tire uma casa com ↩ antes.", true);
      bingoAtualizarItem(b, {
        status: "aprovada",
        posicao: livre,
        marcada: false,
      });
    };
    ac.append(ok);
    if (!rec) {
      const no = el("button", "btn-nao", "✕");
      no.type = "button";
      no.title = "Recusar (fica riscada)";
      no.setAttribute("aria-label", `Recusar: ${b.texto}`);
      no.onclick = () =>
        bingoAtualizarItem(b, {
          status: "recusada",
          posicao: null,
          marcada: false,
        });
      ac.append(no);
    }
    const olho = el("button", "btn-olho", b.oculta ? "🙈" : "👁");
    olho.type = "button";
    olho.title = b.oculta ? "Mostrar para todo mundo" : "Ocultar (só você vê)";
    olho.setAttribute(
      "aria-label",
      (b.oculta ? "Mostrar: " : "Ocultar: ") + b.texto,
    );
    olho.onclick = () => bingoAtualizarItem(b, { oculta: !b.oculta });
    ac.append(olho);
    it.append(ac);
  }
  return it;
}

async function sugerirBingo(inp, botao) {
  const texto = inp.value.trim().replace(/\s+/g, " ");
  if (texto.length < 2) return toast("Escreva a sugestão.", true);
  botao.disabled = true;
  const { error } = await sb.from("bingo").insert({ texto });
  botao.disabled = false;
  if (error) {
    toast(
      /Limite/.test(error.message)
        ? "Você já tem 10 sugestões esperando o admin."
        : "Não deu para enviar. Tente de novo.",
      true,
    );
    console.error(error);
    return;
  }
  inp.value = "";
  toast("Sugestão enviada para o admin.");
  agendarRecarga();
}

async function bingoAtualizarItem(b, mudanca) {
  const antes = { ...b };
  Object.assign(b, mudanca);
  atualizarBingo();
  const { error } = await sb.from("bingo").update(mudanca).eq("id", b.id);
  if (error) {
    Object.assign(b, antes);
    atualizarBingo();
    const falta = /oculta|contador|schema cache|column/i.test(
      error.message || "",
    );
    toast(
      falta
        ? "Falta rodar o bingo.sql novo no Supabase."
        : "Não deu para salvar: " + (error.message || "tente de novo."),
      true,
    );
    console.error(error);
  }
}

// ---------------------------------------------------------------------
//  Início
// ---------------------------------------------------------------------
(async function iniciar() {
  configurarRodape();
  iniciarEasterEgg();
  render();

  const configurado =
    CFG.supabaseUrl &&
    !CFG.supabaseUrl.includes("SEU-PROJETO") &&
    CFG.supabaseAnonKey &&
    !CFG.supabaseAnonKey.includes("COLE");

  if (!configurado || !window.supabase) {
    aviso(
      !window.supabase
        ? "Não deu para carregar a biblioteca do Supabase. Verifique sua conexão."
        : "Preencha supabaseUrl e supabaseAnonKey no arquivo js/config.js.",
      true,
    );
    if (window.fimCarregamento) window.fimCarregamento();
    return;
  }

  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
  const { data } = await sb.auth.getSession();
  session = data.session;
  if (session) await salvarPerfil();
  render();
  verificarAdmin();
  avisarOnline();

  sb.auth.onAuthStateChange(async (evento, s) => {
    // saiu (por aqui, por outra aba ou porque a sessão venceu): recarrega limpo
    if (evento === "SIGNED_OUT" && session) {
      session = null;
      saindo = true;
      clearTimeout(timerOnline);
      setTimeout(recarregarDepoisDeSair, 0);
      return;
    }
    const mudou = (s && s.user.id) !== meuId();
    session = s;
    if (s && mudou) await salvarPerfil();
    if (mudou) verificarAdmin();
    render();
    if (mudou) avisarOnline();
  });

  await carregar();
  if (window.fimCarregamento) window.fimCarregamento();

  sb.channel("diex-votos")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "votos" },
      agendarRecarga,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "perfis" },
      agendarRecarga,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "controle" },
      agendarRecarga,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "vencedores" },
      agendarRecarga,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "bingo" },
      agendarRecarga,
    )
    .subscribe();
})();

// ---------------------------------------------------------------------
//  Versão nova publicada? (para ninguém precisar dar Ctrl+F5)
//  Lê o versao.json sem cache. Se mudou: com a aba em segundo plano,
//  recarrega sozinho; com a pessoa usando, mostra um aviso com botão.
// ---------------------------------------------------------------------
let versaoNova = null;
async function conferirAtualizacao() {
  if (versaoNova) return;
  try {
    const r = await fetch(`versao.json?t=${Date.now()}`, { cache: "no-store" });
    acertarRelogio(r);
    if (!r.ok) return;
    const { versao } = await r.json();
    const nova = String(versao || "").replace(/[^0-9a-z]/gi, "");
    // só conta como nova se for MAIOR que a desta página (nunca volta versão)
    if (!nova || nova <= VERSAO) return;
    // trava anti-loop: se já recarregou para esta versão e continua velha, não insiste
    let tentou = "";
    try {
      tentou = sessionStorage.getItem("diex-recarregou") || "";
    } catch {}
    if (tentou === nova) return;
    versaoNova = nova;
    if (document.hidden) return atualizarAgora();
    mostrarAvisoVersao();
  } catch {
    /* sem internet: tenta de novo depois */
  }
}
function atualizarAgora() {
  try {
    sessionStorage.setItem("diex-recarregou", versaoNova);
  } catch {}
  // o ?v= novo faz o navegador buscar a página nova, sem usar a guardada
  location.replace(`${location.pathname}?v=${versaoNova}${location.hash}`);
}
function mostrarAvisoVersao() {
  if ($("#aviso-versao")) return;
  const a = el("div", "aviso-versao");
  a.id = "aviso-versao";
  a.setAttribute("role", "status");
  const b = el("button", "botao", "Atualizar");
  b.type = "button";
  b.onclick = atualizarAgora;
  a.append(el("span", null, "✨ Saiu uma versão nova do site."), b);
  document.body.append(a);
}
// confere ao abrir, a cada 5 min e ao voltar para a aba
conferirAtualizacao();
setInterval(conferirAtualizacao, 5 * 60000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && versaoNova) atualizarAgora();
  else if (!document.hidden) conferirAtualizacao();
});
// Atualização ao vivo, em camadas (como no Amigo Oculto):
// 1) tempo real do Supabase; 2) a cada 45 s com a aba aberta;
// 3) ao voltar para a aba (o tempo real pode ter caído no segundo plano)
setInterval(() => {
  if (sb && !document.hidden) agendarRecarga();
}, 45000);
document.addEventListener("visibilitychange", () => {
  if (sb && !document.hidden) agendarRecarga();
});
window.addEventListener("focus", () => sb && agendarRecarga());

// tira o ?v= da barra de endereço depois de atualizar (link fica limpo)
if (/[?&]v=/.test(location.search))
  history.replaceState(history.state, "", location.pathname + location.hash);
