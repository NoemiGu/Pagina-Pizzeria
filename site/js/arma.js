/* Arma tu pizza. */
"use strict";

/* =================================================================
   ARMA TU PIZZA
================================================================= */
(() => {
  const B = D.builder;
  let size = "32";
  const chosen = new Map(); // name -> group
  // the same ingredient is spelled differently per size (Champiñón / Champiñones, Tocino / Panceta)
  const same = s => { const n = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/(es|s)$/, ""); return n === "panceta" ? "tocino" : n; };
  const isChosen = name => [...chosen.keys()].some(k => same(k) === same(name));
  const sizesFs = $("#armaSizes"), groupsWrap = $("#armaGroups");
  sizesFs.insertAdjacentHTML("beforeend", ["25", "32", "38"].map(s => `<label><input type="radio" name="asize" value="${s}" ${s === size ? "checked" : ""}><span class="sz"><b>${s} cm</b><span>${SIZE_NAME[s]}</span><em>desde ${fmt(B[s].price)}</em></span></label>`).join(""));
  function renderGroups() {
    const cfg = B[size];
    groupsWrap.innerHTML = cfg.groups.map((g, gi) => {
      const single = g.max === 1;
      const rule = g.name === "Base" ? "Elige una" : g.max && g.max > 1 ? `Hasta ${g.max}` : g.name === "Doble masa" ? "Opcional" : "Sin límite";
      return `<fieldset class="agroup" data-g="${gi}"><legend>${escapeHTML(g.name)} <small>${rule}${g.note && PEDIDOS ? `. ${escapeHTML(g.note)}` : ""}</small></legend><div class="chips">
        ${g.options.map(o => `<label class="chip"><input type="${single && g.name === "Base" ? "radio" : "checkbox"}" name="g${gi}" value="${escapeHTML(o.name)}" data-price="${o.price}" ${isChosen(o.name) || (g.name === "Base" && !hasBase(g) && o === g.options[0]) ? "checked" : ""}><span>${escapeHTML(o.name)}${o.price ? ` <i>+${fmt(o.price)}</i>` : ""}</span></label>`).join("")}
      </div><p class="agroup__msg" aria-live="polite"></p></fieldset>`;
    }).join("");
    // sync chosen with what exists in this size
    const valid = new Set();
    $$("input:checked", groupsWrap).forEach(i => valid.add(i.value));
    [...chosen.keys()].forEach(k => { if (!valid.has(k)) chosen.delete(k); });
    $$("input:checked", groupsWrap).forEach(i => chosen.set(i.value, true));
    enforce(); total(); pz.sync();
  }
  function hasBase(g) { return g.options.some(o => isChosen(o.name)); }
  function enforce() {
    const cfg = B[size];
    $$(".agroup", groupsWrap).forEach(fs => {
      const g = cfg.groups[+fs.dataset.g];
      if (!g.max || g.name === "Base") return;
      const boxes = $$("input", fs), n = boxes.filter(b => b.checked).length;
      boxes.forEach(b => { b.disabled = !b.checked && n >= g.max; });
      fs.querySelector(".agroup__msg").textContent = n >= g.max && g.max > 1 ? `Llegaste al máximo de ${g.max} en ${g.name.toLowerCase()} para este tamaño.` : "";
    });
  }
  const totalState = { v: B[size].price };
  function total() {
    let sum = B[size].price, n = 0;
    $$("input:checked", groupsWrap).forEach(i => { sum += +i.dataset.price; if (i.closest(".agroup").querySelector("legend").firstChild.textContent.trim() !== "Base") n++; });
    gsap.to(totalState, { v: sum, duration: dur(0.5), ease: "power2.out", onUpdate: () => { $("#armaTotal").textContent = fmt(Math.round(totalState.v / 10) * 10); } });
    $("#armaSummary").textContent = `${SIZE_NAME[size]} de ${size} cm${n ? ` con ${n} ${n === 1 ? "agregado" : "agregados"}` : ""}`;
    return sum;
  }
  /* ---- the pizza on the board: stacked Blender layers that assemble as you choose ---- */
  const pz = (() => {
    const pizza = $("#armaPizza"), lift = $("#armaLift"), tops = $("#armaTops");
    const L = n => $(`.alayer[data-layer="${n}"]`, pizza);
    const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const LAYER = {
      huevo: "huevo", aceitunas: "aceitunas", pina: "pina", alcaparras: "alcaparras", crema: "crema", pimientos: "pimientos",
      cebolla: "cebolla", choclo: "choclo", tomate: "tomate", esparragos: "esparragos", champinon: "champinon", champinones: "champinon",
      rucula: "rucula", palmitos: "palmitos", nueces: "nueces", berenjena: "berenjena", berenjenas: "berenjena", "zapallo italiano": "zapallo",
      albahaca: "albahaca", "carne molida": "carne", "jamon ahumado": "jamon", salame: "salame", choricillo: "choricillo", tocino: "tocino",
      panceta: "tocino", pollo: "pollo", pepperoni: "pepperoni", choritos: "choritos", atun: "atun", anchoas: "anchoas",
      mozzarella: "mozzarella", parmesano: "parmesano", roquefort: "roquefort", "camaron ecuatoriano": "camaron", prosciutto: "prosciutto",
      salmon: "salmon", "salsa italiana": "salsa", pesto: "pesto"
    };
    // melted and flat things sit low; leaves, grated cheese and drizzles land last on top
    const ORDER = ["mozzarella", "roquefort", "salsa", "carne", "jamon", "prosciutto", "salmon", "salame", "pepperoni", "choricillo", "tocino",
      "pollo", "atun", "choritos", "camaron", "anchoas", "berenjena", "zapallo", "champinon", "cebolla", "pimientos", "tomate", "palmitos",
      "esparragos", "huevo", "pina", "choclo", "aceitunas", "alcaparras", "nueces", "parmesano", "rucula", "albahaca", "crema", "pesto"];
    const SCALE = { "25": 0.74, "32": 0.87, "38": 1 };
    // the pizza occupies an ellipse of ~45% x 44% around the image centre
    const CLIP0 = "ellipse(0% 0% at 50% 50%)", CLIP1 = "ellipse(62% 62% at 50% 50%)";
    const groupOf = i => i.closest(".agroup").querySelector("legend").firstChild.textContent.trim();
    const imgs = new Map();
    let built = false, cur = { base: "tomato", dbl: false, keys: new Set() };
    gsap.set(pizza, { scale: SCALE[size] });

    function wanted() {
      const w = { base: "tomato", dbl: false, keys: new Set() };
      $$("input:checked", groupsWrap).forEach(i => {
        const g = groupOf(i), n = norm(i.value);
        if (g === "Base") { if (n.startsWith("crema")) w.base = "cream"; return; }
        if (g === "Doble masa") { w.dbl = true; return; }
        if (LAYER[n]) w.keys.add(LAYER[n]);
      });
      return w;
    }
    const sauce = b => L(b === "cream" ? "L_sauce_cream" : "L_sauce_tomato");
    const dough = d => L(d ? "L_dough_double" : "L_dough");
    const ready = img => (img.complete ? Promise.resolve() : img.decode().catch(() => {}));

    function land(at, k = 1) { // the board takes the weight: a small squash and settle
      return gsap.timeline({ delay: at })
        .to(lift, { scaleY: 1 - 0.03 * k, scaleX: 1 + 0.012 * k, duration: 0.1, ease: "power1.out" })
        .to(lift, { scaleY: 1, scaleX: 1, duration: 0.55, ease: "elastic.out(1,0.4)" });
    }
    function spread(img, d = 0.9) { // ladle spiral: sauce runs out from the centre
      return gsap.timeline()
        .set(img, { opacity: 1, clipPath: CLIP0, scale: 0.94 })
        .to(img, { clipPath: CLIP1, scale: 1, duration: d, ease: "power2.out" })
        .set(img, { clipPath: "none" });
    }
    function melt(img) { // cheese settles and melts out over the sauce
      return gsap.timeline()
        .set(img, { clipPath: "ellipse(18% 18% at 50% 50%)", opacity: 0, y: -18, scale: 1.04 })
        .to(img, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "power2.out" })
        .to(img, { clipPath: CLIP1, duration: 0.9, ease: "power2.inOut" }, 0.15)
        .set(img, { clipPath: "none" });
    }
    function topImg(k) {
      if (imgs.has(k)) return imgs.get(k);
      const img = el("img", "alayer"); img.alt = ""; img.decoding = "async";
      img.src = `assets/arma/T_${k}.webp`; img.style.zIndex = 10 + ORDER.indexOf(k);
      tops.append(img); imgs.set(k, img); return img;
    }
    function addTop(k, delay = 0) {
      const img = topImg(k);
      gsap.killTweensOf(img);
      if (RM) { gsap.set(img, { opacity: 1, y: 0, scale: 1, clipPath: "none" }); return; }
      ready(img).then(() => {
        // a handful thrown from above: falls, scatters outwards, lands
        gsap.timeline({ delay })
          .fromTo(img, { opacity: 0, y: -70, scale: 1.08, clipPath: "ellipse(14% 14% at 50% 48%)" },
            { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: "power3.in" })
          .to(img, { clipPath: CLIP1, duration: 0.7, ease: "power3.out" }, 0.12)
          .set(img, { clipPath: "none" })
          .add(land(0, 0.6), 0.5);
      });
    }
    function dropTop(k) {
      const img = imgs.get(k); if (!img) return;
      gsap.killTweensOf(img);
      gsap.to(img, { opacity: 0, y: -26, scale: 1.03, duration: dur(0.35), ease: "power2.in" });
    }
    function swapBase(b) {
      const neu = sauce(b), old = sauce(cur.base), ch = L("L_cheese");
      if (RM) { gsap.set(old, { opacity: 0 }); gsap.set(neu, { opacity: 1, clipPath: "none" }); return; }
      // cheese lifts, the new sauce spreads over the old one, cheese melts back
      gsap.set(neu, { zIndex: 2 }); gsap.set(old, { zIndex: 1 }); gsap.set(ch, { zIndex: 3 });
      gsap.timeline()
        .to([ch, tops], { opacity: 0, y: -22, duration: 0.3, ease: "power2.in" })
        .add(spread(neu, 0.75))
        .set(old, { opacity: 0 })
        .add(melt(ch), "-=0.25")
        .to(tops, { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" }, "-=0.6");
    }
    function swapDough(d) {
      const neu = dough(d), old = dough(!d);
      if (RM) { gsap.set(old, { opacity: 0 }); gsap.set(neu, { opacity: 1 }); return; }
      gsap.timeline()
        .fromTo(neu, { opacity: 0, scale: d ? 0.97 : 1.03 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out" })
        .set(old, { opacity: 0 }, 0.3)
        .add(land(0, d ? 1.4 : 0.8), 0.15);
    }
    function intro() {
      if (built) return; built = true;
      cur = wanted();
      if (RM) {
        gsap.set([dough(cur.dbl), sauce(cur.base), L("L_cheese")], { opacity: 1 });
        cur.keys.forEach(k => addTop(k)); return;
      }
      const tl = gsap.timeline();
      tl.fromTo(dough(cur.dbl), { opacity: 0, y: -90, scale: 1.1 }, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: "power2.in" })
        .add(land(0, 1.4))
        .add(spread(sauce(cur.base)), "-=0.4")
        .add(melt(L("L_cheese")), "-=0.35")
        .add(() => [...cur.keys].forEach((k, i) => addTop(k, i * 0.12)), "-=0.6");
      // warm the cache for the rest of the toppings once the base is on the board
      tl.add(() => (window.requestIdleCallback || setTimeout)(() => ORDER.forEach(k => { const i = new Image(); i.src = `assets/arma/T_${k}.webp`; })));
    }
    function sync() {
      if (!built) return;
      const w = wanted();
      if (w.dbl !== cur.dbl) swapDough(w.dbl);
      if (w.base !== cur.base) swapBase(w.base);
      let n = 0;
      w.keys.forEach(k => { if (!cur.keys.has(k)) addTop(k, n++ * 0.1); });
      cur.keys.forEach(k => { if (!w.keys.has(k)) dropTop(k); });
      cur = w;
    }
    function resize(s) {
      gsap.to(pizza, { scale: SCALE[s], duration: dur(0.9), ease: "elastic.out(1,0.55)" });
    }
    ScrollTrigger.create({ trigger: "#armaBoard", start: "top 70%", once: true, onEnter: intro });
    return { sync, resize };
  })();

  groupsWrap.addEventListener("change", e => {
    const i = e.target; const fs = i.closest(".agroup");
    if (i.type === "radio") { $$("input", fs).forEach(x => chosen.delete(x.value)); chosen.set(i.value, true); }
    else if (i.checked) chosen.set(i.value, true);
    else chosen.delete(i.value);
    enforce(); total(); pz.sync();
  });
  sizesFs.addEventListener("change", e => {
    size = e.target.value;
    pz.resize(size);
    renderGroups();
  });
  renderGroups();
  $("#armaAdd").addEventListener("click", () => {
    const picks = $$("input:checked", groupsWrap).map(i => i.value);
    addToCart({ name: "Arma tu pizza", detail: `${SIZE_NAME[size]}, ${size} cm: ${picks.join(", ")}`, unit: total(), qty: 1, note: "", url: B[size].url });
    toast(`Tu pizza ${SIZE_NAME[size].toLowerCase()} quedó en el pedido`);
  });
})();
