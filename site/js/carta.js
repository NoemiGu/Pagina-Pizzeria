/* Carta completa. */
"use strict";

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
    <img class="row__thumb" src="${p.thumb}" alt="Pizza ${escapeHTML(p.name)}" loading="lazy">
    <span class="row__name">${escapeHTML(p.name)}</span>
    <span class="row__ing">${escapeHTML(p.tags.join(", "))}</span>
    <span class="row__prices">${prices}</span></button>`;
}).join("");
$$(".row__thumb", rowsWrap).forEach(t => skeleton(t));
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

// foto que sigue al cursor sobre las pizzas y sobre el resto de la carta (solo con ratón)
(() => {
  const fl = $("#indexFloat"), more = $("#morePanel"), ITEM = "#indexRows .row, #morePanel .mitem[data-img]";
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const xTo = gsap.quickTo(fl, "x", { duration: 0.55, ease: "power3" });
  const yTo = gsap.quickTo(fl, "y", { duration: 0.55, ease: "power3" });
  const rTo = gsap.quickTo(fl, "rotation", { duration: 0.8, ease: "power3" });
  let lastX = 0, cur = null, shown = false;
  const hide = () => { if (cur === null) return; cur = null; shown = false; fl.onload = fl.onerror = null; skQuitar(fl); gsap.to(fl, { opacity: 0, scale: 0.85, duration: dur(0.25), overwrite: "auto" }); };
  function show(item) {
    cur = item;
    const foto = item.dataset.img, src = foto || cartaList[+item.dataset.i].thumb, pre = new Image();
    const aparecer = () => {
      fl.classList.remove("foto-falla"); fl.src = src; fl.classList.toggle("is-foto", !!foto); shown = true;
      gsap.to(fl, { opacity: 1, scale: 1, duration: dur(0.35), ease: "power3.out", overwrite: "auto" });
    };
    let conSilueta = false;
    // espera la foto: nunca se ve la del plato anterior; si demora, muestra su silueta
    const t = setTimeout(() => { if (cur === item) { conSilueta = true; fl.removeAttribute("src"); aparecer(); skeleton(fl); } }, 150);
    pre.src = src;
    pre.decode().then(() => {
      clearTimeout(t);
      if (cur === item && !conSilueta) { fl.onload = fl.onerror = null; skQuitar(fl); aparecer(); }
    }).catch(() => { clearTimeout(t); if (cur === item) hide(); });
  }
  function follow(e) {
    const w = cur.dataset.img ? 240 : 280, h = cur.dataset.img ? 240 : 200;
    const x = e.clientX + 30 + w > innerWidth - 12 ? e.clientX - 30 - w : e.clientX + 30; // sin espacio a la derecha, pasa a la izquierda
    const y = clamp(e.clientY - 110, 12, Math.max(12, innerHeight - h - 12));
    if (shown) { xTo(x); yTo(y); } else { xTo(x, x); yTo(y, y); lastX = e.clientX; } // al aparecer, ya está junto al cursor y derecha
    rTo(clamp((e.clientX - lastX) * 0.6, -10, 10)); lastX = e.clientX;
  }
  // Al girar la rueda, las filas se mueven sin que se mueva el cursor: se revisa también al hacer scroll.
  let px = -1, py = -1, raf = 0;
  const check = () => {
    raf = 0;
    const under = px < 0 ? null : document.elementFromPoint(px, py);
    if (!under || under.closest(ITEM) !== cur) hide();
  };
  document.addEventListener("pointermove", e => {
    px = e.clientX; py = e.clientY;
    const item = e.target.closest?.(ITEM);
    if (!item) { hide(); return; }
    if (item !== cur) show(item);
    follow(e);
  }, { passive: true });
  window.addEventListener("scroll", () => { if (cur !== null && !raf) raf = requestAnimationFrame(check); }, { passive: true });
  [rowsWrap, more, document].forEach(z => z.addEventListener("pointerleave", hide));
  window.addEventListener("blur", hide);
  [filter, $("#moreTabs")].forEach(z => z.addEventListener("click", hide));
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
  const html = m.groups.map(g => `<div class="mgroup${g.wide ? " mgroup--wide" : ""}"><h4>${escapeHTML(g.title)}</h4>${g.note ? `<p>${escapeHTML(g.note)}</p>` : ""}
    <div class="mgroup__items">${g.items.map(it => `<div class="mitem"${it.img ? ` data-img="${it.img}"` : ""}>${it.img ? `<img class="mitem__thumb" src="${it.img}" alt="" width="64" height="64" loading="lazy" decoding="async">` : ""}<a class="mitem__name" href="${it.url}" target="_blank" rel="noopener">${escapeHTML(it.name)}</a><span class="mitem__price">${fmt(it.price)}</span>${it.desc ? `<span class="mitem__desc">${escapeHTML(it.desc)}</span>` : ""}</div>`).join("")}</div></div>`).join("");
  const put = () => { morePanel.style.setProperty("--cols", cols); morePanel.style.setProperty("--cols-md", Math.min(cols, 2)); morePanel.innerHTML = html; $$(".mitem__thumb", morePanel).forEach(t => skeleton(t)); };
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
