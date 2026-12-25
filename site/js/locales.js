/* Historia y locales. */
"use strict";

/* =================================================================
   LOCALES + FORM
================================================================= */
const phoneText = ph => ph.replace(/^\+56(9|41)(\d{3,4})(\d{4})$/, "+56 $1 $2 $3");
// each local is one chapter of the story: photo, the year it opened, then the details
// rutas completas y literales: herramientas/bundle.py las necesita así para incrustarlas
const PHOTO = {
  restaurante: ["assets/locales/angol-salon-800.webp", "assets/locales/angol-salon-1400.webp"],
  express: ["assets/locales/orompello-salon-800.webp", "assets/locales/orompello-salon-1400.webp"],
};
$("#stores").innerHTML = D.stores.map(s => `<article class="store" aria-labelledby="store-${s.id}">
    <figure class="store__media">
      <div class="store__frame"><img src="${PHOTO[s.id][0]}" srcset="${PHOTO[s.id][0]} 800w, ${PHOTO[s.id][1]} 1400w" sizes="(min-width: 900px) 62vw, 100vw" alt="${escapeHTML(s.photoAlt)}" width="1400" height="1050" loading="lazy" decoding="async"></div>
      <figcaption class="store__plate">${escapeHTML(s.street)}</figcaption>
    </figure>
    <div class="store__body">
      <p class="store__year"><span class="sr-only">Desde </span>${escapeHTML(s.year)}</p>
      <div class="store__card">
        <p class="store__tag">${escapeHTML(s.tagline)}</p>
        <h3 id="store-${s.id}">${escapeHTML(s.name)}</h3>
        <p class="store__story">${escapeHTML(s.story)}</p>
        <dl class="store__facts">
          <div><dt>Dirección</dt><dd>${escapeHTML(s.address)}</dd></div>
          <div><dt>Teléfono</dt><dd><a href="tel:${s.phone}">${phoneText(s.phone)}</a></dd></div>
          <div><dt>Horario</dt><dd>${s.hours.map(escapeHTML).join("<br>")}</dd></div>
        </dl>
        <div class="store__links">
          <a class="btn btn--fire store__go" href="#reservas" data-reserve="${s.id}">Reservar mesa</a>
          <a class="store__link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address + ", Chile")}" target="_blank" rel="noopener">Cómo llegar</a>
          ${s.whatsapp ? `<a class="store__link" href="https://wa.me/${s.whatsapp.replace(/\D/g, "")}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
        </div>
      </div>
    </div></article>`).join("");
$$(".store__frame img").forEach(i => skeleton(i));
$("#footLinks").innerHTML = `${PEDIDOS ? `<a href="${D.order}" target="_blank" rel="noopener">Pedir en línea</a>` : ""}<a href="${D.instagram}" target="_blank" rel="noopener">Instagram</a><a href="${D.facebook}" target="_blank" rel="noopener">Facebook</a>`;
