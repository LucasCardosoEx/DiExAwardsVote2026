// =====================================================================
//  RELATÓRIOS EM IMAGEM
//  • Votos de todos (um cartão por participante)
//  • Meus votos (só o cartão de quem está logado)
//  • Cartela do BinGEx
//  Tudo é desenhado num <canvas> e vira PNG para baixar ou postar no
//  Discord. Postar passa pelo banco (diex_postar_relatorio), que confere
//  quem pode postar e segura o spam.
//  Usa as variáveis do app.js (perfis, votos, vencedores, bingo...),
//  mas só quando um botão é clicado; por isso pode carregar antes dele.
// =====================================================================
const REL_BUCKET = "diex-relatorios";
const REL_CORES = [
  "#e8b44c",
  "#ff4f8b",
  "#5865f2",
  "#3ba55d",
  "#9b7bff",
  "#f47b2a",
  "#22b8cf",
  "#e05252",
  "#c06cf0",
  "#2fb59a",
];
const REL_FUNDO = "#0b0d12";
const REL_CARTAO = "#151924";
const REL_TEXTO = "#eef0f5";
const REL_APAGADO = "#8b92a5";
const REL_SITE = "lucascardosoex.github.io/DiExAwardsVote2026";

// medidas do cartão de votos
const RC_W = 860; // largura do cartão
const RC_CAB = 112; // faixa colorida do topo
const RC_LINHA = 56; // altura de cada categoria
// (carrega antes do app.js, então lê o número de categorias direto do config)
const RC_POR_COL = Math.ceil(window.DIEX_CONFIG.categorias.length / 2);
const RC_H = RC_CAB + 14 + RC_POR_COL * RC_LINHA + 16;
const REL_PAD = 48;
const REL_GAP = 26;

