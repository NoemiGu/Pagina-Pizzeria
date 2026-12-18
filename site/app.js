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
  const fmt = n => "$" + Math.round(n).toLocaleString("es-CL");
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
    const html = m.groups.map(g => `<div class="mgroup"><h3>${escapeHTML(g.title)}</h3>${g.note ? `<p>${escapeHTML(g.note)}</p>` : ""}
      ${g.items.map(it => `<div class="mitem"><a class="mitem__name" href="${it.url}" target="_blank" rel="noopener">${escapeHTML(it.name)}</a><span class="mitem__price">${fmt(it.price)}</span>${it.desc ? `<span class="mitem__desc">${escapeHTML(it.desc)}</span>` : ""}</div>`).join("")}</div>`).join("");
    if (!animate) { morePanel.innerHTML = html; return; }
    gsap.to(morePanel, { opacity: 0, y: 10, duration: dur(0.2), onComplete: () => {
      morePanel.innerHTML = html;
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
  $("#stores").innerHTML = D.stores.map(s => `<article class="store fade">
      <p class="store__since">${escapeHTML(s.since)}</p>
      <h3>${escapeHTML(s.name)}</h3>
      <p class="store__story">${escapeHTML(s.story)}</p>
      <dl class="store__facts">
        <div><dt>Dirección</dt><dd>${escapeHTML(s.address)}</dd></div>
        <div><dt>Teléfono</dt><dd><a href="tel:${s.phone}">${phoneText(s.phone)}</a></dd></div>
        <div><dt>Horario</dt><dd>${s.hours.map(escapeHTML).join("<br>")}</dd></div>
      </dl>
      <div class="store__links"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address + ", Chile")}" target="_blank" rel="noopener">Cómo llegar</a>
      ${s.whatsapp ? `<a href="https://wa.me/${s.whatsapp.replace(/\D/g, "")}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
      <a href="#reservas" data-reserve="${s.id}">Reservar aquí</a></div></article>`).join("");
  $("#footLinks").innerHTML = `${PEDIDOS ? `<a href="${D.order}" target="_blank" rel="noopener">Pedir en línea</a>` : ""}<a href="${D.instagram}" target="_blank" rel="noopener">Instagram</a><a href="${D.facebook}" target="_blank" rel="noopener">Facebook</a>`;

  /* --- reservas: table booking, sent to the chosen local --- */
  (() => {
    const f = $("#reservaForm"), err = $("#reservaError"), hint = $("#reservaHint"), send = $("#reservaSend");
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
      hint.textContent = `Reservas ${r.daysText}, de ${r.from} a ${r.to} horas.`;
      send.textContent = s.whatsapp ? "Reservar por WhatsApp" : `Llamar al ${phoneText(s.phone)}`;
      err.textContent = "";
    }
    f.addEventListener("change", e => { if (e.target.name === "local") sync(); });
    sync();
    document.addEventListener("click", e => {
      const a = e.target.closest("[data-reserve]"); if (!a) return;
      const r = f.querySelector(`input[name="local"][value="${a.dataset.reserve}"]`);
      if (r) { r.checked = true; sync(); }
    });
    f.addEventListener("submit", e => {
      e.preventDefault();
      const s = store(), r = s.reserve;
      const miss = ["nombre", "telefono", "fecha", "hora", "personas"].filter(n => !f[n].value.trim());
      if (miss.length) { err.textContent = "Completa nombre, teléfono, fecha, hora y número de personas."; f[miss[0]].focus(); return; }
      const [y, m, d] = f.fecha.value.split("-").map(Number), day = new Date(y, m - 1, d);
      if (f.fecha.value < f.fecha.min) { err.textContent = "Elige una fecha desde hoy en adelante."; f.fecha.focus(); return; }
      if (!r.days.includes(day.getDay())) { err.textContent = `${s.name} recibe reservas ${r.daysText}. El ${DAYS[day.getDay()]} está cerrado.`; f.fecha.focus(); return; }
      if (f.hora.value < r.from || f.hora.value > r.to) { err.textContent = `En ${s.name} reservamos entre ${r.from} y ${r.to} horas.`; f.hora.focus(); return; }
      const n = +f.personas.value;
      if (!(n >= 1 && n <= 40)) { err.textContent = "Indica entre 1 y 40 personas. Para grupos más grandes, llámanos."; f.personas.focus(); return; }
      err.textContent = "";
      const fecha = `${DAYS[day.getDay()]} ${d}/${m}/${y}`;
      if (s.whatsapp) {
        const msg = `Hola ${s.name}, soy ${f.nombre.value.trim()}. Quiero reservar una mesa para ${n} ${n === 1 ? "persona" : "personas"} el ${fecha} a las ${f.hora.value}.${f.detalle.value.trim() ? " " + f.detalle.value.trim() + "." : ""} Mi teléfono: ${f.telefono.value.trim()}.`;
        window.open(`https://wa.me/${s.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
      } else {
        hint.textContent = `Llama y pide tu mesa para ${n} el ${fecha} a las ${f.hora.value}.`;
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
  ScrollTrigger.create({ start: 40, end: "max", onToggle: self => nav.classList.toggle("is-solid", self.isActive) });
  gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
    $$(".reveal").forEach(h => gsap.from($$(".ln > span", h), { yPercent: 105, duration: 1.1, ease: "power4.out", stagger: 0.09, scrollTrigger: { trigger: h, start: "top 85%" } }));
    $$(".fade").forEach(f => gsap.from(f, { opacity: 0, y: 24, duration: 1, ease: "power3.out", scrollTrigger: { trigger: f, start: "top 88%" } }));
    gsap.from(".index", { opacity: 0, y: 30, duration: 1, ease: "power3.out", scrollTrigger: { trigger: ".index", start: "top 85%" } });
    // the board in "Arma tu pizza" turns slowly as you scroll past it
    gsap.fromTo("#armaDisc", { rotate: -25 }, { rotate: 30, ease: "none", scrollTrigger: { trigger: ".arma", start: "top bottom", end: "bottom top", scrub: true } });
  });

  /* =================================================================
     PRESENTACIÓN: the board and the house pizza arrive, then drift with scroll
  ================================================================= */
  gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
    gsap.timeline({ delay: 0.1 })
      .from(".intro__board", { rotate: -40, scale: 0.9, opacity: 0, duration: 1.8, ease: "power3.out" }, 0)
      .from(".intro__pizza", { y: -60, rotate: -25, opacity: 0, duration: 1.4, ease: "power3.out" }, 0.3)
      .from(".intro__shadow", { opacity: 0, duration: 1.2 }, 0.5)
      .from(".intro__prop", { y: -40, opacity: 0, rotate: -15, duration: 1, ease: "back.out(1.6)", stagger: 0.12 }, 0.8)
      .from(".intro__copy > *", { y: 24, opacity: 0, duration: 1, ease: "power3.out", stagger: 0.08 }, 0.4);
    gsap.to(".intro__art", { yPercent: 12, ease: "none", scrollTrigger: { trigger: ".intro", start: "top top", end: "bottom top", scrub: true } });
    gsap.to(".intro__pizza", { rotate: 25, ease: "none", scrollTrigger: { trigger: ".intro", start: "top top", end: "bottom top", scrub: true } });
  });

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
