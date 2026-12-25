/* Carrusel «Más que pizza». */
"use strict";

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
    const tag = i < count ? "h3" : "p";   // las copias del carrusel no repiten el título
    const slide = el("div", "swiper-slide", `
      <figure class="sabor">
        <img loading="lazy" decoding="async" draggable="false" alt="${escapeHTML(dish.alt)}">
        <figcaption>
          <${tag} class="sabor__name">${escapeHTML(dish.name)}</${tag}>
          <span class="sabor__rating">
            <span class="sabor__stars" role="img" aria-label="${dish.stars} de 5 estrellas">${star.repeat(dish.stars)}</span>
            <span class="sabor__source">Selección de la casa</span>
          </span>
        </figcaption>
      </figure>`);
    $("img", slide).src = dish.img;
    skeleton($("img", slide));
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