// ---------- utilidades de desenho ----------
const relImagens = new Map();
function relImagem(url) {
  if (!url) return Promise.resolve(null);
  if (!relImagens.has(url))
    relImagens.set(
      url,
      new Promise((ok) => {
        const i = new Image();
        i.crossOrigin = "anonymous";
        i.referrerPolicy = "no-referrer";
        i.onload = () => ok(i);
        i.onerror = () => ok(null);
        i.src = url;
      }),
    );
  return relImagens.get(url);
}
async function relCapa(n) {
  for (const u of tentativasImagem(n)) {
    const i = await relImagem(u);
    if (i) return i;
  }
  return null;
}
function relFontes() {
  return Promise.all([
    document.fonts.load('800 56px "Bodoni Moda"'),
    document.fonts.load('italic 800 56px "Bodoni Moda"'),
    document.fonts.load('700 14px "Inter"'),
    document.fonts.load('500 12px "Inter"'),
    document.fonts.load('600 16px "Inter"'),
  ]).catch(() => {});
}
function relCortar(ctx, texto, largura) {
  texto = String(texto || "");
  if (ctx.measureText(texto).width <= largura) return texto;
  let t = texto;
  while (t.length > 1 && ctx.measureText(t + "…").width > largura)
    t = t.slice(0, -1);
  return t + "…";
}
// quebra o texto em até maxLinhas linhas que cabem na largura
function relQuebrar(ctx, texto, largura, maxLinhas) {
  const palavras = String(texto || "").split(/\s+/);
  const linhas = [];
  let atual = "";
  for (const p of palavras) {
    const tenta = atual ? atual + " " + p : p;
    if (ctx.measureText(tenta).width <= largura) atual = tenta;
    else {
      if (atual) linhas.push(atual);
      atual = p;
    }
  }
  if (atual) linhas.push(atual);
  if (linhas.length > maxLinhas) {
    const resto = linhas.slice(maxLinhas - 1).join(" ");
    linhas.length = maxLinhas - 1;
    linhas.push(relCortar(ctx, resto, largura));
  }
  return linhas.map((l) => relCortar(ctx, l, largura));
}
function relRet(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function relCorDe(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return REL_CORES[h % REL_CORES.length];
}
function relHoje() {
  return new Date().toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
}
// celular (principalmente iPhone) não desenha canvas com mais de ~16 milhões
// de pixels: se passar, a imagem sai proporcionalmente menor
const REL_MAX_PIXELS = 16e6;
function relCanvas(w, h) {
  const c = document.createElement("canvas");
  const esc = Math.min(1, Math.sqrt(REL_MAX_PIXELS / (w * h)));
  c.width = Math.floor(w * esc);
  c.height = Math.floor(h * esc);
  const ctx = c.getContext("2d");
  ctx.scale(esc, esc);
  // fundo escuro com um brilho dourado no topo
  ctx.fillStyle = REL_FUNDO;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, -120, 40, w / 2, -120, w * 0.65);
  g.addColorStop(0, "rgba(232,180,76,.22)");
  g.addColorStop(1, "rgba(232,180,76,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  return { c, ctx };
}
function relBlob(c, tipo = "image/png") {
  return new Promise((ok, erro) => {
    try {
      c.toBlob(
        (b) => (b ? ok(b) : erro(new Error("sem imagem"))),
        tipo,
        tipo === "image/jpeg" ? 0.9 : undefined,
      );
    } catch (e) {
      erro(e); // canvas "sujo" (foto do Discord sem permissão)
    }
  });
}

// título "The Game Awards DiEx Edition" com o ícone, que encolhe para caber
async function relTopo(ctx, w, subtitulo) {
  const icone = await relImagem("img/icone-180.png");
  const x0 = REL_PAD;
  if (icone) {
    ctx.save();
    relRet(ctx, x0, 56, 78, 78, 16);
    ctx.clip();
    ctx.drawImage(icone, x0, 56, 78, 78);
    ctx.restore();
  }
  const tx = x0 + (icone ? 100 : 0);
  const max = w - tx - REL_PAD;
  const partes = [
    ["The Game Awards ", REL_TEXTO, ""],
    ["DiEx", "#e8b44c", "italic "],
    [" Edition", REL_TEXTO, ""],
  ];
  let tam = 56;
  const medir = () =>
    partes.reduce((s, [t, , it]) => {
      ctx.font = `${it}800 ${tam}px "Bodoni Moda", Georgia, serif`;
      return s + ctx.measureText(t).width;
    }, 0);
  while (medir() > max && tam > 26) tam -= 2;
  let x = tx;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  for (const [t, cor, it] of partes) {
    ctx.font = `${it}800 ${tam}px "Bodoni Moda", Georgia, serif`;
    ctx.fillStyle = cor;
    ctx.fillText(t, x, 56 + 22 + tam * 0.6);
    x += ctx.measureText(t).width;
  }
  ctx.font = '500 19px "Inter", sans-serif';
  ctx.fillStyle = "#9aa1b2";
  ctx.fillText(relCortar(ctx, subtitulo, max), tx, 56 + 22 + tam * 0.6 + 34);
}

function relRodape(ctx, w, h, legenda) {
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  let x = REL_PAD;
  const y1 = h - 62;
  ctx.font = '600 16px "Inter", sans-serif';
  for (const [simbolo, cor, texto] of legenda) {
    if (simbolo) {
      ctx.fillStyle = cor;
      ctx.font = '800 17px "Inter", sans-serif';
      ctx.fillText(simbolo, x, y1);
      x += ctx.measureText(simbolo).width + 7;
    }
    ctx.fillStyle = REL_APAGADO;
    ctx.font = '500 16px "Inter", sans-serif';
    ctx.fillText(texto, x, y1);
    x += ctx.measureText(texto).width + 22;
  }
  ctx.font = '500 15px "Inter", sans-serif';
  ctx.fillStyle = "#6b7286";
  ctx.fillText(`${REL_SITE} · gerado em ${relHoje()}`, REL_PAD, h - 32);
}

// ---------- votos ----------
function relParticipantes() {
  const dec = CATS.filter((c) => vencedores[c.id]);
  return Object.keys(votos)
    .filter((id) => perfis[id] && CATS.some((c) => votos[id][c.id]))
    .map((id) => ({
      id,
      p: perfis[id],
      nv: CATS.filter((c) => votos[id][c.id]).length,
      ac: dec.filter((c) => votos[id][c.id] === vencedores[c.id]).length,
      dec: dec.length,
    }))
    .sort(
      (a, b) =>
        (dec.length ? b.ac - a.ac : 0) ||
        (a.p.nick || "").localeCompare(b.p.nick || "", "pt-BR"),
    );
}

async function relCartao(ctx, x, y, pes, comFoto) {
  const cor = relCorDe(pes.id);
  // sombra
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.5)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  relRet(ctx, x, y, RC_W, RC_H, 18);
  ctx.fillStyle = REL_CARTAO;
  ctx.fill();
  ctx.restore();

  ctx.save();
  relRet(ctx, x, y, RC_W, RC_H, 18);
  ctx.clip();
  ctx.fillStyle = REL_CARTAO;
  ctx.fillRect(x, y, RC_W, RC_H);
  // faixa colorida
  const g = ctx.createLinearGradient(x, 0, x + RC_W, 0);
  g.addColorStop(0, cor);
  g.addColorStop(1, cor + "55");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, RC_W, RC_CAB);

  // avatar
  const ar = 31,
    ax = x + 20 + ar,
    ay = y + RC_CAB / 2;
  ctx.beginPath();
  ctx.arc(ax, ay, ar + 4, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,.22)";
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.clip();
  const url = comFoto && pes.p.avatar;
  const foto = url
    ? await relImagem(url + (url.includes("?") ? "&" : "?") + "size=128")
    : null;
  if (foto) ctx.drawImage(foto, ax - ar, ay - ar, ar * 2, ar * 2);
  else {
    ctx.fillStyle = REL_FUNDO;
    ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
    ctx.fillStyle = "#fff";
    ctx.font = '800 28px "Bodoni Moda", Georgia, serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((pes.p.nick || "?")[0].toUpperCase(), ax, ay + 1);
  }
  ctx.restore();

  // nick e selos
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = '800 30px "Bodoni Moda", Georgia, serif';
  ctx.fillStyle = "#fff";
  ctx.fillText(relCortar(ctx, pes.p.nick || "?", RC_W - 140), x + 102, y + 50);
  const selos = [[`${pes.nv}/${CATS.length} votos`, "rgba(0,0,0,.45)", "#fff"]];
  if (pes.dec)
    selos.push([`${pes.ac}/${pes.dec} acertos`, REL_FUNDO, "#e8b44c"]);
  let sx = x + 102;
  ctx.font = '700 14px "Inter", sans-serif';
  for (const [t, fundo, frente] of selos) {
    const w = ctx.measureText(t).width + 20;
    relRet(ctx, sx, y + 64, w, 26, 13);
    ctx.fillStyle = fundo;
    ctx.fill();
    ctx.fillStyle = frente;
    ctx.textBaseline = "middle";
    ctx.fillText(t, sx + 10, y + 77.5);
    sx += w + 8;
  }

  // categorias em duas colunas
  const colW = (RC_W - 32 - 14) / 2;
  const capas = await Promise.all(
    CATS.map((c) => {
      const n = c.indicados.find((i) => i.id === votos[pes.id][c.id]);
      return n ? relCapa(n) : null;
    }),
  );
  CATS.forEach((c, i) => {
    const col = Math.floor(i / RC_POR_COL);
    const lin = i % RC_POR_COL;
    const lx = x + 16 + col * (colW + 14);
    const ly = y + RC_CAB + 14 + lin * RC_LINHA;
    const vId = votos[pes.id][c.id];
    const n = vId && c.indicados.find((k) => k.id === vId);
    const venc = vencedores[c.id];
    const st = !vId || !venc ? "" : vId === venc ? "ok" : "no";
    if (st === "ok") {
      relRet(ctx, lx, ly + 2, colW, RC_LINHA - 6, 8);
      ctx.fillStyle = "rgba(59,165,93,.16)";
      ctx.fill();
    }
    // capinha
    relRet(ctx, lx + 6, ly + 6, 30, 40, 4);
    ctx.fillStyle = "#252a38";
    ctx.fill();
    if (capas[i]) {
      ctx.save();
      relRet(ctx, lx + 6, ly + 6, 30, 40, 4);
      ctx.clip();
      const im = capas[i];
      const esc = Math.max(30 / im.width, 40 / im.height);
      const w = im.width * esc,
        h = im.height * esc;
      ctx.drawImage(im, lx + 6 + (30 - w) / 2, ly + 6 + (40 - h) / 2, w, h);
      ctx.restore();
    }
    const tx = lx + 46,
      tw = colW - 46 - 26;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = '500 12px "Inter", sans-serif';
    ctx.fillStyle = REL_APAGADO;
    ctx.fillText(relCortar(ctx, c.nome, tw), tx, ly + 22);
    ctx.font = '700 15px "Inter", sans-serif';
    ctx.fillStyle = !n ? "#5b6274" : st === "no" ? "#c4c8d3" : REL_TEXTO;
    ctx.fillText(relCortar(ctx, n ? n.titulo : "—", tw), tx, ly + 41);
    if (st) {
      ctx.font = '900 17px "Inter", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = st === "ok" ? "#57d47e" : "#ff6b6b";
      ctx.fillText(st === "ok" ? "✓" : "✗", lx + colW - 13, ly + 33);
    }
  });
  ctx.restore();
}

