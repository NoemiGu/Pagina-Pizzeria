// Swiper recortado para el carrusel "Más que pizza" (site/vendor/swiper-lite.min.js).
// Solo incluye lo que usa app.js: núcleo (arrastre, loop, centrado) + EffectCoverflow + Autoplay.
// Si el carrusel necesita otro módulo de Swiper, agregarlo aquí y volver a armar.
//
// Para volver a armarlo (en una carpeta temporal, fuera del proyecto):
//   npm init -y
//   npm i swiper@12.2.0 esbuild
//   copiar este archivo como entry.js
//   npx esbuild entry.js --bundle --minify --format=iife --target=es2019 --legal-comments=none --outfile=swiper-lite.min.js
// Luego poner el aviso de licencia MIT de Swiper al inicio del archivo y copiarlo a site/vendor/.
import Swiper from 'swiper';
import { EffectCoverflow, Autoplay } from 'swiper/modules';
Swiper.use([EffectCoverflow, Autoplay]);
window.Swiper = Swiper;
