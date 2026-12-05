// =====================================================================
//  Extras (easter eggs que vieram do Amigo Oculto, com o tema do Awards)
//  - digitar "hl3" fora de um campo de texto: λ gigante
//  - no celular: 3 toques no "DiEx Edition" do banner: λ gigante
//  - 3 toques no ícone do topo: Valve Time™
//  - ↑↑↓↓←→←→BA: chuva de pés de cabra
// =====================================================================
(function () {
  "use strict";

  function bilhete(icone, titulo, texto) {
    const b = document.createElement("div");
    b.className = "bilhete";
    const i = document.createElement("div");
    i.className = "bilhete-icone";
    i.textContent = icone;
    const h = document.createElement("b");
    h.textContent = titulo;
    const p = document.createElement("span");
    p.textContent = texto;
    b.append(i, h, p);
    b.onclick = () => b.remove();
    document.body.append(b);
    setTimeout(() => b.classList.add("some"), 4200);
    setTimeout(() => b.remove(), 4800);
  }

  // --- λ ---------------------------------------------------------------
  function lambda() {
    if (document.querySelector(".lambda")) return;
    som("hl3");
    const l = document.createElement("div");
    l.className = "lambda";
    l.textContent = "λ";
    document.body.append(l);
    setTimeout(() => l.remove(), 2600);
    const ano = new Date().getFullYear();
    bilhete(
      "λ",
      "Half-Life 3 confirmado",
      `… como indicado ao DiEx Awards de ${Math.ceil((ano + 1) / 10) * 10 + 3}.`,
    );
  }

  let buffer = "";
  document.addEventListener("keydown", (e) => {
    const alvo = e.target;
    if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return;
    // o Firefox abre a busca rápida ao digitar letras fora de um campo:
    // segura só as teclas usadas aqui para ela não roubar a sequência
    if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[hl3ba]$/i.test(e.key || ""))
      e.preventDefault();
    buffer = (buffer + (e.key || "").toLowerCase()).slice(-12);
    if (buffer.endsWith("hl3")) lambda();
    konami(e.key);
  });

  // no celular: 3 toques seguidos no "DiEx Edition" do banner
  let toquesEd = [];
  document.addEventListener("click", (e) => {
    const t = e.target && e.target.closest && e.target.closest(".hero h1 em");
    if (!t) return;
    const agora = Date.now();
    toquesEd = toquesEd.filter((x) => agora - x < 900).concat(agora);
    if (toquesEd.length >= 3) {
      toquesEd = [];
      lambda();
    }
  });

  // --- Valve Time: 3 toques no ícone do topo ------------------------------
  let toquesIc = [];
  document.addEventListener(
    "click",
    (e) => {
      const ic =
        e.target && e.target.closest && e.target.closest(".marca-icone");
      if (!ic) return;
      const agora = Date.now();
      toquesIc = toquesIc.filter((x) => agora - x < 900).concat(agora);
      if (toquesIc.length < 3) return;
      toquesIc = [];
      e.preventDefault();
      e.stopPropagation();
      ic.classList.remove("gira");
      void ic.offsetWidth;
      ic.classList.add("gira");
      const aberta = votacaoAberta();
      const faltam = CATS.filter((c) => !vencedores[c.id]).length;
      bilhete(
        "🎩",
        "Valve Time™",
        aberta
          ? "Os resultados saem em breve™."
          : faltam
            ? "Os vencedores saem em breve™."
            : "O próximo DiEx Awards sai em breve™.",
      );
    },
    true,
  );

  // --- ↑↑↓↓←→←→BA: chuva de pés de cabra ---------------------------------
  const SEQ = [
    "arrowup",
    "arrowup",
    "arrowdown",
    "arrowdown",
    "arrowleft",
    "arrowright",
    "arrowleft",
    "arrowright",
    "b",
    "a",
  ];
  let pos = 0;
  function konami(tecla) {
    const k = (tecla || "").toLowerCase();
    pos = k === SEQ[pos] ? pos + 1 : k === SEQ[0] ? 1 : 0;
    if (pos < SEQ.length) return;
    pos = 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    som("hl3");
    const box = document.createElement("div");
    box.className = "chuva-cabra";
    for (let i = 0; i < 40; i++) {
      const c = document.createElement("i");
      c.style.left = Math.random() * 100 + "vw";
      c.style.animationDelay = Math.random() * 0.8 + "s";
      c.style.animationDuration = 1.8 + Math.random() * 1.4 + "s";
      c.style.setProperty("--giro", Math.random() * 900 - 450 + "deg");
      c.style.setProperty("--x", Math.random() * 20 - 10 + "vw");
      box.append(c);
    }
    document.body.append(box);
    setTimeout(() => box.remove(), 4200);
    bilhete(
      "🔧",
      "Rise and shine",
      votacaoAberta() ? "…e vá votar." : "…e vá conferir os resultados.",
    );
  }
})();
