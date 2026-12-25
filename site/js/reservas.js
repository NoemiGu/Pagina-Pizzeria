/* Formulario de reservas. */
"use strict";

/* --- reservas: table booking, sent to the chosen local --- */
(() => {
  const f = $("#reservaForm"), err = $("#reservaError"), hint = $("#reservaHint"), send = $("#reservaSend"), note = $("#reservaNote"), photo = $("#reservaPhoto"), marco = photo.parentElement;
  const ICON_WA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.2-3.6A8 8 0 1 1 8 19.1L4 20Z"/><path d="M9 9.2c0 3 2.6 5.8 5.8 5.8l1-1.4-1.9-.9-.8.8a4.5 4.5 0 0 1-2.4-2.4l.8-.8-.9-1.9L9 9.2Z"/></svg>`;
  const ICON_TEL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2Z"/></svg>`;
  $("#reservaStores").innerHTML = D.stores.map(s => `<button type="button" class="rstore" data-reserve="${s.id}">
      <b>${escapeHTML(s.name)}</b><span>${escapeHTML(s.address)}</span>
      <small>${s.whatsapp ? ICON_WA + "Confirmación por WhatsApp" : ICON_TEL + "Confirmación por teléfono"}</small></button>`).join("");
  const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  $("#reservaLocal").insertAdjacentHTML("beforeend", D.stores.map((s, i) =>
    `<label><input type="radio" name="local" value="${s.id}" ${i === 0 ? "checked" : ""}><span><b>${escapeHTML(s.name)}</b><i>${escapeHTML(s.address)}</i></span></label>`).join(""));
  const pad = n => String(n).padStart(2, "0");
  const MESES = 3;   // con cuánta anticipación se puede reservar
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const t = new Date();
  f.fecha.min = iso(t);
  f.fecha.max = iso(new Date(t.getFullYear(), t.getMonth() + MESES, t.getDate()));
  const store = () => D.stores.find(s => s.id === f.local.value);
  function sync() {
    const s = store(), r = s.reserve;
    f.hora.min = r.from; f.hora.max = r.to;
    hint.textContent = `${r.daysText[0].toUpperCase() + r.daysText.slice(1)}, de ${r.from} a ${r.to} hrs.`;
    send.innerHTML = label(s);
    resetNote(s);
    $$(".rstore").forEach(b => b.classList.toggle("is-on", b.dataset.reserve === s.id));
    if (photo.getAttribute("src") !== s.photo) {
      photo.classList.add("is-swap");
      skPoner(marco);
      const img = new Image();
      img.onload = () => { if (store() !== s) return; photo.src = img.src; photo.classList.remove("is-swap", "foto-falla"); skQuitar(marco); };
      img.onerror = () => { if (store() !== s) return; skQuitar(marco); fotoFalla(photo); photo.classList.remove("is-swap"); };
      img.src = s.photo;
    } else { photo.classList.remove("is-swap"); skeleton(photo, marco); }
    photo.alt = `Fachada de ${s.name}, ${s.address}`;
    clearErrors();
  }
  // aviso bajo el botón: explica cómo se confirma; tras reservar pasa a confirmación (.is-ok)
  const resetNote = s => {
    note.classList.remove("is-ok");
    note.textContent = s.whatsapp ? "Se abrirá WhatsApp con tu reserva lista para enviar." : `${s.name} confirma las reservas por teléfono.`;
  };
  const label = s => s.whatsapp ? ICON_WA + "Reservar por WhatsApp" : ICON_TEL + `Llamar al ${phoneText(s.phone)}`;
  // errores: el campo queda marcado (aria-invalid) y el mensaje se lee en voz alta (role=alert)
  function clearErrors() { $$("[aria-invalid]", f).forEach(i => i.removeAttribute("aria-invalid")); err.textContent = ""; }
  function fail(names, msg) {
    clearErrors();
    if (note.classList.contains("is-ok")) resetNote(store());
    [].concat(names).forEach(n => f[n].setAttribute("aria-invalid", "true"));
    err.textContent = msg;
    f[[].concat(names)[0]].focus();
  }
  // al corregir un campo se quita su marca; el mensaje se va cuando no queda ninguno
  f.addEventListener("input", e => {
    if (note.classList.contains("is-ok")) resetNote(store());   // cambió un dato: el enlace del aviso ya no corresponde
    if (!e.target.hasAttribute("aria-invalid")) return;
    e.target.removeAttribute("aria-invalid");
    if (!$("[aria-invalid]", f)) err.textContent = "";
  });
  // teléfono chileno: 9 dígitos, con o sin +56; se aceptan espacios, guiones y paréntesis
  const phoneOk = v => /^(\+?56)?\d{9}$/.test(v.replace(/[\s().-]/g, ""));
  f.addEventListener("change", e => { if (e.target.name === "local") sync(); });
  f.addEventListener("click", e => {
    const b = e.target.closest("[data-step]"); if (!b) return;
    f.personas.value = Math.min(40, Math.max(1, (+f.personas.value || 0) + +b.dataset.step));
    f.personas.dispatchEvent(new Event("input", { bubbles: true }));
  });
  sync();
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-reserve]"); if (!a) return;
    const r = f.querySelector(`input[name="local"][value="${a.dataset.reserve}"]`);
    if (r) { r.checked = true; sync(); }
  });
  f.addEventListener("submit", e => {
    e.preventDefault();
    if (send.classList.contains("is-busy")) return;
    const s = store(), r = s.reserve;
    const miss = ["nombre", "telefono", "fecha", "hora", "personas"].filter(n => !f[n].value.trim());
    if (miss.length) return fail(miss, "Completa nombre, teléfono, fecha, hora y número de personas.");
    if (f.nombre.value.trim().length < 2 || !/\p{L}/u.test(f.nombre.value)) return fail("nombre", "Escribe tu nombre para la reserva.");
    if (!phoneOk(f.telefono.value)) return fail("telefono", "Revisa el teléfono: son 9 dígitos, por ejemplo +56 9 1234 5678.");
    const [y, m, d] = f.fecha.value.split("-").map(Number), day = new Date(y, m - 1, d);
    if (f.fecha.value < f.fecha.min) return fail("fecha", "Elige una fecha desde hoy en adelante.");
    if (f.fecha.value > f.fecha.max) return fail("fecha", `Recibimos reservas con hasta ${MESES} meses de anticipación.`);
    if (!r.days.includes(day.getDay())) return fail("fecha", `${s.name} recibe reservas ${r.daysText}. El ${DAYS[day.getDay()]} está cerrado.`);
    if (f.hora.value < r.from || f.hora.value > r.to) return fail("hora", `En ${s.name} reservamos entre ${r.from} y ${r.to} horas.`);
    const ahora = new Date();
    if (day.toDateString() === ahora.toDateString() && f.hora.value <= `${pad(ahora.getHours())}:${pad(ahora.getMinutes())}`) return fail("hora", "Esa hora ya pasó. Elige una más tarde u otro día.");
    const n = +f.personas.value;
    if (!Number.isInteger(n) || n < 1 || n > 40) return fail("personas", "Indica entre 1 y 40 personas. Para grupos más grandes, llámanos.");
    clearErrors();
    // estado de envío: el botón se bloquea un momento mientras se abre WhatsApp o el teléfono
    send.classList.add("is-busy"); send.setAttribute("aria-disabled", "true");
    send.innerHTML = (s.whatsapp ? ICON_WA + "Abriendo WhatsApp…" : ICON_TEL + "Abriendo el teléfono…");
    setTimeout(() => { send.classList.remove("is-busy"); send.removeAttribute("aria-disabled"); send.innerHTML = label(store()); }, 1800);
    note.classList.add("is-ok");
    const fecha = `${DAYS[day.getDay()]} ${d}/${m}/${y}`;
    if (s.whatsapp) {
      const detalle = f.detalle.value.trim();
      const msg = `Hola ${s.name}, soy ${f.nombre.value.trim()}. Quiero reservar una mesa para ${n} ${n === 1 ? "persona" : "personas"} el ${fecha} a las ${f.hora.value}.${detalle ? " " + detalle + (/[.!?…]$/.test(detalle) ? "" : ".") : ""} Mi teléfono: ${f.telefono.value.trim()}.`;
      const url = `https://wa.me/${s.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
      window.open(url, "_blank", "noopener");   // el navegador no informa si la bloqueó: por eso el aviso trae el enlace
      note.innerHTML = `Tu reserva está lista: envía el mensaje en WhatsApp para confirmarla. <a href="${escapeHTML(url)}" target="_blank" rel="noopener">¿No se abrió? Toca aquí</a>`;
    } else {
      note.textContent = `Llama y pide tu mesa para ${n} el ${fecha} a las ${f.hora.value}.`;
      window.location.href = `tel:${s.phone}`;
    }
  });
})();
