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
  const html = m.groups.map(g => `<div class="mgroup${g.wide ? " mgroup--wide" : ""}"><h4>${escapeHTML(g.title)}</h4>${g.note ? `<p>${escapeHTML(g.note)}</p>` : ""}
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