const REL_LEGENDA_VOTOS = [
  ["✓", "#57d47e", "acertou"],
  ["✗", "#ff6b6b", "errou"],
  ["—", "#c4c8d3", "não votou"],
  ["", "", "sem marca: vencedor ainda não anunciado"],
];

async function relVotos(soId, comFoto) {
  await relFontes();
  let lista = relParticipantes();
  if (soId) lista = lista.filter((p) => p.id === soId);
  if (!lista.length) throw new Error("sem votos");
  const cols = soId ? 1 : Math.min(2, lista.length);
  const linhas = Math.ceil(lista.length / cols);
  const W = REL_PAD * 2 + cols * RC_W + (cols - 1) * REL_GAP;
  const topoCartoes = 190;
  const H = topoCartoes + linhas * RC_H + (linhas - 1) * REL_GAP + 110;
  const { c, ctx } = relCanvas(W, H);
  const dec = CATS.filter((k) => vencedores[k.id]).length;
  const sub = soId
    ? `Os votos de ${lista[0].p.nick}` +
      (dec ? ` · ${dec} de ${CATS.length} categorias anunciadas` : "")
    : `Os votos de cada participante · ` +
      (dec
        ? `${dec} de ${CATS.length} categorias anunciadas`
        : `${lista.length} participantes`);
  await relTopo(ctx, W, sub);
  for (let i = 0; i < lista.length; i++) {
    const col = i % cols,
      lin = Math.floor(i / cols);
    // a última linha com um cartão só fica centralizada
    const sozinho = cols > 1 && lin === linhas - 1 && lista.length % cols === 1;
    const x = sozinho ? (W - RC_W) / 2 : REL_PAD + col * (RC_W + REL_GAP);
    const y = topoCartoes + lin * (RC_H + REL_GAP);
    await relCartao(ctx, x, y, lista[i], comFoto);
  }
  relRodape(ctx, W, H, REL_LEGENDA_VOTOS);
  ctx.getImageData(0, 0, 1, 1); // erro aqui = foto do Discord sem permissão
  return c;
}

