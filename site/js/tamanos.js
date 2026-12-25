/* Una receta, tres tamaños. */
"use strict";

/* =================================================================
   STORY: one recipe, three sizes (pinned scrub)
================================================================= */
(() => {
  const legend = $$("#sizesLegend li");
  const mark = i => legend.forEach((li, j) => li.classList.toggle("is-on", j === i));
  mark(0);
  skeleton($("#sizesPizza"));
  const counters = () => $$(".stats dd").forEach(dd => {
    const o = { v: 0 }, n = +dd.dataset.count;
    gsap.to(o, { v: n, duration: dur(1.6), ease: "power2.out", onUpdate: () => { dd.textContent = Math.round(o.v); } });
  });
  ScrollTrigger.create({ trigger: ".story", start: "top 65%", once: true, onEnter: counters });
  const mm = gsap.matchMedia();
  // en pantallas bajas (celular horizontal) la sección no cabe entera: avanza con el scroll normal, sin fijarse, para no cortar los datos
  mm.add({ anima: "(prefers-reduced-motion: no-preference)", baja: "(orientation: landscape) and (max-height: 639px)" }, ctx => {
    if (!ctx.conditions.anima) return;
    const tl = gsap.timeline({
      scrollTrigger: {
        ...(ctx.conditions.baja
          ? { trigger: ".story__visual", start: "top 80%", end: "top 10%" }
          : { trigger: "#storyPin", start: "top top", end: "+=140%", pin: true }),
        scrub: 0.8,
        onUpdate: self => mark(self.progress < 0.36 ? 0 : self.progress < 0.72 ? 1 : 2),
      },
    });
    tl.fromTo("#sizesPizza", { scale: 1, rotate: -8 }, { scale: 32 / 25, rotate: 0, ease: "power2.inOut", duration: 1 })
      .to("#sizesPizza", { scale: 38 / 25, rotate: 6, ease: "power2.inOut", duration: 1 }, ">+0.15")
      .fromTo(".ring--25", { opacity: 1 }, { opacity: 0.25, duration: 0.4 }, 0.6)
      .fromTo(".ring--32", { opacity: 1 }, { opacity: 0.25, duration: 0.4 }, 1.6);
  });
  mm.add("(prefers-reduced-motion: reduce)", () => { gsap.set("#sizesPizza", { scale: 32 / 25 }); mark(1); });
})();
