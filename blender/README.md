# Presentación 3D: pizza de pepperoni con albahaca, con el scroll

La primera sección de la página (`#inicio`) muestra una pizza de pepperoni con albahaca diseñada desde cero
(no sale de ninguna foto) y renderizada en Blender con Cycles: una secuencia de 120 fotogramas con fondo transparente
que la web apoya sobre su fondo café espresso. La sección queda fija mientras el scroll avanza o retrocede por la secuencia.

| Scroll | Fotogramas | Línea de tiempo `t` | Qué pasa |
|---|---|---|---|
| 0 – 7 % | 1 – 9 | 1,0 – 1,8 | Pizza entera y quieta, con vapor suave |
| 7 – 32 % | 9 – 39 | 1,8 – 4,6 | El pepperoni y la albahaca se despegan hacia arriba con leve giro; se ve la base |
| 32 – 48 % | 39 – 58 | 4,6 – 6,4 | Todos bajan y vuelven exactamente a su lugar |
| 55 – 68 % | 66 – 81 | 7,2 – 8,6 | Ya asentados, un trozo se separa hacia afuera y sube un poco, con su sombra |
| 81 – 95 % | 97 – 114 | 10,1 – 11,7 | El trozo vuelve; la escena termina igual que empezó |

El fotograma `f` corresponde a `t = 1 + (f − 1) / 119 · 11,2`; las funciones `lift()` y `slice_v()` del script
son las mismas curvas que usaba la versión anterior de la web, así el ritmo no cambió.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `blender/pizza_hero.py` | Construye toda la escena desde cero: modelos, materiales, luces, cámara y animación. |
| `blender/pizza_hero.blend` | Proyecto de Blender editable (lo guarda el script al renderizar). |
| `blender/pizza_hero_preview.mp4` | Video de vista previa de la secuencia, sobre el fondo del sitio. |
| `blender/render/` | PNG RGBA del render. Son intermedios y no se suben a git. |
| `herramientas/hero_frames.py` | Pasa los PNG a WebP con transparencia y genera el MP4 con FFmpeg. |
| `site/assets/hero/d/` | WebP de 1100 × 920 px para computador. `001.webp` es además la imagen fija del HTML. |
| `site/assets/hero/m/` | WebP de 640 × 535 px para celular (uno de cada dos fotogramas); también los usa `lantica-sitio.html`. |
| `site/app.js`, bloque `PRESENTACIÓN` | Canvas + GSAP ScrollTrigger (pin y scrub) y el vapor. |

## Volver a generar la secuencia

Requisitos: Blender 5.3 (GPU NVIDIA recomendada), Python 3 con Pillow y FFmpeg.

```bash
# 1. Construir la escena, guardar el .blend y renderizar los 120 fotogramas (≈ 20 min con una RTX 4050)
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P blender/pizza_hero.py -- --render --width 1320 --samples 64

# 2. Convertir a WebP y crear el video de vista previa
python herramientas/hero_frames.py

# 3. (Opcional) Regenerar el archivo único
python herramientas/bundle.py site lantica-sitio.html
```

Para renderizar solo una parte: `--frames 60-120`. Para una prueba rápida: `--width 660 --samples 32`.

## Editar la escena

- **Desde Blender abierto** (consola de Python o MCP), sin renderizar:
  `exec(open(r"C:/Pagina-Pizzeria/blender/pizza_hero.py", encoding="utf-8").read(), {"PIZZA_OPTS": {"width": 660}})`
  Esto reemplaza la escena abierta por la de la pizza.
- **Abrir `pizza_hero.blend`** para mover luces o materiales a mano. Ojo: si después vuelves a ejecutar el script,
  la escena se reconstruye y los cambios hechos a mano se pierden. Para cambios permanentes, edita el script.

Lo que más se suele ajustar en `pizza_hero.py`:

| Qué | Dónde |
|---|---|
| Cantidad y tamaño de pepperoni y albahaca | Tupla `("pep", 24, …)` en `place_toppings()` |
| Cuánto suben, giran y se abren | `Ls`, `ds`, `dx` y `rot` dentro de `build()` |
| Ritmo de la secuencia | `lift()` y `slice_v()` al inicio (si se cambian, cambia también el texto de esta tabla) |
| Tamaño y posición del trozo | `WEDGE` al inicio; recorrido en `porcion.location` dentro de `build()` |
| Encuadre | `el, D`, `shift_y` y `cd.lens` (cámara fija) |
| Colores de masa, salsa, queso, pepperoni, albahaca | Funciones `mat_*()` |
| Copa y borde tostado del pepperoni | `build_pepperoni()` |
| Grasa del pepperoni sobre el queso | atributo `grease` en `build_cheese()` |
| Exposición y transformación de color | `setup_render()` (Khronos PBR Neutral: colores fieles para comida) |
| Cobertura de la mozzarella (cuánta salsa se ve) | `cheese_cover()` |
| Albahaca y tomates de la mesa | Bloque `# mesa` dentro de `build()` |
| Intensidad de luces | Llamadas a `area(...)` dentro de `build()` |

El piso es un *shadow catcher*: no se ve, solo deja las sombras (también la del trozo cuando sube),
así no hay recorte ni viñeta y la pizza se funde con el fondo de la web.

Todo es procedural (ruido, Voronoi y geometría generada con Python): no hay fotos, texturas ni modelos externos,
así que no hay licencias de terceros que revisar.

## Comportamiento en la web

- Los fotogramas en que la pizza está en reposo (antes de empezar, entre los ingredientes y el trozo, y al final) son
  iguales al 001, así que no se guardan: la web usa el 001 (regla `REST` en `app.js` y `rest()` en `hero_frames.py`).
- El primer fotograma se precarga en el `<head>` y se muestra como imagen fija. El resto llega en segundo plano,
  primero una muestra repartida (uno de cada 16, 8, 4, 2 fotogramas) y después los demás; mientras tanto el canvas
  dibuja el fotograma cargado más cercano, así el scroll nunca queda en blanco ni parpadea.
- El vapor es una capa suave del canvas con su propio reloj, así la escena no se congela cuando no hay scroll.
- Con **movimiento reducido** activado en el sistema, o con **ahorro de datos / conexión 2G**, no se fija la sección
  ni se cargan los 120 fotogramas: queda la imagen fija de la pizza completa.
- En celular (≤ 900 px) se usan los WebP de 640 px y el recorrido de scroll es más corto.