// ---------- BinGEx ----------
async function relBingo() {
  await relFontes();
  const g = bingoGrade();
  const fechadas = bingoFechadas(g);
  const marcadas = g.filter((b) => b && b.marcada).length;
  const T = 168; // tamanho da casa
  const LADO = T * 5;
  const W = LADO + REL_PAD * 2 + 80;
  const topoCartela = 250;
  const H = topoCartela + LADO + 130;
  const { c, ctx } = relCanvas(W, H);

  // logo colorido
  const letras = [
    ["B", "#4a7bd6"],
    ["i", "#e5534b"],
    ["n", "#3fb950"],
    ["G", REL_TEXTO],
    ["E", "#9b7bff"],
    ["x", "#ff5fc8"],
  ];
  ctx.font = '900 96px "Bodoni Moda", Georgia, serif';
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const larg = letras.reduce((s, [l]) => s + ctx.measureText(l).width, 0);
  let lx = (W - larg) / 2;
  for (const [l, cor] of letras) {
    ctx.fillStyle = cor;
    ctx.fillText(l, lx, 140);
    lx += ctx.measureText(l).width;
  }
  ctx.textAlign = "center";
  ctx.font = '600 20px "Inter", sans-serif';
  ctx.fillStyle = "#9aa1b2";
  ctx.fillText("The Game Awards DiEx Edition", W / 2, 180);
  ctx.font = '700 22px "Inter", sans-serif';
  ctx.fillStyle = "#e8b44c";
  ctx.fillText(
    `${marcadas} de 25 casas aconteceram · ${fechadas.length} ${
      fechadas.length === 1 ? "linha fechada" : "linhas fechadas"
    }`,
    W / 2,
    214,
  );

  // cartela
  const x0 = (W - LADO) / 2,
    y0 = topoCartela;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.5)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  relRet(ctx, x0 - 4, y0 - 4, LADO + 8, LADO + 8, 26);
  ctx.fillStyle = "#e8b44c";
  ctx.fill();
  ctx.restore();
  ctx.save();
  relRet(ctx, x0, y0, LADO, LADO, 22);
  ctx.clip();
  ctx.fillStyle = "#f7f3e8";
  ctx.fillRect(x0, y0, LADO, LADO);
  for (let i = 0; i < 25; i++) {
    const cx = x0 + (i % 5) * T,
      cy = y0 + Math.floor(i / 5) * T;
    const b = g[i];
    const oculta = (b && b.oculta) || (!b && bingoOcultas.has(i));
    if (oculta) {
      // listrado + "?" (o texto oculto nunca vai para a imagem)
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx, cy, T, T);
      ctx.clip();
      ctx.fillStyle = "#f7f1e1";
      ctx.fillRect(cx, cy, T, T);
      ctx.strokeStyle = "#efe6cc";
      ctx.lineWidth = 8;
      for (let k = -T; k < T * 2; k += 16) {
        ctx.beginPath();
        ctx.moveTo(cx + k, cy);
        ctx.lineTo(cx + k - T, cy + T);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = "#b48a2c";
      ctx.font = '800 64px "Inter", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", cx + T / 2, cy + T / 2 + 2);
    } else if (!b) {
      ctx.fillStyle = "#a99f86";
      ctx.font = 'italic 500 17px "Inter", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("aguardando", cx + T / 2, cy + T / 2 - 11);
      ctx.fillText("sugestão", cx + T / 2, cy + T / 2 + 11);
    } else {
      if (b.marcada) {
        ctx.fillStyle = "#f3e3b8";
        ctx.fillRect(cx, cy, T, T);
      }
      ctx.fillStyle = "#1d1a14";
      ctx.font = '700 19px "Inter", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const linhas = relQuebrar(ctx, b.texto, T - 22, 4);
      const alt = 24;
      const iniY = cy + T / 2 - ((linhas.length - 1) * alt) / 2 - 6;
      linhas.forEach((l, k) => ctx.fillText(l, cx + T / 2, iniY + k * alt));
    }
    if (b && !oculta && b.marcada) {
      ctx.save();
      ctx.translate(cx + T - 30, cy + T - 30);
      ctx.rotate(-0.1);
      ctx.fillStyle = "#ff4f8b";
      ctx.font = '900 40px "Inter", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("✕", 0, 0);
      ctx.restore();
    }
    if (b && !oculta && b.contador > 0) {
      const t = "×" + b.contador;
      ctx.font = '800 15px "Inter", sans-serif';
      const w = ctx.measureText(t).width + 16;
      relRet(ctx, cx + (T - w) / 2, cy + T - 30, w, 22, 11);
      ctx.fillStyle = "#e8b44c";
      ctx.fill();
      ctx.fillStyle = "#1d1a14";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t, cx + T / 2, cy + T - 19);
    }
  }
  // grade
  ctx.strokeStyle = "#d8cfb8";
  ctx.lineWidth = 1.5;
  for (let k = 1; k < 5; k++) {
    ctx.beginPath();
    ctx.moveTo(x0 + k * T, y0);
    ctx.lineTo(x0 + k * T, y0 + LADO);
    ctx.moveTo(x0, y0 + k * T);
    ctx.lineTo(x0 + LADO, y0 + k * T);
    ctx.stroke();
  }
  // linhas fechadas riscadas
  ctx.strokeStyle = "rgba(229,38,45,.85)";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const L of fechadas) {
    const ini = L[0],
      fim = L[L.length - 1];
    const p = (i) => [
      x0 + (i % 5) * T + T / 2,
      y0 + Math.floor(i / 5) * T + T / 2,
    ];
    const [ax, ay] = p(ini),
      [bx, by] = p(fim);
    const dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy),
      ext = T * 0.32;
    ctx.beginPath();
    ctx.moveTo(ax - (dx / len) * ext, ay - (dy / len) * ext);
    ctx.lineTo(bx + (dx / len) * ext, by + (dy / len) * ext);
    ctx.stroke();
  }
  ctx.restore();

  relRodape(ctx, W, H, [
    ["✕", "#ff4f8b", "aconteceu"],
    ["×N", "#e8b44c", "vezes que aconteceu"],
    ["?", "#b48a2c", "casa surpresa"],
  ]);
  return c;
}

