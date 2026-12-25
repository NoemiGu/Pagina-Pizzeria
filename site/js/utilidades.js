/* Base común: datos, atajos, formato de precios y precarga de imágenes. Se carga antes que las demás secciones. */
"use strict";

const D = window.LANTICA;
// carrito de compras: apagado mientras data.js tenga "pedidos": false
const PEDIDOS = D.pedidos !== false;
if (!PEDIDOS) document.documentElement.classList.add("sin-pedidos");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const CLP = new Intl.NumberFormat("es-CL");                 // one formatter for every price (toLocaleString builds a new one per call)
const fmt = n => "$" + CLP.format(Math.round(n));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mod = (n, m) => ((n % m) + m) % m;
const SIZE_NAME = { "25": "Individual", "32": "Mediana", "38": "Familiar" };
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
let RM = reduce.matches;
reduce.addEventListener?.("change", e => { RM = e.matches; });
const dur = d => (RM ? 0.001 : d);
const famName = id => D.families.find(f => f.id === id)?.name || "";
// the turntable shows promotions; the full menu lives in the carta below
const HI = D.promos || [], HF = (D.promoFamilies || []).filter(f => HI.some(p => p.family === f.id));   // sin las categorías vacías
const heroFamName = id => HF.find(f => f.id === id)?.name || "";
const defaultSize = p => (p.sizes["32"] ? "32" : Object.keys(p.sizes)[0]);
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------------------------------------------------------------
   Preload: first family now, the rest when the browser is idle
--------------------------------------------------------------- */
const imgCache = new Map();
function loadImg(src) {
  if (!src) return Promise.resolve();
  if (imgCache.has(src)) return imgCache.get(src);
  const im = new Image(); im.decoding = "async"; im.src = src;
  const p = (im.decode ? im.decode() : new Promise(r => { im.onload = r; })).catch(() => {});
  imgCache.set(src, p); return p;
}

/* ---------------------------------------------------------------
   Silueta (skeleton) mientras carga una foto. Brilla solo si está a la vista.
--------------------------------------------------------------- */
const skVista = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle("sk--brilla", e.isIntersecting)));
const skPoner = box => { box.classList.add("sk"); skVista.observe(box); };
const skQuitar = box => { skVista.unobserve(box); box.classList.remove("sk", "sk--brilla"); };
// foto que no cargó: se cambia por una vacía y el dibujo lo pone .foto-falla (base.css); el texto alternativo se conserva
const FOTO_VACIA = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";
function fotoFalla(img) { img.onload = img.onerror = null; img.classList.add("foto-falla"); img.src = FOTO_VACIA; }
function skeleton(img, box = img) { // box: el marco que muestra la silueta, si no es la propia foto
  if (img.getAttribute("src") === FOTO_VACIA) return;
  img.classList.remove("foto-falla");
  if (img.complete && img.getAttribute("src") && !img.naturalWidth) { skQuitar(box); fotoFalla(img); return; }   // ya había fallado
  if (img.complete && img.naturalWidth) { skQuitar(box); return; }
  skPoner(box);
  img.onerror = () => { skQuitar(box); fotoFalla(img); };
  img.onload = () => {
    const seVio = box.classList.contains("sk--brilla");
    skQuitar(box);
    if (seVio && !RM && img.naturalWidth) img.animate([{ opacity: 0.25 }, {}], { duration: 350, easing: "ease-out" });
  };
}
// para varias fotos que entran juntas: la silueta aparece solo si la espera se nota
function skEspera(box, lista, espera = 150) {
  const t = setTimeout(skPoner, espera, box);
  lista.then(() => { clearTimeout(t); skQuitar(box); });
}
const familyAssets = fid => HI.filter(p => p.family === fid)
  .flatMap(p => [p.img, ...p.props.map(n => `assets/props/${n}.webp`)]);
const idle = window.requestIdleCallback || (fn => setTimeout(fn, 600));

gsap.registerPlugin(ScrollTrigger);   // al final: si la animación no carga, lo de arriba (y las reservas) sigue funcionando
