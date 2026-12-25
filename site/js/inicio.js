/* Arranque: se carga al final. */
"use strict";

/* =================================================================
   INIT
================================================================= */
// sin promociones en data.js: se esconden la sección y sus enlaces, y las otras dos partes de la carta se renumeran
function sinPromos() {
  hero.hidden = true;
  $$('a[href="#promos"]').forEach(a => { (a.closest("li") || a).hidden = true; });
  $(".carta-parts").classList.add("sin-promos");
  [$$(".carta-parts li:not([hidden]) b"), $$(".part-kicker:not(.hero__kicker) b")].forEach(g => g.forEach((b, i) => { b.textContent = "0" + (i + 1); }));
  $(".carta-intro .section-head p").textContent = "Arma tu propia pizza o recorre todas las recetas de la casa.";
}
function initPromos() {
  const first = HF[0].id;
  buildFamily(first);
  geometry();
  placePill(false);
  document.fonts?.ready.then(() => placePill(false));   // con la tipografía cargada cambia el ancho
  active = 0; markDots(); setText(0, false);
  let fotosListas;
  const acercar = () => {
    if (!promosCerca) {
      promosCerca = true;
      fotosEnEspera.splice(0).forEach(fn => fn());
      fotosListas = Promise.all(familyAssets(first).map(loadImg));
      skEspera(platoSk, fotosListas);
      fotosListas.then(() => idle(() => HF.slice(1).forEach(f => familyAssets(f.id).forEach(loadImg))));
    }
    return fotosListas;
  };
  const vigia = new IntersectionObserver(([e]) => { if (e.isIntersecting) { vigia.disconnect(); acercar(); } }, { rootMargin: "1200px 0px" });
  vigia.observe(hero);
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
    ScrollTrigger.create({ trigger: hero, start: "top 70%", once: true, onEnter: () => acercar().then(arrive) });
  }
}
function init() {
  renderCart(false);
  if (HF.length) initPromos(); else sinPromos();
  // triggers were created out of page order (the pinned sizes section sits mid-page): recompute in page order
  ScrollTrigger.sort(); ScrollTrigger.refresh();
}
// Al girar el celular cambia el alto de toda la página: se recuerda la sección que se estaba viendo y se vuelve a ella.
const anchoVista = () => document.documentElement.clientWidth;
let ancho = anchoVista(), lugar = null, tLugar, tVolver = 0;
const guardarLugar = () => {
  if (anchoVista() !== ancho) return;   // girando: el scroll todavía no corresponde a la nueva medida
  const linea = innerHeight * 0.4;
  const s = $$("section, .footer").find(x => { const r = x.getBoundingClientRect(); return r.top <= linea && r.bottom > linea; });
  if (s) { const r = s.getBoundingClientRect(); lugar = { s, f: (linea - r.top) / r.height }; }
};
const volverAlLugar = () => {
  if (!lugar) return;
  const r = lugar.s.getBoundingClientRect();
  window.scrollTo({ top: scrollY + r.top + lugar.f * r.height - innerHeight * 0.4, behavior: "instant" });
};
window.addEventListener("scroll", () => { clearTimeout(tLugar); tLugar = setTimeout(guardarLugar, 120); }, { passive: true });
["touchstart", "wheel"].forEach(ev => window.addEventListener(ev, () => { if (tVolver) { clearTimeout(tVolver); tVolver = 0; ancho = anchoVista(); } }, { passive: true }));
let rz;
window.addEventListener("resize", () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    geometry(); placePill(false); ScrollTrigger.refresh();
    if (anchoVista() === ancho) return;   // solo cambió el alto (barra del navegador o teclado)
    volverAlLugar();
    clearTimeout(tVolver);
    tVolver = setTimeout(() => { tVolver = 0; volverAlLugar(); ancho = anchoVista(); }, 400);   // ScrollTrigger vuelve a medir por su cuenta
  }, 120);
});
init();
window.LISTA = true;   // si algo impide llegar hasta aquí, index.html muestra el aviso .fallo
// enlace directo (…/#reservas): al fijarse las secciones animadas cambia el alto de la página y el salto del navegador se pierde.
// Se repite cuando todo está medido, salvo que el visitante ya se haya movido o esté recargando.
if (location.hash.length > 1 && performance.getEntriesByType("navigation")[0]?.type === "navigate") {
  let movio = false;
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(ev => window.addEventListener(ev, () => { movio = true; }, { once: true, passive: true }));
  const ir = () => { if (!movio) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" }); };
  window.addEventListener("load", () => { ScrollTrigger.refresh(); ir(); setTimeout(ir, 500); });
}