// ---------- baixar e postar ----------
async function relGerar(tipo) {
  const id = tipo === "votos" ? meuId() : null;
  if (tipo === "bingo") return relBingo();
  try {
    return await relVotos(id, true);
  } catch (e) {
    if (e && e.message === "sem votos") throw e;
    // se alguma foto do Discord bloquear o desenho, gera sem as fotos
    return relVotos(id, false);
  }
}

function relNomeArquivo(tipo) {
  if (tipo === "bingo") return "bingex-diex.png";
  if (tipo === "geral") return "diex-awards-votos.png";
  const p = perfis[meuId()];
  const nick = ((p && p.nick) || "meus").replace(/[^\w.-]+/g, "-");
  return `diex-awards-votos-${nick}.png`;
}

async function relBaixar(tipo, botao) {
  const texto = botao.textContent;
  botao.disabled = true;
  botao.textContent = "Gerando…";
  try {
    const blob = await relBlob(await relGerar(tipo));
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url;
    a.download = relNomeArquivo(tipo);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    console.error(e);
    toast(
      e && e.message === "sem votos"
        ? "Ainda não tem votos para colocar no relatório."
        : "Não deu para gerar a imagem.",
      true,
    );
  }
  botao.disabled = false;
  botao.textContent = texto;
}

let relPostando = false;
async function relPostar(tipo, botao) {
  if (!session) return toast("Entre com o Discord para postar.", true);
  if (relPostando) return;
  // confirmação no próprio botão: o primeiro clique pede, o segundo posta
  if (botao.dataset.confirmar !== "1") {
    botao.dataset.textoOriginal = botao.textContent;
    botao.dataset.confirmar = "1";
    botao.textContent = "Clique de novo para postar";
    botao.classList.add("confirmar");
    clearTimeout(botao._timer);
    botao._timer = setTimeout(() => {
      botao.dataset.confirmar = "";
      botao.textContent = botao.dataset.textoOriginal;
      botao.classList.remove("confirmar");
    }, 4000);
    return;
  }
  clearTimeout(botao._timer);
  const texto = botao.dataset.textoOriginal;
  botao.dataset.confirmar = "";
  botao.classList.remove("confirmar");
  relPostando = true;
  botao.disabled = true;
  botao.textContent = "Postando…";
  try {
    // para o Discord vai em JPEG: bem mais leve que PNG (o de todos passa de 5 MB)
    const blob = await relBlob(await relGerar(tipo), "image/jpeg");
    const caminho = `${meuId()}/${tipo}-${Date.now()}.jpg`;
    const up = await sb.storage.from(REL_BUCKET).upload(caminho, blob, {
      contentType: "image/jpeg",
      cacheControl: "31536000",
      upsert: false,
    });
    if (up.error) throw up.error;
    const { data, error } = await sb.rpc("diex_postar_relatorio", {
      p_tipo: tipo,
      p_caminho: caminho,
    });
    if (error) throw error;
    toast(data || "Postado no Discord! 📣");
  } catch (e) {
    console.error(e);
    const msg = (e && e.message) || "";
    toast(
      /bucket|not found|function|schema cache|row-level|policy/i.test(msg)
        ? "Postar no Discord ainda não está liberado (falta rodar o discord.sql novo)."
        : msg === "sem votos"
          ? "Vote em pelo menos uma categoria antes de postar."
          : msg || "Não deu para postar no Discord.",
      true,
    );
  }
  relPostando = false;
  botao.disabled = false;
  botao.textContent = texto;
}

