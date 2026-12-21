/* L'Antica — experiencia de carta
   Plataforma giratoria (2D, sin WebGL): la tabla es un círculo proyectado (scaleY = K)
   y cada pizza recorre esa elipse. Todo se anima con transform/opacity. */
(() => {
  "use strict";
  const D = window.LANTICA;
  // carrito de compras: apagado mientras data.js tenga "pedidos": false
  const PEDIDOS = D.pedidos !== false;
  if (!PEDIDOS) document.documentElement.classList.add("sin-pedidos");
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const CLP = new Intl.NumberFormat("es-CL");                 // one formatter for every price (toLocaleString builds a new one per call)
  const fmt = n => "$" + CLP.format(Math.round(n));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mod = (n, m) => ((n % m) + m) % m;
  const SIZE_NAME = { "25": "Individual", "32": "Mediana", "38": "Familiar" };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let RM = reduce.matches;
  reduce.addEventListener?.("change", e => { RM = e.matches; });
  const dur = d => (RM ? 0.001 : d);
  const famName = id => D.families.find(f => f.id === id)?.name || "";
  // the turntable shows promotions; the full menu lives in the carta below
  const HF = D.promoFamilies, HI = D.promos;
  const heroFamName = id => HF.find(f => f.id === id)?.name || "";
  const defaultSize = p => (p.sizes["32"] ? "32" : Object.keys(p.sizes)[0]);
  const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  gsap.registerPlugin(ScrollTrigger);

  /* ---------------------------------------------------------------
     Preload: first family now, the rest when the browser is idle
  --------------------------------------------------------------- */
  const imgCache = new Map();
  function loadImg(src) {
    if (!src) return Promise.resolve();
    if (imgCache.has(src)) return imgCache.get(src);
    const im = new Image(); im.decoding = "async"; im.src = src;
    const p = (im.decode ? im.decode() : new Promise(r => { im.onload = r; })).catch(() => {});
    imgCache.set(src, p); return p;
  }
  const familyAssets = fid => HI.filter(p => p.family === fid)
    .flatMap(p => [p.img, ...p.props.map(n => `assets/props/${n}.webp`)]);
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 600));

  /* =================================================================
     TURNTABLE
  ================================================================= */
  const hero = $("#promos"), stage = $("#stage"), board = $("#board"), edge = $("#boardEdge"), dishesLayer = $("#dishes");
  const K = 0.74; // ellipse ratio, matches the 32 cm photo shoot (~48° camera)
  const PROP_SLOTS = [
    { ox: 0.5, oy: -0.42, s: 0.3, r: -12 },
    { ox: -0.47, oy: 0.36, s: 0.27, r: 16 },
  ];
  const T = { t: 0, lag: 0, board: 0 };     // degrees
  const depthScale = t => 0.4 + 0.6 * Math.pow(t, 2.2);
  const view = { shiftX: 0, shiftY: 0, scale: 1, dim: 0 };
  let G = {};             // geometry
  let items = [];         // {p, dish, shade, shadow, props:[{el,slot,w}], vis, sc, lift}
  let famIdx = 0, active = 0, SP = 90;
  let rotTween = null, lagTween = null, drawerFromHero = false;

  function geometry() {
    const W = window.innerWidth, H = hero.clientHeight, mobile = W <= 760;
    // ALPHA: where the active dish sits on the board (0 = nearest the viewer).
    // Off-centre to the right, so the previous dish rests lower-left and the next one peeks at the top.
    let Rb, ax, ay, dishW, r, alpha;
    if (mobile) {
      Rb = W * 1.25; dishW = Math.min(W * 0.84, H * 0.4 / K); r = Rb * 0.52; ax = W * 0.5; ay = H * 0.37; alpha = 0;
    } else {
      Rb = clamp(W * 0.6, 560, 1200); dishW = Math.min(W * 0.36, (H * 0.6) / K); r = Rb * 0.62; ax = W * 0.655; ay = H * 0.565; alpha = 32;
    }
    const ar = alpha * Math.PI / 180;
    const cx = ax - r * Math.sin(ar), cy = ay - r * K * Math.cos(ar);
    const sActive = depthScale((Math.cos(ar) + 1) / 2);
    G = { W, H, mobile, Rb, cx, cy, ax, ay, alpha, sActive, dishW, r, thick: Math.max(10, Rb * 0.03), shx: dishW * 0.045, shy: dishW * K * 0.085 };
    board.style.width = board.style.height = edge.style.width = edge.style.height = 2 * Rb + "px";
    items.forEach(sizeItem);
  }
  function sizeItem(it) {
    it.dish.style.width = G.dishW + "px";
    it.shadow.style.width = G.dishW * 0.96 + "px";
    it.shadow.style.height = G.dishW * K * 0.92 + "px";
    it.props.forEach(pr => { pr.w = G.dishW * pr.slot.s; pr.el.style.width = pr.w + "px"; });
  }

  function render() {
    const { cx, cy, r, Rb, dishW, thick } = G;
    const sx = view.shiftX, sy = view.shiftY;
    stage.style.transform = (sx || sy || view.scale !== 1) ? `translate3d(${sx}px,${sy}px,0) scale(${view.scale})` : "";
    const B = -(T.t + T.board);
    board.style.transform = `translate3d(${cx - Rb}px,${cy - Rb}px,0) scaleY(${K}) rotate(${B}deg)`;
    edge.style.transform = `translate3d(${cx - Rb}px,${cy - Rb + thick}px,0) scaleY(${K})`;
    const now = performance.now() / 1000;
    const swing = T.t - T.lag;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const phi = ((i * SP + T.t + G.alpha) * Math.PI) / 180;
      const c = Math.cos(phi), t = (c + 1) / 2;
      const rel = Math.cos(((i * SP + T.t) * Math.PI) / 180); // 1 = in the active spot
      const x = cx + r * Math.sin(phi), y = cy + r * K * c;
      const s = (depthScale(t) / G.sActive) * it.sc;
      const vis = clamp((c + 0.45) / 0.6, 0, 1) * it.vis;
      const z = 10 + Math.round(t * 100) * 3;
      const isActive = i === active;
      const dimOthers = view.dim * (isActive ? 0 : 1);
      it.dish.style.transform = `translate3d(${x - dishW / 2}px,${y - (dishW * K) / 2 + it.lift}px,0) scale(${s})`;
      it.dish.style.opacity = vis;
      it.dish.style.zIndex = z;
      it.shade.style.opacity = Math.min(0.82, (1 - rel) * 0.62 + dimOthers * 0.6);
      const lift = Math.max(0, -it.lift) * 0.6;
      it.shadow.style.transform = `translate3d(${x - dishW * 0.48 + (G.shx + lift * 0.4) * s}px,${y - dishW * K * 0.46 + (G.shy + lift) * s}px,0) scale(${s * (1 + lift / 400)})`;
      it.shadow.style.opacity = vis * (0.9 - lift / 160);
      it.shadow.style.zIndex = z - 1;
      // props ride on the lagging angle: they follow the dish but settle a beat later
      const pl = ((i * SP + T.lag + G.alpha) * Math.PI) / 180;
      const pc = Math.cos(pl), pt = (pc + 1) / 2;
      const prel = Math.cos(((i * SP + T.lag) * Math.PI) / 180);
      const px = cx + r * Math.sin(pl), py = cy + r * K * pc;
      const ps = (depthScale(pt) / G.sActive) * it.sc;
      const pv = clamp((prel - 0.55) / 0.4, 0, 1) * it.vis * (1 - view.dim * 0.7);
      for (let j = 0; j < it.props.length; j++) {
        const pr = it.props[j], sl = pr.slot;
        const bob = RM ? 0 : Math.sin(now * 0.9 + j * 2 + i) * 3 * Math.max(0, prel);
        const ox = sl.ox * dishW * ps, oy = sl.oy * dishW * K * ps;
        pr.el.style.transform = `translate3d(${px + ox - pr.w / 2}px,${py + oy - pr.w / 2 + bob + it.lift * 1.3}px,0) rotate(${sl.r + swing * 0.55 * (j ? -1 : 1)}deg) scale(${ps})`;
        pr.el.style.opacity = pv;
        pr.el.style.zIndex = z + 2;
      }
    }
  }

  function buildFamily(fid) {
    dishesLayer.innerHTML = "";
    const list = HI.filter(p => p.family === fid);
    SP = 360 / list.length;
    items = list.map((p, i) => {
      const dish = el("div", "dish");
      const img = el("img"); img.src = p.img; img.alt = ""; img.draggable = false;
      const shade = el("div", "dish__shade");
      shade.style.webkitMaskImage = shade.style.maskImage = `url(${p.img})`;
      dish.append(img, shade);
      const shadow = el("div", "dish-shadow");
      const props = p.props.slice(0, 2).map((name, j) => {
        const e = el("div", "prop"); const im = el("img"); im.src = `assets/props/${name}.webp`; im.alt = ""; im.draggable = false; e.append(im);
        return { el: e, slot: PROP_SLOTS[j], w: 0 };
      });
      dishesLayer.append(shadow, dish, ...props.map(x => x.el));
      const it = { p, dish, shade, shadow, props, vis: 1, sc: 1, lift: 0 };
      sizeItem(it);
      return it;
    });
    // ring engraving
    $("#ringText").textContent = `${heroFamName(fid)}   L'Antica pizza artesana   Concepción   ${heroFamName(fid)}   L'Antica pizza artesana   Concepción   `;
    buildDots();
  }

  /* --- text choreography --- */
  const title = $("#heroTitle"), line = $("#heroLine"), tags = $("#heroTags"), priceEl = $("#heroPrice"), sizeEl = $("#heroSize"), buy = $("#heroBuy");
  const priceState = { v: 0 };
  let textTl = null;
  function titleHTML(name) {
    return name.split(" ").map(w => `<span class="w"><span>${escapeHTML(w)}</span></span>`).join("");
  }
  function setText(i, animate = true) {
    const p = items[i].p, target = p.price;
    $("#idxNow").textContent = String(i + 1).padStart(2, "0");
    $("#idxTotal").textContent = String(items.length).padStart(2, "0");
    gsap.to("#idxBar", { scaleX: (i + 1) / items.length, duration: dur(0.8), ease: "power3.inOut" });
    const fill = () => {
      title.innerHTML = titleHTML(p.name);
      title.setAttribute("aria-label", p.name);
      line.textContent = p.line;
      tags.innerHTML = p.tags.map(t => `<li>${escapeHTML(t)}</li>`).join("") + (p.ejemplo ? `<li class="tag--ejemplo">Promo de ejemplo</li>` : "");
      sizeEl.textContent = p.note;
      const cta = $("#heroCta");
      cta.hidden = !PEDIDOS;
    };
    textTl?.kill();
    if (!animate || RM) {
      fill(); priceState.v = target; priceEl.textContent = fmt(target);
      if (RM && animate) gsap.fromTo([title, line, tags, buy], { opacity: 0 }, { opacity: 1, duration: 0.3 });
      return;
    }
    textTl = gsap.timeline();
    textTl
      .to($$(".w > span", title), { yPercent: -110, duration: 0.32, ease: "power2.in", stagger: 0.03 }, 0)
      .to(line, { opacity: 0, y: -8, duration: 0.25, ease: "power1.in" }, 0.04)
      .to($$("li", tags), { opacity: 0, y: -6, duration: 0.22, stagger: 0.02 }, 0.06)
      .to(buy, { opacity: 0, y: 6, duration: 0.25 }, 0.08)
      .add(fill, 0.42)
      .fromTo(() => $$(".w > span", title), { yPercent: 110 }, { yPercent: 0, duration: 0.85, ease: "power4.out", stagger: 0.07 }, 0.46)
      .fromTo(line, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, 0.62)
      .fromTo(() => $$("li", tags), { opacity: 0, y: 10, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "power3.out", stagger: 0.05 }, 0.72)
      .fromTo(buy, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }, 0.86)
      .to(priceState, { v: target, duration: 0.9, ease: "power2.out", onUpdate: () => { priceEl.textContent = fmt(Math.round(priceState.v / 10) * 10); } }, 0.8);
  }

  /* --- dots --- */
  const dots = $("#dots");
  function buildDots() {
    dots.innerHTML = items.map((it, i) => `<li><button type="button" aria-label="${escapeHTML(it.p.name)}" data-i="${i}"></button></li>`).join("");
  }
  function markDots() {
    $$("button", dots).forEach((b, i) => b.setAttribute("aria-current", i === active ? "true" : "false"));
  }
  dots.addEventListener("click", e => { const b = e.target.closest("button"); if (b) goTo(+b.dataset.i); });

  /* --- rotation --- */
  function virtualIndex() { return -T.t / SP; }
  function spinTo(ti, opts = {}) {
    const n = items.length;
    const a = mod(ti, n);
    const changed = a !== active;
    active = a;
    const target = -ti * SP;
    const dist = Math.abs(target - T.t) / SP;
    rotTween?.kill(); lagTween?.kill();
    const d = opts.duration ?? clamp(0.95 + dist * 0.22, 0.6, 1.8);
    rotTween = gsap.to(T, { t: target, duration: dur(d), ease: opts.ease || "power3.inOut" });
    lagTween = gsap.to(T, { lag: target, duration: dur(d + 0.4), ease: "power2.inOut", delay: RM ? 0 : 0.06 });
    // the arriving dish lifts slightly as it takes the front
    const it = items[a];
    if (!RM) gsap.fromTo(it, { lift: 0 }, { lift: -14, duration: d * 0.5, ease: "power2.out", yoyo: true, repeat: 1 });
    if (changed || opts.forceText) setText(a, true);
    markDots();
  }
  function step(dir) { spinTo(Math.round(virtualIndex()) + dir); }
  function goTo(a) {
    const v = Math.round(virtualIndex()), n = items.length;
    let delta = mod(a - mod(v, n), n);
    if (delta > n / 2) delta -= n;
    spinTo(v + delta);
  }
  $("#prev").addEventListener("click", () => step(-1));
  $("#next").addEventListener("click", () => step(1));

  /* --- families --- */
  const famWrap = $("#families");
  famWrap.innerHTML = `<span class="families__pill" aria-hidden="true"></span>` + HF.map((f, i) =>
    `<button type="button" role="tab" aria-selected="${i === 0}" data-f="${i}"><span>${escapeHTML(f.name)}</span></button>`).join("");
  const famPill = $(".families__pill");
  function placePill(animate) {
    const b = $(`[data-f="${famIdx}"]`, famWrap);
    if (!b) return;
    gsap.to(famPill, { x: b.offsetLeft, width: b.offsetWidth, duration: animate ? dur(0.6) : 0, ease: "power3.inOut" });
  }
  famWrap.addEventListener("click", e => { const b = e.target.closest("button[data-f]"); if (b) switchFamily(+b.dataset.f); });
  famWrap.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const n = mod(famIdx + (e.key === "ArrowRight" ? 1 : -1), HF.length);
    switchFamily(n); $(`[data-f="${n}"]`, famWrap).focus(); e.preventDefault();
  });
  let switching = false;
  async function switchFamily(fi) {
    if (fi === famIdx || switching) return;
    switching = true;
    famIdx = fi;
    $$("button[data-f]", famWrap).forEach(b => b.setAttribute("aria-selected", +b.dataset.f === fi ? "true" : "false"));
    placePill(true);
    $(`[data-f="${fi}"]`, famWrap).scrollIntoView?.({ inline: "center", block: "nearest", behavior: RM ? "auto" : "smooth" });
    const fid = HF[fi].id;
    const ready = Promise.all(familyAssets(fid).map(loadImg));
    rotTween?.kill(); lagTween?.kill();
    const old = items;
    const out = gsap.timeline();
    out.to(old, { vis: 0, sc: 0.86, lift: 26, duration: dur(0.5), ease: "power2.in", stagger: 0.04 }, 0)
       .to(T, { board: T.board + 150, duration: dur(1.5), ease: "power3.inOut" }, 0)
       .to(".stage__ring", { opacity: 0, duration: dur(0.3) }, 0);
    await Promise.all([ready, new Promise(r => setTimeout(r, RM ? 0 : 520))]);
    // keep the board angle continuous while the rotation index resets
    T.board += T.t; T.t = 0; T.lag = 0; active = 0;
    buildFamily(fid);
    items.forEach(it => { it.vis = 0; it.sc = 1.12; it.lift = -40; });
    setText(0, true);
    markDots();
    gsap.to(".stage__ring", { opacity: 1, duration: dur(0.6), delay: dur(0.4) });
    // front dish lands first, then the ones behind
    const order = items.map((it, i) => ({ it, d: Math.abs(mod(i + items.length / 2, items.length) - items.length / 2) })).sort((a, b) => a.d - b.d).map(o => o.it);
    await gsap.to(order, { vis: 1, sc: 1, lift: 0, duration: dur(0.85), ease: "power3.out", stagger: dur(0.09) });
    switching = false;
  }

  /* --- drag / swipe --- */
  let drag = null;
  stage.addEventListener("pointerdown", e => {
    if (drawerOpen) { closeDrawer(); return; }
    if (e.button !== 0 || switching) return;
    drag = { x0: e.clientX, y0: e.clientY, t0: T.t, last: e.clientX, lt: performance.now(), v: 0, moved: false, id: e.pointerId, axis: null };
  });
  window.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.axis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (drag.axis === "y") { drag = null; return; }   // let the page scroll
      drag.moved = true; stage.classList.add("is-dragging"); stage.setPointerCapture?.(e.pointerId);
      rotTween?.kill(); lagTween?.kill(); textTl?.progress(1);
      hideHint();
    }
    if (drag.axis !== "x") return;
    const degPerPx = SP / (G.mobile ? G.W * 0.6 : G.W * 0.32);
    T.t = drag.t0 + dx * degPerPx;
    gsap.to(T, { lag: T.t, duration: 0.6, ease: "power3.out", overwrite: "auto" });
    const now = performance.now();
    drag.v = (e.clientX - drag.last) / Math.max(1, now - drag.lt);
    drag.last = e.clientX; drag.lt = now;
  });
  const endDrag = e => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null; stage.classList.remove("is-dragging");
    if (!d.moved) {
      // tap on the front dish opens it
      const r = G.dishW / 2, fx = G.ax + view.shiftX, fy = G.ay + view.shiftY;
      if (e && Math.hypot((e.clientX - fx) / r, (e.clientY - fy) / (r * K)) < 1) heroAction(items[active].p);
      return;
    }
    const degPerPx = SP / (G.mobile ? G.W * 0.6 : G.W * 0.32);
    const fling = clamp(d.v * 260 * degPerPx, -SP * 1.4, SP * 1.4);
    const ti = Math.round(-(T.t + fling) / SP);
    spinTo(ti, { duration: 0.9, ease: "power3.out" });
  };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  /* --- keyboard --- */
  window.addEventListener("keydown", e => {
    if (drawerOpen || cartOpen) return;
    if (e.target.closest("input,textarea,select,[role=tablist]")) return;
    // arrows turn the board only while the promotions fill most of the screen
    const r = hero.getBoundingClientRect();
    if (r.bottom < window.innerHeight * 0.4 || r.top > window.innerHeight * 0.6) return;
    if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
    if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
  });

  const hint = $("#hint");
  hint.textContent = window.matchMedia("(pointer: coarse)").matches ? "Desliza para girar la tabla" : "Arrastra la tabla o usa las flechas";
  let hintHidden = false;
  function hideHint() { if (hintHidden) return; hintHidden = true; gsap.to(hint, { opacity: 0, duration: 0.4 }); }

  function heroAction(p) {
    if (!PEDIDOS) return;
    addToCart({ name: p.name, detail: p.note, unit: p.price, qty: 1, note: "", url: p.url || D.order });
    toast(`${p.name} quedó en el pedido`);
  }
  $("#heroCta").addEventListener("click", () => heroAction(items[active].p));

  /* --- ticker only while hero is visible --- */
  let heroVisible = true;
  new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; }, { threshold: 0 }).observe(hero);
  gsap.ticker.add(() => { if (heroVisible) render(); });


  /* =================================================================
     DRAWER
  ================================================================= */
  const drawer = $("#drawer"), scrim = $("#scrim");
  let drawerOpen = false, current = null, qty = 1, lastFocus = null, dSize = "32";
  const dPriceState = { v: 0 };
  function dPrice(animate = true) {
    const target = current.sizes[dSize].price * qty;
    gsap.to(dPriceState, { v: target, duration: animate ? dur(0.45) : 0, ease: "power2.out", onUpdate: () => { $("#dPrice").textContent = fmt(Math.round(dPriceState.v / 10) * 10); } });
  }
  function openDrawer(p, { fromHero = false } = {}) {
    current = p; qty = 1; dSize = defaultSize(p);
    $("#dFamily").textContent = famName(p.family);
    $("#dTitle").textContent = p.name;
    $("#dLine").textContent = p.line;
    $("#dTags").innerHTML = p.tags.map(t => `<li>${escapeHTML(t)}</li>`).join("");
    $("#dAllergens").innerHTML = p.allergens.map(t => `<li>${escapeHTML(t)}</li>`).join("");
    $("#dNote").value = "";
    $("#qVal").textContent = "1";
    const dImg = $("#dImg");
    dImg.style.display = fromHero ? "none" : "block";
    if (!fromHero) { dImg.src = p.img || p.thumb; }
    const seg = $("#dSizes");
    seg.querySelectorAll("label").forEach(l => l.remove());
    ["25", "32", "38"].forEach(s => {
      const has = !!p.sizes[s];
      const lab = el("label");
      lab.innerHTML = `<input type="radio" name="dsize" value="${s}" ${s === dSize ? "checked" : ""} ${has ? "" : "disabled"}><span><b>${s} cm</b><i>${SIZE_NAME[s]}</i><i>${has ? fmt(p.sizes[s].price) : "No disponible"}</i></span>`;
      seg.append(lab);
    });
    dPriceState.v = p.sizes[dSize].price; dPrice(false);

    drawerOpen = true; drawerFromHero = fromHero; lastFocus = document.activeElement;
    drawer.hidden = false; scrim.hidden = false;
    document.documentElement.style.overflow = "hidden";
    const mobile = window.innerWidth <= 760;
    if (fromHero) {
      hero.style.zIndex = 75; hero.style.position = "relative";
      gsap.to(".hero__ui", { opacity: 0, duration: dur(0.35), onComplete: () => { $(".hero__ui").style.visibility = "hidden"; } });
      gsap.to(view, mobile
        ? { shiftX: 0, shiftY: -G.H * 0.17, scale: 0.92, dim: 1, duration: dur(0.8), ease: "power3.inOut" }
        : { shiftX: -Math.min(230, G.W * 0.16), shiftY: 0, scale: 1, dim: 1, duration: dur(0.8), ease: "power3.inOut" });
      if (mobile) drawer.style.maxHeight = "66svh";
    } else drawer.style.maxHeight = "";
    gsap.fromTo(scrim, { opacity: 0 }, { opacity: fromHero ? 0.55 : 1, duration: dur(0.45) });
    gsap.fromTo(drawer, mobile ? { yPercent: 100, xPercent: 0 } : { xPercent: 100, yPercent: 0 }, { xPercent: 0, yPercent: 0, duration: dur(0.7), ease: "power4.out" });
    gsap.fromTo($$(".drawer__body > *:not(.drawer__close)", drawer), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: dur(0.55), ease: "power3.out", stagger: dur(0.035), delay: dur(0.15) });
    setTimeout(() => $("#dClose").focus({ preventScroll: true }), 50);
  }
  function closeDrawer() {
    if (!drawerOpen) return;
    drawerOpen = false;
    const mobile = window.innerWidth <= 760;
    gsap.to(drawer, { xPercent: mobile ? 0 : 100, yPercent: mobile ? 100 : 0, duration: dur(0.5), ease: "power3.in", onComplete: () => { drawer.hidden = true; } });
    gsap.to(scrim, { opacity: 0, duration: dur(0.4), onComplete: () => { scrim.hidden = true; } });
    document.documentElement.style.overflow = "";
    if (drawerFromHero) {
      gsap.to(view, { shiftX: 0, shiftY: 0, scale: 1, dim: 0, duration: dur(0.8), ease: "power3.inOut", onComplete: () => { hero.style.zIndex = ""; } });
      $(".hero__ui").style.visibility = "";
      gsap.to(".hero__ui", { opacity: 1, duration: dur(0.5), delay: dur(0.3) });
    }
    lastFocus?.focus?.({ preventScroll: true });
  }
  scrim.addEventListener("click", () => { closeDrawer(); closeCart(); });
  $("#dClose").addEventListener("click", closeDrawer);
  $("#dSizes").addEventListener("change", e => { dSize = e.target.value; dPrice(); });
  $("#qMinus").addEventListener("click", () => { qty = Math.max(1, qty - 1); $("#qVal").textContent = qty; dPrice(); });
  $("#qPlus").addEventListener("click", () => { qty = Math.min(20, qty + 1); $("#qVal").textContent = qty; dPrice(); });
  $("#dAdd").addEventListener("click", () => {
    const s = current.sizes[dSize];
    addToCart({ name: current.name, detail: `${SIZE_NAME[dSize]}, ${dSize} cm`, unit: s.price, qty, note: $("#dNote").value.trim(), url: s.url });
    toast(`${current.name} ${SIZE_NAME[dSize].toLowerCase()} añadida al pedido`);
    closeDrawer();
  });
  window.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeDrawer(); closeCart(); }
    if (e.key === "Tab" && (drawerOpen || cartOpen)) trapFocus(e, drawerOpen ? drawer : cartEl);
  });
  function trapFocus(e, root) {
    const f = $$("button:not([disabled]),a[href],input:not([disabled]),textarea", root).filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  }
  // bottom-sheet: drag the grip down to close
  (() => {
    const grip = $("#drawerGrip"); let y0 = null;
    grip.addEventListener("pointerdown", e => { y0 = e.clientY; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener("pointermove", e => { if (y0 == null) return; gsap.set(drawer, { y: Math.max(0, e.clientY - y0) }); });
    grip.addEventListener("pointerup", e => {
      if (y0 == null) return; const d = e.clientY - y0; y0 = null;
      if (d > 90) { gsap.set(drawer, { y: 0 }); closeDrawer(); } else gsap.to(drawer, { y: 0, duration: 0.3, ease: "power3.out" });
    });
  })();

  /* =================================================================
     CART (local; el pago se completa en Justo)
  ================================================================= */
  const cartEl = $("#cart");
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem("lantica-cart") || "[]"); } catch { cart = []; }
  let cartOpen = false;
  function saveCart() { try { localStorage.setItem("lantica-cart", JSON.stringify(cart)); } catch {} }
  function addToCart(item) { if (!PEDIDOS) return; cart.push(item); saveCart(); renderCart(true); }
  function renderCart(bump) {
    const n = cart.reduce((a, b) => a + b.qty, 0);
    $("#cartCount").textContent = n;
    if (bump && !RM) gsap.fromTo("#cartCount", { scale: 1.5 }, { scale: 1, duration: 0.6, ease: "elastic.out(1,.45)" });
    $("#cartList").innerHTML = cart.map((c, i) => `<li><span>${c.qty} × ${escapeHTML(c.name)}</span><span class="price">${fmt(c.unit * c.qty)}</span><small>${escapeHTML(c.detail)}${c.note ? `. ${escapeHTML(c.note)}` : ""}</small><button type="button" data-rm="${i}">Quitar</button></li>`).join("");
    $("#cartEmpty").hidden = cart.length > 0;
    $("#cartTotal").textContent = fmt(cart.reduce((a, b) => a + b.unit * b.qty, 0));
    $("#cartGo").href = D.order;
  }
  $("#cartList").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; cart.splice(+b.dataset.rm, 1); saveCart(); renderCart(); });
  function openCart() {
    closeDrawer();
    cartOpen = true; lastFocus = document.activeElement;
    cartEl.hidden = false; scrim.hidden = false; document.documentElement.style.overflow = "hidden";
    const mobile = window.innerWidth <= 760;
    gsap.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: dur(0.4) });
    gsap.fromTo(cartEl, mobile ? { yPercent: 100 } : { xPercent: 100 }, { xPercent: 0, yPercent: 0, duration: dur(0.6), ease: "power4.out" });
    setTimeout(() => $("#cClose").focus({ preventScroll: true }), 50);
  }
  function closeCart() {
    if (!cartOpen) return; cartOpen = false;
    const mobile = window.innerWidth <= 760;
    gsap.to(cartEl, { xPercent: mobile ? 0 : 100, yPercent: mobile ? 100 : 0, duration: dur(0.45), ease: "power3.in", onComplete: () => { cartEl.hidden = true; } });
    gsap.to(scrim, { opacity: 0, duration: dur(0.4), onComplete: () => { if (!drawerOpen) scrim.hidden = true; } });
    document.documentElement.style.overflow = "";
    lastFocus?.focus?.({ preventScroll: true });
  }
  $("#openCart").addEventListener("click", openCart);
  $("#cClose").addEventListener("click", closeCart);

  const toastEl = $("#toast"); let toastTl;
  function toast(msg) {
    toastEl.textContent = msg; toastTl?.kill();
    toastTl = gsap.timeline()
      .fromTo(toastEl, { yPercent: 140, opacity: 0 }, { yPercent: 0, opacity: 1, duration: dur(0.5), ease: "power3.out" })
      .to(toastEl, { yPercent: 140, opacity: 0, duration: dur(0.4), ease: "power2.in" }, "+=2.4");
  }

  /* =================================================================
     STORY: one recipe, three sizes (pinned scrub)
  ================================================================= */
  (() => {
    const lp = D.pizzas.find(p => p.slug === "lantica");
    $$("#sizesLegend li").forEach(li => { const s = lp.sizes[li.dataset.s]; li.querySelector("em").textContent = s ? fmt(s.price) : ""; });
    const legend = $$("#sizesLegend li");
    const mark = i => legend.forEach((li, j) => li.classList.toggle("is-on", j === i));
    mark(0);
    const counters = () => $$(".stats dd").forEach(dd => {
      const o = { v: 0 }, n = +dd.dataset.count;
      gsap.to(o, { v: n, duration: dur(1.6), ease: "power2.out", onUpdate: () => { dd.textContent = Math.round(o.v); } });
    });
    ScrollTrigger.create({ trigger: ".story", start: "top 65%", once: true, onEnter: counters });
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: "#storyPin", start: "top top", end: "+=140%", pin: true, scrub: 0.8,
          onUpdate: self => mark(self.progress < 0.36 ? 0 : self.progress < 0.72 ? 1 : 2),
        },
      });
      tl.fromTo("#sizesPizza", { scale: 1, rotate: -8 }, { scale: 32 / 25, rotate: 0, ease: "power2.inOut", duration: 1 })
        .to("#sizesPizza", { scale: 38 / 25, rotate: 6, ease: "power2.inOut", duration: 1 }, ">+0.15")
        .fromTo(".sizes__prop--a", { y: 40, rotate: -10 }, { y: -30, rotate: 12, ease: "none", duration: 2.15 }, 0)
        .fromTo(".sizes__prop--b", { y: -20, rotate: 8 }, { y: 50, rotate: -6, ease: "none", duration: 2.15 }, 0)
        .fromTo(".ring--25", { opacity: 1 }, { opacity: 0.25, duration: 0.4 }, 0.6)
        .fromTo(".ring--32", { opacity: 1 }, { opacity: 0.25, duration: 0.4 }, 1.6);
    });
    mm.add("(prefers-reduced-motion: reduce)", () => { gsap.set("#sizesPizza", { scale: 32 / 25 }); mark(1); });
  })();

  /* =================================================================
     MÁS QUE PIZZA — las estrellas indican la selección de la casa
  ================================================================= */
  (() => {
    const root = $("#sabores"), slider = $(".sabores__slider", root);
    if (!window.Swiper || !D.sabores?.length) { root.hidden = true; return; }
    const track = $(".swiper-wrapper", root), dots = $(".dots", root), play = $("[data-play]", root);
    const dishes = D.sabores, count = dishes.length;
    const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 1 3.4 7 7.6 1.1-5.5 5.4 1.3 7.6-6.8-3.6-6.8 3.6 1.3-7.6L1 9.1 8.6 8Z"/></svg>';

    // Repetir ciclos completos deja espacio a ambos lados sin duplicar los indicadores.
    const copies = Math.ceil(9 / count);
    dishes.forEach((dish, i) => {
      const li = el("li");
      const button = el("button");
      button.type = "button";
      button.setAttribute("aria-label", dish.name);
      button.addEventListener("click", () => {
        const delta = mod(i - swiper.realIndex, count);
        if (delta && !swiper.animating) {
          const nearest = delta > count / 2 ? delta - count : delta;
          swiper.slideToLoop(mod(swiper.realIndex + nearest, count * copies));
        }
      });
      li.append(button);
      dots.append(li);
    });
    for (let i = 0; i < count * copies; i++) {
      const dish = dishes[i % count];
      const slide = el("div", "swiper-slide", `
        <figure class="sabor">
          <img loading="lazy" decoding="async" draggable="false" alt="${escapeHTML(dish.alt)}">
          <figcaption>
            <h3>${escapeHTML(dish.name)}</h3>
            <span class="sabor__rating">
              <span class="sabor__stars" role="img" aria-label="${dish.stars} de 5 estrellas">${star.repeat(dish.stars)}</span>
              <span class="sabor__source">Selección de la casa</span>
            </span>
          </figcaption>
        </figure>`);
      $("img", slide).src = dish.img;
      track.append(slide);
    }

    const swiper = new Swiper(slider, {
      effect: "coverflow", centeredSlides: true, slidesPerView: "auto",
      grabCursor: true, slideToClickedSlide: true, loop: true, loopAdditionalSlides: 1,
      initialSlide: 1, speed: RM ? 0 : 850,
      coverflowEffect: { rotate: 0, stretch: "3%", depth: 120, modifier: 2.5, slideShadows: false },
      autoplay: { enabled: false, delay: 3000, waitForTransition: false, disableOnInteraction: false },
      a11y: false, // Se anuncia solo la foto central y se omiten las repeticiones.
    });
    const indicators = $$("button", dots);
    function markCurrent() {
      indicators.forEach((btn, i) => btn.setAttribute("aria-current", i === swiper.realIndex % count));
      swiper.slides.forEach((slide, i) => slide.setAttribute("aria-hidden", i !== swiper.activeIndex));
    }
    swiper.on("slideChange", markCurrent);
    markCurrent();
    $("[data-prev]", root).addEventListener("click", () => swiper.slidePrev());
    $("[data-next]", root).addEventListener("click", () => swiper.slideNext());
    root.addEventListener("keydown", e => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      if (e.key === "ArrowLeft") swiper.slidePrev();
      else swiper.slideNext();
    });

    let visible = false, hovered = false, dragging = false, paused = RM;
    function syncPlayback() {
      const running = visible && !document.hidden && !paused && !hovered && !dragging;
      if (running !== swiper.autoplay.running) {
        if (running) swiper.autoplay.start();
        else swiper.autoplay.stop();
      }
      track.setAttribute("aria-live", running ? "off" : "polite");
      play.classList.toggle("is-paused", paused);
      play.setAttribute("aria-label", paused ? "Reanudar carrusel" : "Pausar carrusel");
    }
    play.addEventListener("click", () => { paused = !paused; syncPlayback(); });
    root.addEventListener("focusin", e => {
      if (!root.contains(e.relatedTarget) && e.target.matches(":focus-visible")) {
        paused = true;
        syncPlayback();
      }
    });
    slider.addEventListener("pointerenter", e => { hovered = e.pointerType === "mouse"; syncPlayback(); });
    slider.addEventListener("pointerleave", () => { hovered = false; syncPlayback(); });
    swiper.on("touchStart", () => { dragging = true; syncPlayback(); });
    swiper.on("touchEnd", () => { dragging = false; syncPlayback(); });
    document.addEventListener("visibilitychange", syncPlayback);
    reduce.addEventListener?.("change", () => {
      swiper.params.speed = RM ? 0 : 850;
      if (RM) paused = true;
      syncPlayback();
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .25;
      // Una descarga durante el giro haría que Swiper recalculara el ancho a mitad de la transición.
      if (visible) $$('img[loading="lazy"]', track).forEach(img => { img.loading = "eager"; });
      syncPlayback();
    }, { threshold: .25 }).observe(slider);

    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from($$(".sabor", root), {
        opacity: 0, y: 24, duration: 1, ease: "power3.out",
        stagger: { each: .09, from: swiper.activeIndex },
        scrollTrigger: { trigger: slider, start: "top 88%", once: true },
      });
    });
  })();

  /* =================================================================
     CARTA — index of recipes
  ================================================================= */
  const rowsWrap = $("#indexRows");
  const famOrder = D.families.map(f => f.id);
  const cartaList = [...D.pizzas].sort((a, b) => famOrder.indexOf(a.family) - famOrder.indexOf(b.family));
  rowsWrap.innerHTML = cartaList.map((p, i) => {
    const prices = ["25", "32", "38"].map(s => p.sizes[s]
      ? `<span class="row__p" data-s="${s}">${fmt(p.sizes[s].price)}</span>`
      : `<span class="row__p row__p--na" data-s="${s}" aria-label="No disponible en ${s} cm">—</span>`).join("");
    const from = Math.min(...Object.values(p.sizes).map(s => s.price));
    return `<button type="button" class="row" data-i="${i}" data-f="${p.family}" aria-label="${escapeHTML(p.name)}, desde ${fmt(from)}. Ver detalle">
      <img class="row__thumb" src="${p.thumb}" alt="" loading="lazy">
      <span class="row__name">${escapeHTML(p.name)}</span>
      <span class="row__ing">${escapeHTML(p.tags.join(", "))}</span>
      <span class="row__prices">${prices}</span></button>`;
  }).join("");
  const style = document.createElement("style");
  style.textContent = `@media (min-width:761px){.row__prices{display:contents}}`;
  document.head.append(style);
  rowsWrap.addEventListener("click", e => { const b = e.target.closest(".row"); if (b) openDrawer(cartaList[+b.dataset.i]); });

  const filter = $("#cartaFilter");
  filter.innerHTML = [`<button type="button" role="tab" aria-selected="true" data-f="all">Todas</button>`, ...D.families.map(f => `<button type="button" role="tab" aria-selected="false" data-f="${f.id}">${escapeHTML(f.name)}</button>`)].join("");
  filter.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    $$("button", filter).forEach(x => x.setAttribute("aria-selected", x === b ? "true" : "false"));
    const f = b.dataset.f;
    const rows = $$(".row", rowsWrap);
    gsap.to(rowsWrap, { opacity: 0, y: 8, duration: dur(0.2), onComplete: () => {
      rows.forEach(r => { r.style.display = f === "all" || r.dataset.f === f ? "" : "none"; });
      gsap.to(rowsWrap, { opacity: 1, y: 0, duration: dur(0.4), ease: "power3.out" });
      gsap.fromTo(rows.filter(r => r.style.display !== "none"), { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: dur(0.5), stagger: dur(0.035), ease: "power3.out" });
      ScrollTrigger.refresh();
    } });
  });

  // floating photo that follows the cursor over the index
  (() => {
    const fl = $("#indexFloat");
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const xTo = gsap.quickTo(fl, "x", { duration: 0.55, ease: "power3" });
    const yTo = gsap.quickTo(fl, "y", { duration: 0.55, ease: "power3" });
    const rTo = gsap.quickTo(fl, "rotation", { duration: 0.8, ease: "power3" });
    let lastX = 0, cur = null;
    rowsWrap.addEventListener("pointermove", e => {
      const row = e.target.closest(".row");
      if (!row) return;
      const p = cartaList[+row.dataset.i];
      if (cur !== p) { cur = p; fl.src = p.thumb; gsap.to(fl, { opacity: 1, scale: 1, duration: dur(0.35), ease: "power3.out" }); }
      xTo(e.clientX + 30); yTo(e.clientY - 110); rTo(clamp((e.clientX - lastX) * 0.6, -10, 10)); lastX = e.clientX;
    });
    const hide = () => { if (cur === null) return; cur = null; gsap.to(fl, { opacity: 0, scale: 0.85, duration: dur(0.25), overwrite: "auto" }); };
    // Only visible while the cursor is really over a row of the index.
    // Scrolling with the wheel moves rows without moving the pointer, so re-check on scroll too.
    let px = -1, py = -1, raf = 0;
    const check = () => {
      raf = 0;
      const under = px < 0 ? null : document.elementFromPoint(px, py);
      if (!under || !under.closest("#indexRows .row")) hide();
    };
    document.addEventListener("pointermove", e => { px = e.clientX; py = e.clientY; if (!e.target.closest?.("#indexRows .row")) hide(); }, { passive: true });
    window.addEventListener("scroll", () => { if (cur !== null && !raf) raf = requestAnimationFrame(check); }, { passive: true });
    rowsWrap.addEventListener("pointerleave", hide);
    document.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    filter.addEventListener("click", hide);
    gsap.set(fl, { opacity: 0, scale: 0.85 });
  })();

  /* --- más de la carta --- */
  const moreTabs = $("#moreTabs"), morePanel = $("#morePanel");
  moreTabs.innerHTML = D.more.map((m, i) => `<button type="button" role="tab" aria-selected="${i === 0}" data-m="${i}" id="mt-${m.id}">${escapeHTML(m.title)}</button>`).join("");
  function renderMore(i, animate) {
    const m = D.more[i];
    morePanel.setAttribute("aria-labelledby", `mt-${m.id}`);
    // one column per group (up to 3); a "wide" group goes underneath, across all of them
    const cols = Math.min(3, Math.max(1, m.groups.filter(g => !g.wide).length));
    const html = m.groups.map(g => `<div class="mgroup${g.wide ? " mgroup--wide" : ""}"><h3>${escapeHTML(g.title)}</h3>${g.note ? `<p>${escapeHTML(g.note)}</p>` : ""}
      <div class="mgroup__items">${g.items.map(it => `<div class="mitem"><a class="mitem__name" href="${it.url}" target="_blank" rel="noopener">${escapeHTML(it.name)}</a><span class="mitem__price">${fmt(it.price)}</span>${it.desc ? `<span class="mitem__desc">${escapeHTML(it.desc)}</span>` : ""}</div>`).join("")}</div></div>`).join("");
    const put = () => { morePanel.style.setProperty("--cols", cols); morePanel.style.setProperty("--cols-md", Math.min(cols, 2)); morePanel.innerHTML = html; };
    if (!animate) { put(); return; }
    gsap.to(morePanel, { opacity: 0, y: 10, duration: dur(0.2), onComplete: () => {
      put();
      gsap.to(morePanel, { opacity: 1, y: 0, duration: dur(0.45), ease: "power3.out" });
      ScrollTrigger.refresh();
    } });
  }
  moreTabs.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    $$("button", moreTabs).forEach(x => x.setAttribute("aria-selected", x === b ? "true" : "false"));
    renderMore(+b.dataset.m, true);
  });
  renderMore(0, false);

  /* =================================================================
     ARMA TU PIZZA
  ================================================================= */
  (() => {
    const B = D.builder;
    let size = "32";
    const chosen = new Map(); // name -> group
    // the same ingredient is spelled differently per size (Champiñón / Champiñones, Tocino / Panceta)
    const same = s => { const n = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/(es|s)$/, ""); return n === "panceta" ? "tocino" : n; };
    const isChosen = name => [...chosen.keys()].some(k => same(k) === same(name));
    const sizesFs = $("#armaSizes"), groupsWrap = $("#armaGroups");
    sizesFs.insertAdjacentHTML("beforeend", ["25", "32", "38"].map(s => `<label><input type="radio" name="asize" value="${s}" ${s === size ? "checked" : ""}><span class="sz"><b>${s} cm</b><span>${SIZE_NAME[s]}</span><em>desde ${fmt(B[s].price)}</em></span></label>`).join(""));
    function renderGroups() {
      const cfg = B[size];
      groupsWrap.innerHTML = cfg.groups.map((g, gi) => {
        const single = g.max === 1;
        const rule = g.name === "Base" ? "Elige una" : g.max && g.max > 1 ? `Hasta ${g.max}` : g.name === "Doble masa" ? "Opcional" : "Sin límite";
        return `<fieldset class="agroup" data-g="${gi}"><legend>${escapeHTML(g.name)} <small>${rule}${g.note && PEDIDOS ? `. ${escapeHTML(g.note)}` : ""}</small></legend><div class="chips">
          ${g.options.map(o => `<label class="chip"><input type="${single && g.name === "Base" ? "radio" : "checkbox"}" name="g${gi}" value="${escapeHTML(o.name)}" data-price="${o.price}" ${isChosen(o.name) || (g.name === "Base" && !hasBase(g) && o === g.options[0]) ? "checked" : ""}><span>${escapeHTML(o.name)}${o.price ? ` <i>+${fmt(o.price)}</i>` : ""}</span></label>`).join("")}
        </div><p class="agroup__msg" aria-live="polite"></p></fieldset>`;
      }).join("");
      // sync chosen with what exists in this size
      const valid = new Set();
      $$("input:checked", groupsWrap).forEach(i => valid.add(i.value));
      [...chosen.keys()].forEach(k => { if (!valid.has(k)) chosen.delete(k); });
      $$("input:checked", groupsWrap).forEach(i => chosen.set(i.value, true));
      enforce(); total(); pz.sync();
    }
    function hasBase(g) { return g.options.some(o => isChosen(o.name)); }
    function enforce() {
      const cfg = B[size];
      $$(".agroup", groupsWrap).forEach(fs => {
        const g = cfg.groups[+fs.dataset.g];
        if (!g.max || g.name === "Base") return;
        const boxes = $$("input", fs), n = boxes.filter(b => b.checked).length;
        boxes.forEach(b => { b.disabled = !b.checked && n >= g.max; });
        fs.querySelector(".agroup__msg").textContent = n >= g.max && g.max > 1 ? `Llegaste al máximo de ${g.max} en ${g.name.toLowerCase()} para este tamaño.` : "";
      });
    }
    const totalState = { v: B[size].price };
    function total() {
      let sum = B[size].price, n = 0;
      $$("input:checked", groupsWrap).forEach(i => { sum += +i.dataset.price; if (i.closest(".agroup").querySelector("legend").firstChild.textContent.trim() !== "Base") n++; });
      gsap.to(totalState, { v: sum, duration: dur(0.5), ease: "power2.out", onUpdate: () => { $("#armaTotal").textContent = fmt(Math.round(totalState.v / 10) * 10); } });
      $("#armaSummary").textContent = `${SIZE_NAME[size]} de ${size} cm${n ? ` con ${n} ${n === 1 ? "agregado" : "agregados"}` : ""}`;
      return sum;
    }
    /* ---- the pizza on the board: stacked Blender layers that assemble as you choose ---- */
    const pz = (() => {
      const pizza = $("#armaPizza"), lift = $("#armaLift"), tops = $("#armaTops");
      const L = n => $(`.alayer[data-layer="${n}"]`, pizza);
      const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
      const LAYER = {
        huevo: "huevo", aceitunas: "aceitunas", pina: "pina", alcaparras: "alcaparras", crema: "crema", pimientos: "pimientos",
        cebolla: "cebolla", choclo: "choclo", tomate: "tomate", esparragos: "esparragos", champinon: "champinon", champinones: "champinon",
        rucula: "rucula", palmitos: "palmitos", nueces: "nueces", berenjena: "berenjena", berenjenas: "berenjena", "zapallo italiano": "zapallo",
        albahaca: "albahaca", "carne molida": "carne", "jamon ahumado": "jamon", salame: "salame", choricillo: "choricillo", tocino: "tocino",
        panceta: "tocino", pollo: "pollo", pepperoni: "pepperoni", choritos: "choritos", atun: "atun", anchoas: "anchoas",
        mozzarella: "mozzarella", parmesano: "parmesano", roquefort: "roquefort", "camaron ecuatoriano": "camaron", prosciutto: "prosciutto",
        salmon: "salmon", "salsa italiana": "salsa", pesto: "pesto"
      };
      // melted and flat things sit low; leaves, grated cheese and drizzles land last on top
      const ORDER = ["mozzarella", "roquefort", "salsa", "carne", "jamon", "prosciutto", "salmon", "salame", "pepperoni", "choricillo", "tocino",
        "pollo", "atun", "choritos", "camaron", "anchoas", "berenjena", "zapallo", "champinon", "cebolla", "pimientos", "tomate", "palmitos",
        "esparragos", "huevo", "pina", "choclo", "aceitunas", "alcaparras", "nueces", "parmesano", "rucula", "albahaca", "crema", "pesto"];
      const SCALE = { "25": 0.74, "32": 0.87, "38": 1 };
      // the pizza occupies an ellipse of ~45% x 44% around the image centre
      const CLIP0 = "ellipse(0% 0% at 50% 50%)", CLIP1 = "ellipse(62% 62% at 50% 50%)";
      const groupOf = i => i.closest(".agroup").querySelector("legend").firstChild.textContent.trim();
      const imgs = new Map();
      let built = false, cur = { base: "tomato", dbl: false, keys: new Set() };
      gsap.set(pizza, { scale: SCALE[size] });

      function wanted() {
        const w = { base: "tomato", dbl: false, keys: new Set() };
        $$("input:checked", groupsWrap).forEach(i => {
          const g = groupOf(i), n = norm(i.value);
          if (g === "Base") { if (n.startsWith("crema")) w.base = "cream"; return; }
          if (g === "Doble masa") { w.dbl = true; return; }
          if (LAYER[n]) w.keys.add(LAYER[n]);
        });
        return w;
      }
      const sauce = b => L(b === "cream" ? "L_sauce_cream" : "L_sauce_tomato");
      const dough = d => L(d ? "L_dough_double" : "L_dough");
      const ready = img => (img.complete ? Promise.resolve() : img.decode().catch(() => {}));

      function land(at, k = 1) { // the board takes the weight: a small squash and settle
        return gsap.timeline({ delay: at })
          .to(lift, { scaleY: 1 - 0.03 * k, scaleX: 1 + 0.012 * k, duration: 0.1, ease: "power1.out" })
          .to(lift, { scaleY: 1, scaleX: 1, duration: 0.55, ease: "elastic.out(1,0.4)" });
      }
      function spread(img, d = 0.9) { // ladle spiral: sauce runs out from the centre
        return gsap.timeline()
          .set(img, { opacity: 1, clipPath: CLIP0, scale: 0.94 })
          .to(img, { clipPath: CLIP1, scale: 1, duration: d, ease: "power2.out" })
          .set(img, { clipPath: "none" });
      }
      function melt(img) { // cheese settles and melts out over the sauce
        return gsap.timeline()
          .set(img, { clipPath: "ellipse(18% 18% at 50% 50%)", opacity: 0, y: -18, scale: 1.04 })
          .to(img, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "power2.out" })
          .to(img, { clipPath: CLIP1, duration: 0.9, ease: "power2.inOut" }, 0.15)
          .set(img, { clipPath: "none" });
      }
      function topImg(k) {
        if (imgs.has(k)) return imgs.get(k);
        const img = el("img", "alayer"); img.alt = ""; img.decoding = "async";
        img.src = `assets/arma/T_${k}.webp`; img.style.zIndex = 10 + ORDER.indexOf(k);
        tops.append(img); imgs.set(k, img); return img;
      }
      function addTop(k, delay = 0) {
        const img = topImg(k);
        gsap.killTweensOf(img);
        if (RM) { gsap.set(img, { opacity: 1, y: 0, scale: 1, clipPath: "none" }); return; }
        ready(img).then(() => {
          // a handful thrown from above: falls, scatters outwards, lands
          gsap.timeline({ delay })
            .fromTo(img, { opacity: 0, y: -70, scale: 1.08, clipPath: "ellipse(14% 14% at 50% 48%)" },
              { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: "power3.in" })
            .to(img, { clipPath: CLIP1, duration: 0.7, ease: "power3.out" }, 0.12)
            .set(img, { clipPath: "none" })
            .add(land(0, 0.6), 0.5);
        });
      }
      function dropTop(k) {
        const img = imgs.get(k); if (!img) return;
        gsap.killTweensOf(img);
        gsap.to(img, { opacity: 0, y: -26, scale: 1.03, duration: dur(0.35), ease: "power2.in" });
      }
      function swapBase(b) {
        const neu = sauce(b), old = sauce(cur.base), ch = L("L_cheese");
        if (RM) { gsap.set(old, { opacity: 0 }); gsap.set(neu, { opacity: 1, clipPath: "none" }); return; }
        // cheese lifts, the new sauce spreads over the old one, cheese melts back
        gsap.set(neu, { zIndex: 2 }); gsap.set(old, { zIndex: 1 }); gsap.set(ch, { zIndex: 3 });
        gsap.timeline()
          .to([ch, tops], { opacity: 0, y: -22, duration: 0.3, ease: "power2.in" })
          .add(spread(neu, 0.75))
          .set(old, { opacity: 0 })
          .add(melt(ch), "-=0.25")
          .to(tops, { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" }, "-=0.6");
      }
      function swapDough(d) {
        const neu = dough(d), old = dough(!d);
        if (RM) { gsap.set(old, { opacity: 0 }); gsap.set(neu, { opacity: 1 }); return; }
        gsap.timeline()
          .fromTo(neu, { opacity: 0, scale: d ? 0.97 : 1.03 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out" })
          .set(old, { opacity: 0 }, 0.3)
          .add(land(0, d ? 1.4 : 0.8), 0.15);
      }
      function intro() {
        if (built) return; built = true;
        cur = wanted();
        if (RM) {
          gsap.set([dough(cur.dbl), sauce(cur.base), L("L_cheese")], { opacity: 1 });
          cur.keys.forEach(k => addTop(k)); return;
        }
        const tl = gsap.timeline();
        tl.fromTo(dough(cur.dbl), { opacity: 0, y: -90, scale: 1.1 }, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: "power2.in" })
          .add(land(0, 1.4))
          .add(spread(sauce(cur.base)), "-=0.4")
          .add(melt(L("L_cheese")), "-=0.35")
          .add(() => [...cur.keys].forEach((k, i) => addTop(k, i * 0.12)), "-=0.6");
        // warm the cache for the rest of the toppings once the base is on the board
        tl.add(() => (window.requestIdleCallback || setTimeout)(() => ORDER.forEach(k => { const i = new Image(); i.src = `assets/arma/T_${k}.webp`; })));
      }
      function sync() {
        if (!built) return;
        const w = wanted();
        if (w.dbl !== cur.dbl) swapDough(w.dbl);
        if (w.base !== cur.base) swapBase(w.base);
        let n = 0;
        w.keys.forEach(k => { if (!cur.keys.has(k)) addTop(k, n++ * 0.1); });
        cur.keys.forEach(k => { if (!w.keys.has(k)) dropTop(k); });
        cur = w;
      }
      function resize(s) {
        gsap.to(pizza, { scale: SCALE[s], duration: dur(0.9), ease: "elastic.out(1,0.55)" });
      }
      ScrollTrigger.create({ trigger: "#armaBoard", start: "top 70%", once: true, onEnter: intro });
      return { sync, resize };
    })();

    groupsWrap.addEventListener("change", e => {
      const i = e.target; const fs = i.closest(".agroup");
      if (i.type === "radio") { $$("input", fs).forEach(x => chosen.delete(x.value)); chosen.set(i.value, true); }
      else if (i.checked) chosen.set(i.value, true);
      else chosen.delete(i.value);
      enforce(); total(); pz.sync();
    });
    sizesFs.addEventListener("change", e => {
      size = e.target.value;
      pz.resize(size);
      renderGroups();
    });
    renderGroups();
    $("#armaAdd").addEventListener("click", () => {
      const picks = $$("input:checked", groupsWrap).map(i => i.value);
      addToCart({ name: "Arma tu pizza", detail: `${SIZE_NAME[size]}, ${size} cm: ${picks.join(", ")}`, unit: total(), qty: 1, note: "", url: B[size].url });
      toast(`Tu pizza ${SIZE_NAME[size].toLowerCase()} quedó en el pedido`);
    });
  })();

  /* =================================================================
     LOCALES + FORM
  ================================================================= */
  const phoneText = ph => ph.replace(/^\+56(9|41)(\d{3,4})(\d{4})$/, "+56 $1 $2 $3");
  // each local is one chapter of the story: photo, the year it opened, then the details
  // full literal paths, so herramientas/bundle.py can inline them in the single-file copy
  const PHOTO = {
    restaurante: ["assets/locales/angol-salon-800.webp", "assets/locales/angol-salon-1400.webp"],
    express: ["assets/locales/orompello-salon-800.webp", "assets/locales/orompello-salon-1400.webp"],
  };
  $("#stores").innerHTML = D.stores.map(s => `<article class="store" aria-labelledby="store-${s.id}">
      <figure class="store__media">
        <div class="store__frame"><img src="${PHOTO[s.id][0]}" srcset="${PHOTO[s.id][0]} 800w, ${PHOTO[s.id][1]} 1400w" sizes="(min-width: 900px) 62vw, 100vw" alt="${escapeHTML(s.photoAlt)}" width="1400" height="1050" loading="lazy" decoding="async"></div>
        <figcaption class="store__plate">${escapeHTML(s.street)}</figcaption>
      </figure>
      <div class="store__body">
        <p class="store__year"><span class="sr-only">Desde </span>${escapeHTML(s.year)}</p>
        <div class="store__card">
          <p class="store__tag">${escapeHTML(s.tagline)}</p>
          <h3 id="store-${s.id}">${escapeHTML(s.name)}</h3>
          <p class="store__story">${escapeHTML(s.story)}</p>
          <dl class="store__facts">
            <div><dt>Dirección</dt><dd>${escapeHTML(s.address)}</dd></div>
            <div><dt>Teléfono</dt><dd><a href="tel:${s.phone}">${phoneText(s.phone)}</a></dd></div>
            <div><dt>Horario</dt><dd>${s.hours.map(escapeHTML).join("<br>")}</dd></div>
          </dl>
          <div class="store__links">
            <a class="btn btn--fire store__go" href="#reservas" data-reserve="${s.id}">Reservar mesa</a>
            <a class="store__link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address + ", Chile")}" target="_blank" rel="noopener">Cómo llegar</a>
            ${s.whatsapp ? `<a class="store__link" href="https://wa.me/${s.whatsapp.replace(/\D/g, "")}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
          </div>
        </div>
      </div></article>`).join("");
  $("#footLinks").innerHTML = `${PEDIDOS ? `<a href="${D.order}" target="_blank" rel="noopener">Pedir en línea</a>` : ""}<a href="${D.instagram}" target="_blank" rel="noopener">Instagram</a><a href="${D.facebook}" target="_blank" rel="noopener">Facebook</a>`;

  /* --- reservas: table booking, sent to the chosen local --- */
  (() => {
    const f = $("#reservaForm"), err = $("#reservaError"), hint = $("#reservaHint"), send = $("#reservaSend"), note = $("#reservaNote"), photo = $("#reservaPhoto");
    const ICON_WA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.2-3.6A8 8 0 1 1 8 19.1L4 20Z"/><path d="M9 9.2c0 3 2.6 5.8 5.8 5.8l1-1.4-1.9-.9-.8.8a4.5 4.5 0 0 1-2.4-2.4l.8-.8-.9-1.9L9 9.2Z"/></svg>`;
    const ICON_TEL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2Z"/></svg>`;
    $("#reservaStores").innerHTML = D.stores.map(s => `<button type="button" class="rstore" data-reserve="${s.id}">
        <b>${escapeHTML(s.name)}</b><span>${escapeHTML(s.address)}</span>
        <small>${s.whatsapp ? ICON_WA + "Confirmación por WhatsApp" : ICON_TEL + "Confirmación por teléfono"}</small></button>`).join("");
    const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    $("#reservaLocal").insertAdjacentHTML("beforeend", D.stores.map((s, i) =>
      `<label><input type="radio" name="local" value="${s.id}" ${i === 0 ? "checked" : ""}><span><b>${escapeHTML(s.name)}</b><i>${escapeHTML(s.address)}</i></span></label>`).join(""));
    const pad = n => String(n).padStart(2, "0");
    const t = new Date();
    f.fecha.min = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
    const store = () => D.stores.find(s => s.id === f.local.value);
    function sync() {
      const s = store(), r = s.reserve;
      f.hora.min = r.from; f.hora.max = r.to;
      hint.textContent = `${r.daysText[0].toUpperCase() + r.daysText.slice(1)}, de ${r.from} a ${r.to} hrs.`;
      send.innerHTML = label(s);
      resetNote(s);
      $$(".rstore").forEach(b => b.classList.toggle("is-on", b.dataset.reserve === s.id));
      if (photo.getAttribute("src") !== s.photo) {
        photo.classList.add("is-swap");
        const img = new Image();
        img.onload = () => { photo.src = img.src; photo.classList.remove("is-swap"); };
        img.src = s.photo;
      }
      photo.alt = `Fachada de ${s.name}, ${s.address}`;
      clearErrors();
    }
    // aviso bajo el botón: explica cómo se confirma; tras reservar pasa a confirmación (.is-ok)
    const resetNote = s => {
      note.classList.remove("is-ok");
      note.textContent = s.whatsapp ? "Se abrirá WhatsApp con tu reserva lista para enviar." : `${s.name} confirma las reservas por teléfono.`;
    };
    const label = s => s.whatsapp ? ICON_WA + "Reservar por WhatsApp" : ICON_TEL + `Llamar al ${phoneText(s.phone)}`;
    // errores: el campo queda marcado (aria-invalid) y el mensaje se lee en voz alta (role=alert)
    function clearErrors() { $$("[aria-invalid]", f).forEach(i => i.removeAttribute("aria-invalid")); err.textContent = ""; }
    function fail(names, msg) {
      clearErrors();
      if (note.classList.contains("is-ok")) resetNote(store());
      [].concat(names).forEach(n => f[n].setAttribute("aria-invalid", "true"));
      err.textContent = msg;
      f[[].concat(names)[0]].focus();
    }
    // al corregir un campo se quita su marca; el mensaje se va cuando no queda ninguno
    f.addEventListener("input", e => {
      if (!e.target.hasAttribute("aria-invalid")) return;
      e.target.removeAttribute("aria-invalid");
      if (!$("[aria-invalid]", f)) err.textContent = "";
    });
    // teléfono chileno: 9 dígitos, con o sin +56; se aceptan espacios, guiones y paréntesis
    const phoneOk = v => /^(\+?56)?\d{9}$/.test(v.replace(/[\s().-]/g, ""));
    f.addEventListener("change", e => { if (e.target.name === "local") sync(); });
    f.addEventListener("click", e => {
      const b = e.target.closest("[data-step]"); if (!b) return;
      f.personas.value = Math.min(40, Math.max(1, (+f.personas.value || 0) + +b.dataset.step));
      f.personas.dispatchEvent(new Event("input", { bubbles: true }));
    });
    sync();
    document.addEventListener("click", e => {
      const a = e.target.closest("[data-reserve]"); if (!a) return;
      const r = f.querySelector(`input[name="local"][value="${a.dataset.reserve}"]`);
      if (r) { r.checked = true; sync(); }
    });
    f.addEventListener("submit", e => {
      e.preventDefault();
      if (send.classList.contains("is-busy")) return;
      const s = store(), r = s.reserve;
      const miss = ["nombre", "telefono", "fecha", "hora", "personas"].filter(n => !f[n].value.trim());
      if (miss.length) return fail(miss, "Completa nombre, teléfono, fecha, hora y número de personas.");
      if (f.nombre.value.trim().length < 2 || !/\p{L}/u.test(f.nombre.value)) return fail("nombre", "Escribe tu nombre para la reserva.");
      if (!phoneOk(f.telefono.value)) return fail("telefono", "Revisa el teléfono: son 9 dígitos, por ejemplo +56 9 1234 5678.");
      const [y, m, d] = f.fecha.value.split("-").map(Number), day = new Date(y, m - 1, d);
      if (f.fecha.value < f.fecha.min) return fail("fecha", "Elige una fecha desde hoy en adelante.");
      if (!r.days.includes(day.getDay())) return fail("fecha", `${s.name} recibe reservas ${r.daysText}. El ${DAYS[day.getDay()]} está cerrado.`);
      if (f.hora.value < r.from || f.hora.value > r.to) return fail("hora", `En ${s.name} reservamos entre ${r.from} y ${r.to} horas.`);
      const n = +f.personas.value;
      if (!(n >= 1 && n <= 40)) return fail("personas", "Indica entre 1 y 40 personas. Para grupos más grandes, llámanos.");
      clearErrors();
      // estado de envío: el botón se bloquea un momento mientras se abre WhatsApp o el teléfono
      send.classList.add("is-busy"); send.setAttribute("aria-disabled", "true");
      send.innerHTML = (s.whatsapp ? ICON_WA + "Abriendo WhatsApp…" : ICON_TEL + "Abriendo el teléfono…");
      setTimeout(() => { send.classList.remove("is-busy"); send.removeAttribute("aria-disabled"); send.innerHTML = label(store()); }, 1800);
      note.classList.add("is-ok");
      const fecha = `${DAYS[day.getDay()]} ${d}/${m}/${y}`;
      if (s.whatsapp) {
        const msg = `Hola ${s.name}, soy ${f.nombre.value.trim()}. Quiero reservar una mesa para ${n} ${n === 1 ? "persona" : "personas"} el ${fecha} a las ${f.hora.value}.${f.detalle.value.trim() ? " " + f.detalle.value.trim() + "." : ""} Mi teléfono: ${f.telefono.value.trim()}.`;
        window.open(`https://wa.me/${s.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
        note.textContent = "Listo: se abrió WhatsApp con tu reserva. Solo falta enviar el mensaje.";
      } else {
        note.textContent = `Llama y pide tu mesa para ${n} el ${fecha} a las ${f.hora.value}.`;
        window.location.href = `tel:${s.phone}`;
      }
    });
  })();

  /* =================================================================
     SCROLL REVEALS (section heads only — one gesture per section)
  ================================================================= */
  $$(".reveal").forEach(h => {
    const parts = h.innerHTML.split(/<br\s*\/?>/i);
    h.innerHTML = parts.map(p => `<span class="ln"><span>${p}</span></span>`).join("");
  });
  const nav = $("#nav");
  /* menú móvil: el botón abre los enlaces en un panel; se cierra al elegir, con Esc, al tocar fuera o al pasar a escritorio */
  (() => {
    const btn = $("#navMenu"), links = $("#navLinks");
    const set = open => {
      nav.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", open);
      btn.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
    };
    btn.addEventListener("click", () => set(!nav.classList.contains("is-open")));
    links.addEventListener("click", e => { if (e.target.closest("a")) set(false); });
    document.addEventListener("click", e => { if (nav.classList.contains("is-open") && !nav.contains(e.target)) set(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("is-open")) { set(false); btn.focus(); } });
    matchMedia("(min-width: 761px)").addEventListener("change", e => { if (e.matches) set(false); });
  })();
  ScrollTrigger.create({ start: 40, end: "max", onToggle: self => nav.classList.toggle("is-solid", self.isActive) });
  gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
    $$(".reveal").forEach(h => gsap.from($$(".ln > span", h), { yPercent: 105, duration: 1.1, ease: "power4.out", stagger: 0.09, scrollTrigger: { trigger: h, start: "top 85%" } }));
    $$(".fade").forEach(f => gsap.from(f, { opacity: 0, y: 24, duration: 1, ease: "power3.out", scrollTrigger: { trigger: f, start: "top 88%" } }));
    gsap.from(".index", { opacity: 0, y: 30, duration: 1, ease: "power3.out", scrollTrigger: { trigger: ".index", start: "top 85%" } });
    // historia: each storefront opens like a window as it scrolls in, and the year it opened rises into place
    $$(".store").forEach(st => {
      const frame = $(".store__frame", st), img = $("img", frame);
      const tl = gsap.timeline({ scrollTrigger: { trigger: st, start: "top 92%", end: "top 30%", scrub: 0.6 } });
      // the window grows to full size with a transform (GPU only); animating clip-path repainted the photo every frame
      tl.fromTo(frame, { scale: .86 }, { scale: 1, ease: "none" }, 0)
        .fromTo(img, { scale: 1.16 }, { scale: 1, ease: "none" }, 0)
        .fromTo($(".store__plate", st), { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.15, ease: "none" }, 0.35);
      gsap.from($(".store__year", st), { yPercent: 35, opacity: 0, duration: 1.1, ease: "power4.out", scrollTrigger: { trigger: st, start: "top 60%" } });
      gsap.from($(".store__card", st), { y: 30, opacity: 0, duration: 1, delay: 0.1, ease: "power3.out", scrollTrigger: { trigger: st, start: "top 60%" } });
    });
    // the board in "Arma tu pizza" turns slowly as you scroll past it
    gsap.fromTo("#armaDisc", { rotate: -25 }, { rotate: 30, ease: "none", scrollTrigger: { trigger: ".arma", start: "top bottom", end: "bottom top", scrub: true } });
  });

  /* =================================================================
     PRESENTACIÓN: pizza de pepperoni con albahaca en 3D (Blender + Cycles, blender/pizza_hero.py) en 120 fotogramas con fondo transparente.
     El scroll recorre la secuencia (la sección queda fija mientras tanto; hacia arriba se invierte):
       1. pizza entera y quieta, con vapor suave
       2. el pepperoni y la albahaca se despegan hacia arriba (leve giro y profundidad) y se ve la base
       3. todos vuelven exactamente a su lugar
       4. ya asentados, un trozo se separa hacia afuera y sube un poco, con su propia sombra
       5. el trozo vuelve y la escena queda igual que al inicio
     Carga progresiva: primero el fotograma 1 (también es la imagen fija del HTML y sirve para todo el reposo),
     luego uno de cada 16, 8, 4, 2 y 1;
     mientras tanto se dibuja el fotograma cargado más cercano, así nunca parpadea.
     Con movimiento reducido o ahorro de datos queda el fotograma 1 fijo y la sección no se fija.
  ================================================================= */
  (() => {
    const canvas = $("#introCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const N = 120, VW = 1320, VH = 1104;                       // fotogramas y lienzo del render
    const T_START = 1.0, T_END = 12.2;                         // línea de tiempo (la misma de pizza_hero.py)
    const CX = 650, CY = 600;                                  // centro de la pizza en el lienzo (para el vapor)
    const net = navigator.connection || {};
    const LITE = RM || net.saveData || /(^|-)2g$/.test(net.effectiveType || "");
    const SET = innerWidth <= 900 ? "m" : "d", STEP = SET === "m" ? 2 : 1;   // en celular, uno de cada dos
    const src = i => `assets/hero/${SET}/${String(i).padStart(3, "0")}.webp`;
    const frames = new Array(N + 1);
    const load = i => new Promise(res => { const im = new Image(); im.decoding = "async"; im.onload = () => { frames[i] = im; res(im); }; im.onerror = () => res(null); im.src = src(i); });
    const layer = (w, h, fn) => { const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d")); return c; };
    // vapor: una voluta suave, generada recién la primera vez que se dibuja (el desenfoque del canvas es caro
    // y no debe frenar el arranque) y a la mitad de resolución: igual es borrosa y se ve idéntica
    let wisp = null;
    const makeWisp = () => layer(130, 240, g => {
      // un trazo ondulado y difuminado; se guarda con alfa alto y se dibuja muy tenue (evita bandas)
      g.scale(.5, .5); g.filter = "blur(9px)"; g.lineCap = "round";
      for (let j = 0; j < 3; j++) {
        g.beginPath();
        for (let i = 0; i <= 40; i++) {
          const t = i / 40, x = 130 + Math.sin(t * 4.2 + j * 1.7) * (14 + 46 * t), y = 450 - t * 410;
          i ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        const gr = g.createLinearGradient(0, 450, 0, 40);
        gr.addColorStop(0, "rgba(255,240,225,0)"); gr.addColorStop(.3, "rgba(255,240,225,.5)"); gr.addColorStop(1, "rgba(255,240,225,0)");
        g.strokeStyle = gr; g.lineWidth = 26 + j * 10; g.stroke();
      }
    });
    let k = 1, running = false, raf = 0, ready = false;
    const seq = { t: T_START };
    // en reposo (antes de empezar, entre las dos partes y al final) la pizza es la misma del fotograma 1
    const REST = t => t <= 1.8 || (t >= 6.4 && t <= 7.2) || t >= 11.7;
    const tOf = i => T_START + (i - 1) / (N - 1) * (T_END - T_START);
    const frameAt = t => REST(t) ? 1 : Math.round(1 + (t - T_START) / (T_END - T_START) * (N - 1));
    const nearest = i => {                                     // el fotograma cargado más cercano
      for (let d = 0; d < N; d++) {
        if (frames[i - d]) return frames[i - d];
        if (frames[i + d]) return frames[i + d];
      }
      return null;
    };
    const fit = () => {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
      k = canvas.width / VW;
      if (ready && !running) draw(seq.t, 0);
    };
    const steam = now => {
      wisp = wisp || makeWisp();
      ctx.save(); ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 3; i++) {
        const q = ((now / 7.5) + i / 3) % 1, a = Math.sin(Math.PI * q);
        ctx.globalAlpha = a * .16;
        const x = CX - 150 + i * 150 + Math.sin(now * .6 + i * 2) * 18, y = CY - 60 - q * 230;
        ctx.drawImage(wisp, x - 130, y - 450, 260, 480);
      }
      ctx.restore();
    };
    function draw(t, now) {
      const im = nearest(Math.max(1, Math.min(N, frameAt(t))));
      if (!im) return;
      ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, VW, VH);
      ctx.drawImage(im, 0, 0, VW, VH);
      if (now) steam(now);
    }
    const loop = now => { draw(seq.t, now / 1000); raf = requestAnimationFrame(loop); };
    const play = on => {
      if (on === running) return;
      running = on;
      if (on) raf = requestAnimationFrame(loop);
      else { cancelAnimationFrame(raf); draw(seq.t, 0); }
    };
    load(1).then(first => {
      if (!first) return;                                      // sin secuencia: queda la imagen fija
      ready = true;
      new ResizeObserver(fit).observe(canvas); fit(); draw(seq.t, 0);
      canvas.classList.add("is-ready");
      let visible = true;
      const update = () => play(visible && !LITE && !document.hidden);
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(canvas);
      document.addEventListener("visibilitychange", update);
      reduce.addEventListener?.("change", () => setTimeout(update));
      update();
      if (LITE) return;
      // el resto, de lo grueso a lo fino, de a pocos en paralelo
      const order = [];
      for (const step of [16, 8, 4, 2, 1]) for (let i = 1; i <= N; i += step * STEP) if (!REST(tOf(i)) && !order.includes(i)) order.push(i);
      let next = 0;
      const pump = () => { if (next < order.length) load(order[next++]).then(pump); };
      for (let c = 0; c < 4; c++) pump();
    });
    if (LITE) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.timeline({ delay: .1 })
        .from(".intro__art", { opacity: 0, y: 20, duration: 1.4, ease: "power3.out" }, 0)
        .from(".intro__copy > *", { y: 24, opacity: 0, duration: 1, ease: "power3.out", stagger: .08 }, .3);
      // la sección se fija y el scroll avanza (o retrocede) por la secuencia
      gsap.fromTo(seq, { t: T_START }, {
        t: T_END, ease: "none",
        scrollTrigger: { trigger: ".intro", start: "top top", end: () => "+=" + Math.round(innerHeight * (innerWidth <= 900 ? 2 : 2.6)),
                         pin: true, scrub: .6, anticipatePin: 1, invalidateOnRefresh: true },
        onUpdate: () => { if (!running && ready) draw(seq.t, 0); }
      });
      return () => { seq.t = T_START; if (ready) draw(seq.t, 0); };
    });
  })();

  /* =================================================================
     INIT
  ================================================================= */
  async function init() {
    const first = HF[0].id;
    buildFamily(first);
    geometry();
    placePill(false);
    renderCart(false);
    active = 0; markDots(); setText(0, false);
    await Promise.all(familyAssets(first).map(loadImg));
    // the board settles in and the first dish arrives with a quarter turn when the promotions scroll into view
    if (!RM) {
      items.forEach(it => { it.vis = 0; it.sc = 1.08; it.lift = -30; });
      T.board = -60; T.t = SP; T.lag = SP;
      const parts = [line, buy, ".hero__index", ".hero__controls", "#families", ".hero__kicker"];
      gsap.set([title, tags, ...parts], { opacity: 0 });
      const arrive = () => gsap.timeline()
        .to(T, { board: 0, duration: 2.2, ease: "power3.out" }, 0)
        .to(T, { t: 0, duration: 1.9, ease: "power3.out" }, 0.15)
        .to(T, { lag: 0, duration: 2.3, ease: "power3.out" }, 0.25)
        .to(items, { vis: 1, sc: 1, lift: 0, duration: 1.1, ease: "power3.out", stagger: 0.1 }, 0.3)
        .set([title, tags], { opacity: 1 }, 0.6)
        .from($$(".w > span", title), { yPercent: 110, duration: 1, ease: "power4.out", stagger: 0.08 }, 0.6)
        .from($$("li", tags), { opacity: 0, y: 10, duration: 0.6, ease: "power3.out", stagger: 0.05 }, 0.8)
        .fromTo(parts, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.05 }, 0.4);
      ScrollTrigger.create({ trigger: hero, start: "top 70%", once: true, onEnter: arrive });
    }
    // triggers were created out of page order (the pinned sizes section sits mid-page): recompute in page order
    ScrollTrigger.sort(); ScrollTrigger.refresh();
    idle(() => HF.slice(1).forEach(f => familyAssets(f.id).forEach(loadImg)));
  }
  let rz;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { geometry(); placePill(false); ScrollTrigger.refresh(); }, 120); });
  init();
})();
