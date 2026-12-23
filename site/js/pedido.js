/* Carrito y avisos. Apagado mientras data.js tenga "pedidos": false. */
"use strict";

/* =================================================================
   CART (local; el pago se completa en Justo)
================================================================= */
const cartEl = $("#cart");
let cart = [];
try { cart = JSON.parse(localStorage.getItem("lantica-cart") || "[]"); } catch { cart = []; }
let cartOpen = false;
function saveCart() { try { localStorage.setItem("lantica-cart", JSON.stringify(cart)); } catch {} }
function addToCart(item) { if (!PEDIDOS) return; cart.push(item); saveCart(); renderCart(true); }
function renderCart(bump) {
  const n = cart.reduce((a, b) => a + b.qty, 0);
  $("#cartCount").textContent = n;
  if (bump && !RM) gsap.fromTo("#cartCount", { scale: 1.5 }, { scale: 1, duration: 0.6, ease: "elastic.out(1,.45)" });
  $("#cartList").innerHTML = cart.map((c, i) => `<li><span>${c.qty} × ${escapeHTML(c.name)}</span><span class="price">${fmt(c.unit * c.qty)}</span><small>${escapeHTML(c.detail)}${c.note ? `. ${escapeHTML(c.note)}` : ""}</small><button type="button" data-rm="${i}">Quitar</button></li>`).join("");
  $("#cartEmpty").hidden = cart.length > 0;
  $("#cartTotal").textContent = fmt(cart.reduce((a, b) => a + b.unit * b.qty, 0));
  $("#cartGo").href = D.order;
}
$("#cartList").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; cart.splice(+b.dataset.rm, 1); saveCart(); renderCart(); });
function openCart() {
  closeDrawer();
  cartOpen = true; lastFocus = document.activeElement;
  cartEl.hidden = false; scrim.hidden = false; document.documentElement.style.overflow = "hidden";
  const mobile = window.innerWidth <= 760;
  gsap.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: dur(0.4) });
  gsap.fromTo(cartEl, mobile ? { yPercent: 100 } : { xPercent: 100 }, { xPercent: 0, yPercent: 0, duration: dur(0.6), ease: "power4.out" });
  setTimeout(() => $("#cClose").focus({ preventScroll: true }), 50);
}
function closeCart() {
  if (!cartOpen) return; cartOpen = false;
  const mobile = window.innerWidth <= 760;
  gsap.to(cartEl, { xPercent: mobile ? 0 : 100, yPercent: mobile ? 100 : 0, duration: dur(0.45), ease: "power3.in", onComplete: () => { cartEl.hidden = true; } });
  gsap.to(scrim, { opacity: 0, duration: dur(0.4), onComplete: () => { if (!drawerOpen) scrim.hidden = true; } });
  document.documentElement.style.overflow = "";
  lastFocus?.focus?.({ preventScroll: true });
}
$("#openCart").addEventListener("click", openCart);
$("#cClose").addEventListener("click", closeCart);

const toastEl = $("#toast"); let toastTl;
function toast(msg) {
  toastEl.textContent = msg; toastTl?.kill();
  toastTl = gsap.timeline()
    .fromTo(toastEl, { yPercent: 140, opacity: 0 }, { yPercent: 0, opacity: 1, duration: dur(0.5), ease: "power3.out" })
    .to(toastEl, { yPercent: 140, opacity: 0, duration: dur(0.4), ease: "power2.in" }, "+=2.4");
}
