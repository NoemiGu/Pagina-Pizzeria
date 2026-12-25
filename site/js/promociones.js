/* Promociones: tabla giratoria (2D, sin WebGL). La tabla es un círculo proyectado (scaleY = K)
   y cada pizza recorre esa elipse. Todo se anima con transform/opacity. */
"use strict";

/* =================================================================
   TURNTABLE
================================================================= */
const hero = $("#promos"), stage = $("#stage"), board = $("#board"), edge = $("#boardEdge"), dishesLayer = $("#dishes");
const platoSk = el("div", "stage__sk"); dishesLayer.before(platoSk);   // silueta de la pizza del frente
skeleton($("img", board));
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
    Rb = W * 1.25; dishW = Math.min(W * 0.84, H * 0.4 / K); r = Rb * 0.52; ax = W * 0.5; ay = Math.max(H * 0.37, 140 + dishW * K / 2); alpha = 0; // 140: debajo de las pestañas
  } else {
    Rb = clamp(W * 0.6, 560, 1200); dishW = Math.min(W * 0.36, (H * 0.6) / K); r = Rb * 0.62; ax = W * 0.655; ay = H * 0.565; alpha = 32;
  }
  const ar = alpha * Math.PI / 180;
  const cx = ax - r * Math.sin(ar), cy = ay - r * K * Math.cos(ar);
  const sActive = depthScale((Math.cos(ar) + 1) / 2);
  G = { W, H, mobile, Rb, cx, cy, ax, ay, alpha, sActive, dishW, r, thick: Math.max(10, Rb * 0.03), shx: dishW * 0.045, shy: dishW * K * 0.085 };
  board.style.width = board.style.height = edge.style.width = edge.style.height = 2 * Rb + "px";
  Object.assign(platoSk.style, { left: ax - dishW / 2 + "px", top: ay - dishW * K / 2 + "px", width: dishW + "px", height: dishW * K + "px" });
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

// las fotos se piden cuando la sección se acerca (ver inicio.js); antes quedan en espera
let promosCerca = false;
const fotosEnEspera = [];
const pedirFoto = fn => { if (promosCerca) fn(); else fotosEnEspera.push(fn); };
function buildFamily(fid) {
  dishesLayer.innerHTML = "";
  const list = HI.filter(p => p.family === fid);
  SP = 360 / list.length;
  items = list.map((p, i) => {
    const dish = el("div", "dish");
    const img = el("img"); img.alt = ""; img.draggable = false;
    const shade = el("div", "dish__shade");
    img.onerror = () => fotoFalla(img);
    pedirFoto(() => { img.src = p.img; shade.style.webkitMaskImage = shade.style.maskImage = `url(${p.img})`; });
    dish.append(img, shade);
    const shadow = el("div", "dish-shadow");
    const props = p.props.slice(0, 2).map((name, j) => {
      const e = el("div", "prop"); const im = el("img"); im.onerror = () => { e.hidden = true; }; pedirFoto(() => { im.src = `assets/props/${name}.webp`; }); im.alt = ""; im.draggable = false; e.append(im);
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
  // el espacio va dentro de cada palabra: no se ve, pero separa el texto para buscadores y lectores de pantalla
  return name.split(" ").map(w => `<span class="w"><span>${escapeHTML(w)}</span> </span>`).join("");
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
function placePill(animate, fi = famIdx) {
  const b = $(`[data-f="${fi}"]`, famWrap);
  if (!b) return;
  gsap.to(famPill, { x: b.offsetLeft, width: b.offsetWidth, duration: animate ? dur(0.6) : 0, ease: "power3.inOut" });
}
famWrap.addEventListener("click", e => { const b = e.target.closest("button[data-f]"); if (b) switchFamily(+b.dataset.f); });
famWrap.addEventListener("keydown", e => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const n = mod(famIdx + (e.key === "ArrowRight" ? 1 : -1), HF.length);
  switchFamily(n); $(`[data-f="${n}"]`, famWrap).focus({ preventScroll: true }); e.preventDefault();
});
// marca la categoría y la centra moviendo solo su fila (scrollIntoView también corría la sección completa en móvil)
function markFamily(fi) {
  const b = $(`[data-f="${fi}"]`, famWrap);
  $$("button[data-f]", famWrap).forEach(x => x.setAttribute("aria-selected", x === b ? "true" : "false"));
  placePill(true, fi);
  famWrap.scrollTo({ left: b.offsetLeft - (famWrap.clientWidth - b.offsetWidth) / 2, behavior: RM ? "auto" : "smooth" });
}
let switching = false, nextFam = null;   // nextFam: categoría tocada mientras otra todavía está entrando
async function switchFamily(fi) {
  if (switching) { nextFam = fi; markFamily(fi); return; }
  if (fi === famIdx) return;
  switching = true;
  famIdx = fi;
  markFamily(fi);
  const fid = HF[fi].id;
  const ready = Promise.all(familyAssets(fid).map(loadImg));
  skEspera(platoSk, ready, 520);   // cuando ya salieron las pizzas anteriores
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
  if (nextFam !== null) { const n = nextFam; nextFam = null; switchFamily(n); }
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
