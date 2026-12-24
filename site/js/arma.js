/* Arma tu pizza: catálogo, reglas y precio; la pizza ilustrada y el arrastre de ingredientes. */
"use strict";

/* =================================================================
   ARMA TU PIZZA
   Las casillas (input) son la única fuente de verdad del precio y del pedido.
   Las piezas dibujadas dependen de ellas: varias piezas de un ingrediente cuestan lo mismo.
================================================================= */
(() => {
  const B = D.builder;
  let size = "32";
  const chosen = new Map(); // name -> true, en el orden en que se eligió
  const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  // el mismo ingrediente se escribe distinto según el tamaño (Champiñón / Champiñones, Tocino / Panceta)
  const same = s => { const n = plain(s).replace(/(es|s)$/, ""); return n === "panceta" ? "tocino" : n; };
  const isChosen = name => [...chosen.keys()].some(k => same(k) === same(name));
  const sizesFs = $("#armaSizes"), groupsWrap = $("#armaGroups"), avisoEl = $("#armaAviso"), resetBtn = $("#armaReset");
  const art = k => `assets/arma/${k}.webp`;

  /* dibujo de cada ingrediente: [archivo, ancho respecto de la pizza, piezas al elegirlo, máximo de piezas].
     El orden es el de las capas: lo plano y fundido abajo; hojas, queso rallado y salsas encima. */
  const ARTE = {
    mozzarella: ["mozzarella", .15, 6, 12], roquefort: ["roquefort", .12, 6, 12], "salsa italiana": ["salsa", .15, 5, 10],
    "carne molida": ["carne", .13, 8, 16], "jamon ahumado": ["jamon", .16, 6, 12], prosciutto: ["prosciutto", .22, 5, 10],
    salmon: ["salmon", .17, 5, 10], salame: ["salame", .16, 6, 12], pepperoni: ["pepperoni", .145, 8, 16],
    choricillo: ["choricillo", .11, 8, 16], tocino: ["tocino", .19, 6, 12], pollo: ["pollo", .15, 6, 12],
    atun: ["atun", .14, 6, 12], choritos: ["choritos", .13, 6, 12], "camaron ecuatoriano": ["camaron", .135, 7, 14],
    anchoas: ["anchoas", .2, 4, 8], berenjena: ["berenjena", .17, 5, 10], "zapallo italiano": ["zapallo", .14, 6, 12],
    champinon: ["champinon", .13, 7, 14], cebolla: ["cebolla", .14, 6, 12], pimientos: ["pimientos", .13, 7, 14],
    tomate: ["tomate", .16, 6, 12], palmitos: ["palmitos", .12, 6, 12], esparragos: ["esparragos", .25, 5, 10],
    huevo: ["huevo", .3, 1, 3], pina: ["pina", .12, 7, 14], choclo: ["choclo", .11, 8, 16], aceitunas: ["aceitunas", .075, 9, 18],
    alcaparras: ["alcaparras", .08, 8, 16], nueces: ["nueces", .095, 7, 14], parmesano: ["parmesano", .14, 7, 14],
    rucula: ["rucula", .15, 7, 14], albahaca: ["albahaca", .14, 5, 10], crema: ["crema", .22, 4, 8], pesto: ["pesto", .2, 4, 8]
  };
  const ART = new Map(), KEYS = Object.values(ARTE).map(a => a[0]);
  Object.entries(ARTE).forEach(([n, [k, w, n0, max]]) => ART.set(same(n), { k, w, n0, max, z: 10 + KEYS.indexOf(k) }));
  const artOf = name => ART.get(same(name));
  const infoOf = k => [...ART.values()].find(a => a.k === k);

  const isBase = g => g.name === "Base";
  const isFixed = g => isBase(g) || g.name === "Doble masa";         // siempre a la vista; el resto va en pestañas
  const groupOf = i => B[size].groups[+i.closest(".agroup").dataset.g];
  // marcados en el orden del catálogo, que es el orden en que se escriben en el pedido
  const picked = () => $$("input:checked", groupsWrap).sort((a, b) => a.name.slice(1) - b.name.slice(1));
  const inputOf = k => $(`.ficha[data-k="${k}"] input`, groupsWrap);
  const HINT = matchMedia("(pointer: coarse)").matches
    ? "Toca un ingrediente, o mantenlo presionado para arrastrarlo."
    : "Toca un ingrediente o arrástralo a la pizza.";
  let avisoT;
  function aviso(msg) {
    clearTimeout(avisoT); avisoEl.textContent = msg || HINT; avisoEl.classList.toggle("is-msg", !!msg);
    if (msg) avisoT = setTimeout(aviso, 6000);
  }
  function setPick(input, on) { // marca o desmarca por la misma vía que un clic
    if (!input || input.disabled || input.checked === on) return;
    input.checked = on; input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /* ---- catálogo ---- */
  sizesFs.insertAdjacentHTML("beforeend", ["25", "32", "38"].map(s => `<label><input type="radio" name="asize" value="${s}" ${s === size ? "checked" : ""}><span class="sz"><b>${s} cm</b><span>${SIZE_NAME[s]}</span><em><small>desde</small> ${fmt(B[s].price)}</em></span></label>`).join(""));
  let tab = "";
  function ficha(o, attrs) {
    const a = artOf(o.name), n = escapeHTML(o.name);
    return `<div class="ficha" data-k="${a ? a.k : ""}"><label><input type="checkbox" ${attrs}>
      <span class="ficha__c">${a ? `<img src="${art(a.k)}" alt="" draggable="false" decoding="async">` : ""}</span>
      <span class="ficha__n">${n}</span>${o.price ? `<span class="ficha__p">+${fmt(o.price)}</span>` : ""}</label>
      ${a ? `<div class="ficha__q" role="group" aria-label="Piezas de ${n}"><button type="button" data-q="-1" aria-label="Quitar una pieza de ${n}">−</button><span></span><button type="button" data-q="1" aria-label="Agregar una pieza de ${n}">+</button></div>` : ""}</div>`;
  }
  function chip(o, attrs, radio) {
    const thumb = radio ? (plain(o.name).startsWith("crema") ? "salsa-crema" : "salsa-tomate") : "masa-doble";
    return `<label class="chip"><input type="${radio ? "radio" : "checkbox"}" ${attrs}><span><img src="${art(thumb)}" alt="" draggable="false" decoding="async">${escapeHTML(o.name)}${o.price ? ` <i>+${fmt(o.price)}</i>` : ""}</span></label>`;
  }
  function renderGroups() {
    const cfg = B[size], before = [...chosen.keys()];
    const tabs = cfg.groups.filter(g => !isFixed(g));
    if (!tabs.some(g => g.name === tab)) tab = (tabs.find(g => tab && g.name.startsWith(tab)) || tabs[0]).name;
    const field = (g, gi) => {
      const rule = isBase(g) ? "Elige una" : g.max && g.max > 1 ? `Hasta ${g.max}` : g.name === "Doble masa" ? "Opcional" : "Sin límite";
      const opts = g.options.map(o => {
        const attrs = `name="g${gi}" value="${escapeHTML(o.name)}" data-price="${o.price}" ${isChosen(o.name) || (isBase(g) && !hasBase(g) && o === g.options[0]) ? "checked" : ""}`;
        return isFixed(g) ? chip(o, attrs, isBase(g)) : ficha(o, attrs);
      }).join("");
      return `<fieldset class="agroup" data-g="${gi}"><legend>${escapeHTML(g.name)} <small${rule === "Sin límite" ? ' class="libre"' : ""}>${rule}${g.note && PEDIDOS ? `. ${escapeHTML(g.note)}` : ""}</small></legend><div class="${isFixed(g) ? "chips" : "fichas"}">${opts}</div><p class="agroup__msg" aria-live="polite"></p></fieldset>`;
    };
    const each = (test, fn) => cfg.groups.map((g, gi) => (test(g) ? fn(g, gi) : "")).join("");
    groupsWrap.innerHTML = `<div class="arma__fijos">${each(isFixed, field)}</div>
      <div class="arma__ing"><div class="arma__tabs" role="tablist" aria-label="Categorías de ingredientes">${each(g => !isFixed(g), (g, gi) => `<button type="button" role="tab" id="armaTab${gi}" aria-controls="armaPanel${gi}" data-tab="${escapeHTML(g.name)}">${escapeHTML(g.name)} <b hidden></b></button>`)}</div>
      ${each(g => !isFixed(g), (g, gi) => `<div role="tabpanel" id="armaPanel${gi}" aria-labelledby="armaTab${gi}" data-panel="${escapeHTML(g.name)}">${field(g, gi)}</div>`)}</div>`;
    showTab(tab);
    // un tamaño puede admitir menos ingredientes por categoría que el anterior: quedan los primeros elegidos
    const orden = i => before.findIndex(k => same(k) === same(i.value));
    $$(".agroup", groupsWrap).forEach(fs => {
      const g = cfg.groups[+fs.dataset.g]; if (!g.max || isBase(g)) return;
      $$("input:checked", fs).sort((a, b) => orden(a) - orden(b)).slice(g.max).forEach(i => { i.checked = false; });
    });
    // sync chosen with what exists in this size
    const now = $$("input:checked", groupsWrap).sort((a, b) => orden(a) - orden(b)).map(i => i.value);
    const lost = before.filter(k => !now.some(v => same(v) === same(k)));
    chosen.clear(); now.forEach(v => chosen.set(v, true));
    aviso(lost.length ? `En ${size} cm se ${lost.length === 1 ? "quitó" : "quitaron"}: ${lost.join(", ")}.` : "");
    enforce(); total(); pz.sync();
  }
  function hasBase(g) { return g.options.some(o => isChosen(o.name)); }
  function enforce() {
    const cfg = B[size];
    $$(".agroup", groupsWrap).forEach(fs => {
      const g = cfg.groups[+fs.dataset.g];
      if (!g.max || isBase(g)) return;
      const boxes = $$("input", fs), n = boxes.filter(b => b.checked).length;
      boxes.forEach(b => { b.disabled = !b.checked && n >= g.max; });
      fs.querySelector(".agroup__msg").textContent = n >= g.max && g.max > 1 ? `Llegaste al máximo de ${g.max} en ${g.name.toLowerCase()} para este tamaño.` : "";
    });
  }
  const totalState = { v: B[size].price };
  function total() {
    const on = picked(), extras = on.filter(i => !isBase(groupOf(i))), n = extras.length;
    const sum = on.reduce((a, i) => a + +i.dataset.price, B[size].price);
    gsap.to(totalState, { v: sum, duration: dur(0.5), ease: "power2.out", overwrite: true, onUpdate: () => { $("#armaTotal").textContent = fmt(Math.round(totalState.v / 10) * 10); } });
    $("#armaSummary").textContent = `${SIZE_NAME[size]} de ${size} cm${n ? ` con ${n} ${n === 1 ? "agregado" : "agregados"}` : ""}`;
    $("#armaLista").textContent = $("#armaLista").title = on.map(i => i.value).join(", ");
    resetBtn.disabled = !n && !!on[0] && on[0].value === B[size].groups.find(isBase).options[0].name;
    $$("[data-tab]", groupsWrap).forEach(b => {
      const c = extras.filter(i => groupOf(i).name === b.dataset.tab).length, badge = $("b", b);
      badge.hidden = !c; badge.textContent = c;
    });
    return sum;
  }

  /* ---- pestañas de categorías ---- */
  function showTab(name, focus) {
    if (tab !== name) unselect();
    tab = name;
    $$("[data-tab]", groupsWrap).forEach(b => {
      const on = b.dataset.tab === name;
      b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
      if (on && focus) { b.focus({ preventScroll: true }); }
      if (on) { const l = b.parentElement; l.scrollTo({ left: b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2, behavior: focus && !RM ? "smooth" : "auto" }); }
    });
    $$("[data-panel]", groupsWrap).forEach(p => { p.hidden = p.dataset.panel !== name; });
  }
  groupsWrap.addEventListener("keydown", e => {
    if (!e.target.matches("[data-tab]")) return;
    const all = $$("[data-tab]", groupsWrap), i = all.indexOf(e.target);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); showTab(all[mod(to, all.length)].dataset.tab, true);
  });

  /* ---- la pizza: masa, salsa y queso en capas; encima, piezas sueltas ---- */
  const stage = $("#armaStage"), pizza = $("#armaPizza"), xBtn = $("#armaX");
  const BORDE = 0.36;           // radio útil de la salsa, en anchos de pizza
  const pz = (() => {
    const lift = $("#armaLift"), tops = $("#armaTops"), relleno = $("#armaRelleno");
    const DOBLE = 0.9;          // la doble masa tiene el borde más ancho: salsa, queso y piezas ocupan menos
    const L = n => $(`.alayer[data-layer="${n}"]`, pizza);
    const SCALE = { "25": 0.74, "32": 0.87, "38": 1 };
    const CLIP0 = "circle(0% at 50% 50%)", CLIP1 = "circle(60% at 50% 50%)";
    const pieces = new Map();   // archivo -> [{ x, y, r, s, el }]; x e y en anchos de pizza, desde el centro
    let built = false, asked = false, front = 100, drop = null, cur = { base: "tomate", dbl: false, keys: new Set() };
    gsap.set(pizza, { scale: SCALE[size] });

    function wanted() {
      const w = { base: "tomate", dbl: false, keys: new Set() };
      $$("input:checked", groupsWrap).forEach(i => {
        const g = groupOf(i);
        if (isBase(g)) { if (plain(i.value).startsWith("crema")) w.base = "crema"; return; }
        if (g.name === "Doble masa") { w.dbl = true; return; }
        const a = artOf(i.value); if (a) w.keys.add(a.k);
      });
      return w;
    }
    const sauce = b => L("salsa-" + b), dough = d => L(d ? "masa-doble" : "masa");
    const box = () => relleno.getBoundingClientRect();
    function toLocal(cx, cy) { const b = box(); return { x: (cx - b.left) / b.width - 0.5, y: (cy - b.top) / b.height - 0.5 }; }
    function fit(p, w) { // deja la pieza dentro del borde
      const max = BORDE - w * 0.38, d = Math.hypot(p.x, p.y);
      return d > max ? { x: p.x * max / d, y: p.y * max / d } : p;
    }
    // de varios puntos al azar, el más alejado de las demás piezas; las del mismo ingrediente pesan más
    function spot(k, w) {
      const own = pieces.get(k) || [], rest = [...pieces].filter(([q]) => q !== k).flatMap(([, l]) => l);
      let best = null, score = -1;
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, d = (BORDE - w * 0.38) * Math.sqrt(Math.random()), p = { x: d * Math.cos(a), y: d * Math.sin(a) };
        let s = 1;
        own.forEach(q => { s = Math.min(s, Math.hypot(p.x - q.x, p.y - q.y) * 0.55); });
        rest.forEach(q => { s = Math.min(s, Math.hypot(p.x - q.x, p.y - q.y)); });
        if (s > score) { score = s; best = p; }
      }
      return best;
    }
    const place = q => { q.el.style.left = (q.x + 0.5) * 100 + "%"; q.el.style.top = (q.y + 0.5) * 100 + "%"; };
    function make(k, at) {
      const a = infoOf(k), img = el("img", "pieza");
      img.alt = ""; img.draggable = false; img.src = art(k); img.dataset.k = k; img.style.width = a.w * 100 + "%";
      const q = { ...(at ? fit(at, a.w) : spot(k, a.w)), r: Math.random() * 360, s: 0.9 + Math.random() * 0.2, el: img };
      img.style.zIndex = at ? ++front : a.z;
      gsap.set(img, { xPercent: -50, yPercent: -50, rotation: q.r, scale: q.s });
      place(q); tops.append(img); img._q = q;
      if (!pieces.has(k)) pieces.set(k, []);
      pieces.get(k).push(q); return q;
    }
    function land(k = 1) { // la masa recibe el peso: se aplasta apenas y vuelve
      return gsap.timeline().to(lift, { scale: 1 - 0.012 * k, duration: 0.09, ease: "power1.out" }).to(lift, { scale: 1, duration: 0.5, ease: "elastic.out(1,0.45)" });
    }
    function fly(q, from, delay) { // de la ficha a la pizza, con un arco y un giro
      if (RM) return;
      const b = box(), k = b.width / relleno.offsetWidth;
      const dx = from ? (from.x - b.left - (q.x + 0.5) * b.width) / k : 0, dy = from ? (from.y - b.top - (q.y + 0.5) * b.height) / k : -60;
      q.el.style.pointerEvents = "none"; // en vuelo pasa sobre las fichas: no debe recibir el toque
      gsap.timeline({ delay, onComplete: () => { q.el.style.pointerEvents = ""; } })
        .fromTo(q.el, { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0)
        .fromTo(q.el, { x: dx }, { x: 0, duration: 0.55, ease: "power2.out" }, 0)
        .fromTo(q.el, { y: dy }, { y: 0, duration: 0.55, ease: "power1.in" }, 0)
        .fromTo(q.el, { scale: q.s * 1.35, rotation: q.r - 70 }, { scale: q.s, rotation: q.r, duration: 0.55, ease: "power2.in" }, 0);
    }
    function chipCenter(k) { // null si la ficha no está a la vista: entonces cae desde arriba
      const c = inputOf(k)?.closest(".ficha").querySelector(".ficha__c"), r = c?.getBoundingClientRect();
      return r && r.width && r.right > 0 && r.left < innerWidth && r.top < innerHeight && r.bottom > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    }
    function addAll(k, wait = 0) {
      const at = drop && drop.k === k ? drop.at : null, from = chipCenter(k), n = infoOf(k).n0;
      for (let i = 0; i < n; i++) {
        const q = make(k, i ? null : at);
        if (!(at && i === 0)) fly(q, from, wait + i * 0.045);
      }
      if (!RM) gsap.delayedCall(wait + 0.5, land, [0.8]);
    }
    function addOne(k, at) {
      if (!built) return;
      const a = infoOf(k), list = pieces.get(k) || [];
      if (list.length >= a.max) { aviso(`Ya tiene el máximo de ${a.max} piezas.`); return; }
      const q = make(k, at); if (!at) fly(q, chipCenter(k), 0); else if (!RM) land(0.5);
      counts();
    }
    function vanish(q) {
      gsap.killTweensOf(q.el); q.el.style.pointerEvents = "none";
      gsap.to(q.el, { opacity: 0, scale: q.s * 0.6, duration: dur(0.25), ease: "power2.in", onComplete: () => q.el.remove() });
    }
    function removeAll(k) { (pieces.get(k) || []).forEach(vanish); pieces.delete(k); }
    function removeOne(q) { // sin piezas, el ingrediente se desmarca y sale del precio
      const k = q.el.dataset.k, list = pieces.get(k); if (!list || !list.includes(q)) return;
      if (list.length === 1) { setPick(inputOf(k), false); return; }
      list.splice(list.indexOf(q), 1); vanish(q); counts();
    }
    function counts() {
      $$(".ficha", groupsWrap).forEach(f => {
        const n = (pieces.get(f.dataset.k) || []).length, a = infoOf(f.dataset.k), out = $(".ficha__q span", f); if (!out) return;
        out.textContent = n; $('[data-q="1"]', f).setAttribute("aria-disabled", n >= a.max);
      });
    }

    let baseTl, doughTl;
    function spread(img, d = 0.9) { // la salsa se abre desde el centro
      return gsap.timeline().set(img, { opacity: 1, clipPath: CLIP0, scale: 0.96 }).to(img, { clipPath: CLIP1, scale: 1, duration: d, ease: "power2.out" }).set(img, { clipPath: "none" });
    }
    function melt(img) { // el queso cae y se funde hacia el borde
      return gsap.timeline().set(img, { clipPath: "circle(16% at 50% 50%)", opacity: 0, scale: 1.05 })
        .to(img, { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out" }).to(img, { clipPath: CLIP1, duration: 0.85, ease: "power2.inOut" }, 0.1).set(img, { clipPath: "none" });
    }
    // con conexión lenta, ninguna capa entra a escena antes de haberse descargado
    const ready = img => (img.complete ? Promise.resolve() : img.decode().catch(() => {}));
    function swapBase(b) {
      const neu = sauce(b), old = sauce(b === "crema" ? "tomate" : "crema"), ch = L("queso");
      if (!neu.complete) { ready(neu).then(() => { if (cur.base === b) swapBase(b); }); return; }
      baseTl?.progress(1);
      if (RM) { gsap.set(old, { opacity: 0 }); gsap.set([neu, ch], { opacity: 1, clipPath: "none" }); return; }
      gsap.set(neu, { zIndex: 2 }); gsap.set(old, { zIndex: 1 });
      baseTl = gsap.timeline().to([ch, tops], { opacity: 0, duration: 0.25, ease: "power2.in" }).add(spread(neu, 0.7)).set(old, { opacity: 0 })
        .add(melt(ch), "-=0.25").to(tops, { opacity: 1, duration: 0.4, ease: "power2.out" }, "-=0.6");
    }
    function swapDough(d) {
      if (!dough(d).complete) { ready(dough(d)).then(() => { if (cur.dbl === d) swapDough(d); }); return; }
      doughTl?.progress(1);
      gsap.to(relleno, { scale: d ? DOBLE : 1, duration: dur(0.45), ease: "power2.out" });
      const neu = dough(d), old = dough(!d);
      if (RM) { gsap.set(old, { opacity: 0 }); gsap.set(neu, { opacity: 1 }); return; }
      doughTl = gsap.timeline().fromTo(neu, { opacity: 0, scale: d ? 0.96 : 1.03 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out" }).set(old, { opacity: 0 }, 0.4).add(land(1.2), 0.15);
    }
    function intro() {
      if (asked) return; asked = true;
      const w = wanted();
      Promise.all([dough(w.dbl), sauce(w.base), L("queso")].map(i => { i.loading = "eager"; return ready(i); })).then(start);
    }
    function start() {
      built = true; cur = wanted();
      gsap.set(relleno, { scale: cur.dbl ? DOBLE : 1 });
      if (RM) { gsap.set([dough(cur.dbl), sauce(cur.base), L("queso")], { opacity: 1 }); cur.keys.forEach(k => addAll(k)); counts(); return; }
      baseTl = gsap.timeline()
        .fromTo(dough(cur.dbl), { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.6, ease: "power2.in" })
        .add(land(1.4)).add(spread(sauce(cur.base)), "-=0.4").add(melt(L("queso")), "-=0.35");
      [...cur.keys].forEach((k, i) => addAll(k, 1.6 + i * 0.12)); counts();
    }
    function sync() {
      if (!built) return;
      const w = wanted(); let n = 0;
      if (w.dbl !== cur.dbl) swapDough(w.dbl);
      if (w.base !== cur.base) swapBase(w.base);
      cur.keys.forEach(k => { if (!w.keys.has(k)) removeAll(k); });
      w.keys.forEach(k => { if (!cur.keys.has(k)) addAll(k, n++ * 0.1); });
      cur = w; counts();
    }
    ScrollTrigger.create({ trigger: stage, start: "top 80%", once: true, onEnter: intro });
    return {
      sync, intro, addOne, removeOne, toLocal, width: () => box().width, last: k => (pieces.get(k) || []).at(-1),
      inside: p => Math.hypot(p.x, p.y) <= 0.49,
      dropAt(k, at) { // soltar una ficha: primera vez, elige el ingrediente; después, suma una pieza
        const i = inputOf(k);
        if (i.checked) { addOne(k, at); return; }
        drop = { k, at }; setPick(i, true); drop = null;
      },
      move(q, at) { Object.assign(q, fit(at, infoOf(q.el.dataset.k).w)); q.el.style.zIndex = ++front; place(q); if (!RM) land(0.4); },
      resize(s) { gsap.to(pizza, { scale: SCALE[s], duration: dur(0.9), ease: "elastic.out(1,0.55)" }); }
    };
  })();

  /* ---- pieza seleccionada: botón para quitarla ---- */
  let sel = null;
  function select(q) {
    unselect(); sel = q; q.el.classList.add("is-sel");
    const s = stage.getBoundingClientRect(), r = q.el.getBoundingClientRect();
    xBtn.style.left = clamp(r.right - s.left - r.width * 0.12, 22, s.width - 22) + "px"; xBtn.style.top = clamp(r.top - s.top + r.height * 0.12, 22, s.height - 22) + "px"; xBtn.hidden = false;
  }
  function unselect() { sel?.el.classList.remove("is-sel"); sel = null; xBtn.hidden = true; }
  xBtn.addEventListener("click", () => { const q = sel; unselect(); if (q) pz.removeOne(q); });
  document.addEventListener("pointerdown", e => { if (sel && !e.target.closest("#armaX, .pieza")) unselect(); });

  /* ---- arrastre (ratón, lápiz y dedo) ----
     Con el dedo hay que mantener presionado un momento; así un deslizamiento normal sigue moviendo la página o la bandeja. */
  let g = null, muteClick = false;
  function down(e) {
    if (g || (e.pointerType === "mouse" && e.button !== 0)) return;
    const piece = e.target.closest(".pieza"), chipEl = !piece && e.target.closest(".ficha label")?.parentElement;
    if (!piece && !chipEl) return;
    if (chipEl && (!chipEl.dataset.k || $("input", chipEl).disabled)) return;
    const k = piece ? piece.dataset.k : chipEl.dataset.k;
    g = { id: e.pointerId, k, q: piece?._q, input: chipEl && $("input", chipEl), x0: e.clientX, y0: e.clientY, touch: e.pointerType === "touch", live: false, moved: false };
    if (g.touch) g.timer = setTimeout(() => { if (g) { g.held = true; lift(g.x0, g.y0); } }, 180);
    else e.preventDefault(); // el ratón no selecciona texto al arrastrar
  }
  function lift(x, y) {
    if (g.live) return;
    g.live = true; unselect();
    const w = pz.width() * infoOf(g.k).w;
    g.ghost = el("img", "arma__ghost"); g.ghost.alt = ""; g.ghost.src = art(g.k); g.ghost.style.width = w + "px";
    gsap.set(g.ghost, { xPercent: -50, yPercent: -50, x, y, rotation: g.q ? g.q.r : 0, scale: g.q ? g.q.s : 1 });
    document.body.append(g.ghost);
    if (!RM) gsap.to(g.ghost, { scale: "+=0.18", duration: 0.18, ease: "power2.out" });
    if (g.q) g.q.el.style.visibility = "hidden";
    document.documentElement.classList.add("arma-drag");
  }
  function end() {
    clearTimeout(g.timer); g.ghost?.remove(); if (g.q) g.q.el.style.visibility = "";
    stage.classList.remove("is-over"); document.documentElement.classList.remove("arma-drag"); g = null;
  }
  addEventListener("pointermove", e => {
    if (!g || e.pointerId !== g.id) return;
    if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 7) {
      g.moved = true;
      if (g.touch && !g.held) { end(); return; } // era un deslizamiento
      lift(e.clientX, e.clientY);
    }
    if (!g.live) return;
    gsap.set(g.ghost, { x: e.clientX, y: e.clientY });
    stage.classList.toggle("is-over", pz.inside(pz.toLocal(e.clientX, e.clientY)));
  });
  addEventListener("pointerup", e => {
    if (!g || e.pointerId !== g.id) return;
    const s = g, at = pz.toLocal(e.clientX, e.clientY), tap = !s.moved; end();
    if (s.live || !tap) { muteClick = true; setTimeout(() => { muteClick = false; }, 60); }
    if (s.q) { if (tap) select(s.q); else if (pz.inside(at)) pz.move(s.q, at); else pz.removeOne(s.q); return; }
    if (tap) { if (s.live) setPick(s.input, !s.input.checked); return; } // toque largo sin mover: vale como toque
    if (pz.inside(at)) pz.dropAt(s.k, at);
  });
  addEventListener("pointercancel", e => { if (g && e.pointerId === g.id) end(); });
  addEventListener("keydown", e => { if (e.key === "Escape") { if (g) end(); unselect(); } });
  [stage, groupsWrap].forEach(z => {
    z.addEventListener("pointerdown", down);
    z.addEventListener("touchmove", e => { if (g?.live) e.preventDefault(); }, { passive: false });
    z.addEventListener("contextmenu", e => { if (g?.touch) e.preventDefault(); });
  });
  groupsWrap.addEventListener("click", e => { if (muteClick) { e.preventDefault(); e.stopPropagation(); muteClick = false; } }, true);

  groupsWrap.addEventListener("click", e => {
    const t = e.target.closest("[data-tab]"); if (t) { showTab(t.dataset.tab, true); return; }
    const b = e.target.closest("[data-q]"); if (!b) return;
    const f = b.closest(".ficha"), k = f.dataset.k; unselect(); pz.intro();
    if (b.dataset.q === "1") pz.addOne(k);
    else { const q = pz.last(k); if (q) pz.removeOne(q); if (!$("input", f).checked) $("input", f).focus({ preventScroll: true }); }
  });
  groupsWrap.addEventListener("change", e => {
    const i = e.target, fs = i.closest(".agroup"); unselect();
    if (i.type === "radio") { $$("input", fs).forEach(x => chosen.delete(x.value)); chosen.set(i.value, true); }
    else if (i.checked) chosen.set(i.value, true);
    else chosen.delete(i.value);
    enforce(); total(); pz.sync();
  });
  sizesFs.addEventListener("change", e => {
    size = e.target.value; unselect();
    pz.resize(size);
    renderGroups();
  });
  resetBtn.addEventListener("click", () => {
    chosen.clear(); renderGroups(); aviso("Listo, la pizza quedó con su base.");
    $("input:checked", groupsWrap).focus({ preventScroll: true });
  });
  renderGroups();
  $("#armaAdd").addEventListener("click", () => {
    const picks = picked().map(i => i.value);
    addToCart({ name: "Arma tu pizza", detail: `${SIZE_NAME[size]}, ${size} cm: ${picks.join(", ")}`, unit: total(), qty: 1, note: "", url: B[size].url });
    toast(`Tu pizza ${SIZE_NAME[size].toLowerCase()} quedó en el pedido`);
  });
})();
