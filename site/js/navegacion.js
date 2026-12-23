/* Menú y aparición de títulos al hacer scroll. */
"use strict";

/* =================================================================
   SCROLL REVEALS (section heads only — one gesture per section)
================================================================= */
$$(".reveal").forEach(h => {
  const parts = h.innerHTML.split(/<br\s*\/?>/i);
  h.innerHTML = parts.map(p => `<span class="ln"><span>${p}</span></span>`).join(" ");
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
// Transparente durante el horno; se oscurece al llegar a la primera sección (refreshPriority bajo: se calcula después del pin del horno).
ScrollTrigger.create({ trigger: "#locales", start: () => "top " + nav.offsetHeight + "px", end: "max", refreshPriority: -1, onToggle: self => nav.classList.toggle("is-solid", self.isActive) });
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
