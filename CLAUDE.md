# L'Antica · sitio web

Sitio estático (HTML + CSS + JS sin frameworks ni build) de L'Antica Pizzería, Concepción. Textos en español de Chile.
No hay `package.json`, tests ni linter: no inventes comandos npm.

## Mapa

| Ruta | Contenido |
|---|---|
| `site/index.html` | Página única: secciones, SEO, JSON-LD. |
| `site/app.js` | Toda la lógica (~1300 líneas, IIFE). Bloques marcados con `/* ====`: TURNTABLE, DRAWER, CART, STORY, MÁS QUE PIZZA, CARTA, ARMA TU PIZZA, LOCALES + FORM, SCROLL REVEALS, PRESENTACIÓN, INIT. |
| `site/data.js` | `window.LANTICA`: recetas, precios, tamaños, ingredientes, locales. |
| `site/styles.css` | Estilos (secciones con comentarios `/*`). |
| `site/vendor/` | GSAP, ScrollTrigger, swiper-lite minificados. No editar ni leer. |
| `site/assets/` | Imágenes WebP. |
| `herramientas/bundle.py` | Genera `lantica-sitio.html` (copia en un solo archivo para compartir). |
| `blender/` | Escena 3D del hero; ver `blender/README.md`. |
| `apoyo/` | Imágenes de referencia, no usadas por el sitio. |

## Reglas

- **`lantica-sitio.html` (12,5 MB, generado):** nunca leerlo, buscar dentro ni editarlo. Regenerar solo si el usuario lo pide: `python herramientas/bundle.py site lantica-sitio.html`.
- Búsquedas: limitarlas a `site/` o a un glob (`*.js`, `*.css`), nunca a la raíz completa.
- Archivos grandes: localizar con `grep -n "/\* ===" site/app.js` (o Grep) y leer solo el rango necesario.
- No ejecutar Blender ni renders (≈20 min de GPU) sin autorización.
- No hacer commits ni push salvo que el usuario lo pida.
- Respetar la estructura existente: sin librerías nuevas ni reorganizar archivos sin aprobación.

## Flujo de trabajo

- Cambios pequeños y evidentes (texto, precio, un estilo): hacerlos directamente.
- Cambios de comportamiento o de varias secciones (animaciones GSAP, carrito, reservas, arma tu pizza): leer el código relacionado, revisar dependencias entre `app.js`, `data.js` y `styles.css`, proponer un plan y esperar aprobación.

## Verificación (obligatoria antes de dar algo por terminado)

1. `node --check site/app.js` y `node --check site/data.js` si se tocaron.
2. Cambios visibles: abrir `site/index.html` con Playwright, revisar errores de consola y probar a 390 px (móvil) y 1440 px (escritorio).
3. Informar qué se verificó y qué no se pudo verificar y por qué. No afirmar que funciona sin comprobarlo.

## Contexto

`/clear` entre tareas independientes, `/compact` en sesiones largas, `/context` para revisar consumo.
