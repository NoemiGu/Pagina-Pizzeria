/* Una receta, tres tamaños. */
"use strict";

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
