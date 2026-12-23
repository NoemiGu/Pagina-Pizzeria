# L'Antica Pizzería · sitio web

Página única de L'Antica Pizzería (Concepción, Chile). HTML, CSS y JavaScript sin frameworks ni compilación.

## Ver el sitio

Abrir `site/index.html` con doble clic, o servir la carpeta:

```bash
python -m http.server 8000 -d site
```

## Publicar

Se sube solo el contenido de `site/`. Al tener dominio, completar en `site/index.html` la URL canónica y la dirección completa de la imagen para compartir.

## Estructura

```
site/
  index.html        contenido, SEO y datos del restaurante
  css/              base, un archivo por sección y adaptable.css (tablet y móvil)
  js/               data.js (precios, recetas, locales), un archivo por sección
  assets/           imágenes por sección, marca, tipografías y horno
  vendor/           GSAP, ScrollTrigger y carrusel
herramientas/       script de la copia en un solo archivo y fuente del carrusel
```

## Cambios frecuentes

| Qué | Dónde |
|---|---|
| Precios, recetas, horarios y teléfonos | `site/js/data.js` |
| Activar o apagar los pedidos | `"pedidos"` en `site/js/data.js` |
| Colores y tamaños de letra | variables al inicio de `site/css/base.css` |

El horario, el teléfono y la dirección también están en `site/index.html`, en los datos para Google: hay que cambiarlos en ambos lugares.
