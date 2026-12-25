/* Panel con el detalle de una pizza. */
"use strict";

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
  if (!fromHero) { dImg.removeAttribute("src"); dImg.src = p.img || p.thumb; dImg.alt = `Pizza ${p.name}`; skeleton(dImg); }   // sin src primero: no queda a la vista la pizza anterior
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