// ---------- botões ----------
function relBotao(texto, classe, fn) {
  const b = el("button", classe, texto);
  b.type = "button";
  b.onclick = () => fn(b);
  return b;
}

// caixa de relatórios da página de Resultados
// (os botões aparecem/somem conforme o login e o admin, sem redesenhar)
function caixaRelatorios() {
  const box = el("div", "painel rel-box");
  box.append(el("h2", null, "Relatórios em imagem"));
  box.append(
    el(
      "p",
      "hint",
      "Baixe a imagem com os votos para guardar ou mandar para a galera.",
    ),
  );
  const linha = el("div", "rel-botoes");
  const bMeus = relBotao("📥 Baixar meus votos", "botao", (b) =>
    relBaixar("votos", b),
  );
  const bPostarMeus = relBotao(
    "📣 Postar meus votos no Discord",
    "ghost discord",
    (b) => relPostar("votos", b),
  );
  const bTodos = relBotao("📥 Baixar votos de todos", "ghost", (b) =>
    relBaixar("geral", b),
  );
  const bPostarTodos = relBotao(
    "📣 Postar votos de todos (admin)",
    "ghost discord",
    (b) => relPostar("geral", b),
  );
  linha.append(bMeus, bPostarMeus, bTodos, bPostarTodos);
  const regra = el(
    "p",
    "hint rel-regra",
    "Para não virar spam: cada pessoa pode postar uma vez a cada 10 minutos e até 3 vezes por dia.",
  );
  box.append(linha, regra);
  box.atualizar = () => {
    const temMeus = !!(session && votos[meuId()] && totalVotados());
    bMeus.hidden = bPostarMeus.hidden = regra.hidden = !temMeus;
    bTodos.className = temMeus ? "ghost" : "botao";
    bTodos.hidden = !relParticipantes().length;
    bPostarTodos.hidden = !souAdmin || bTodos.hidden;
    box.hidden = bMeus.hidden && bTodos.hidden;
  };
  box.atualizar();
  return box;
}

// botões da cartela do BinGEx
function botoesBingo() {
  const linha = el("div", "rel-botoes rel-bingo");
  const bPostar = relBotao(
    "📣 Postar cartela no Discord",
    "ghost discord",
    (b) => relPostar("bingo", b),
  );
  linha.append(
    relBotao("📥 Baixar cartela (imagem)", "ghost", (b) =>
      relBaixar("bingo", b),
    ),
    bPostar,
  );
  linha.atualizar = () => (bPostar.hidden = !souAdmin);
  linha.atualizar();
  return linha;
}
