"""Convierte los PNG renderizados en Blender en la secuencia web y el video de vista previa.

    python herramientas/hero_frames.py

Entrada : blender/render/frame_0001.png … frame_0120.png (RGBA, fondo transparente)
Salida  : site/assets/hero/d/NNN.webp  (1100 px de ancho, computador; con transparencia)
          site/assets/hero/m/NNN.webp  (640 px, celular: uno de cada dos)
          Los fotogramas en que la pizza está en reposo son iguales al 001 y no se guardan
          (la web usa el 001; la regla es la misma que REST en app.js).
          blender/pizza_hero_preview.mp4  (H.264, 24 fps, sobre el café espresso del sitio, con FFmpeg)
"""
import glob, os, shutil, subprocess
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "blender", "render")
OUT = os.path.join(ROOT, "site", "assets", "hero")
SETS = {"d": (1100, 72, 1), "m": (640, 70, 2)}    # carpeta: (ancho en px, calidad WebP, uno de cada N)
BG = "0x1A120D"                                    # fondo del hero en la web (solo para el video)



def rest(i):
    t = 1 + (i - 1) / 119 * 11.2                   # misma línea de tiempo que pizza_hero.py y app.js
    return t <= 1.8 or 6.4 <= t <= 7.2 or t >= 11.7


frames = sorted(glob.glob(os.path.join(SRC, "frame_*.png")))
assert frames, "No hay fotogramas en blender/render"
for name, (width, q, step) in SETS.items():
    d = os.path.join(OUT, name); os.makedirs(d, exist_ok=True)
    for old in glob.glob(os.path.join(d, "*.webp")): os.remove(old)
    total = n = 0
    for f in frames:
        i = int(os.path.basename(f)[6:10])
        if (i - 1) % step or (i > 1 and rest(i)): continue
        n += 1
        im = Image.open(f).convert("RGBA")
        if im.width != width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        dst = os.path.join(d, f"{i:03d}.webp")
        im.save(dst, "WEBP", quality=q, alpha_quality=80, method=6)
        total += os.path.getsize(dst)
    print(f"{name}: {n} fotogramas, {total / 1e6:.1f} MB")


def ffmpeg():
    exe = shutil.which("ffmpeg")
    if exe: return exe
    pk = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages")
    hits = glob.glob(os.path.join(pk, "Gyan.FFmpeg*", "*", "bin", "ffmpeg.exe"))
    return hits[0] if hits else None


exe = ffmpeg()
if exe:
    w, h = Image.open(frames[0]).size
    mp4 = os.path.join(ROOT, "blender", "pizza_hero_preview.mp4")
    subprocess.run([exe, "-y", "-loglevel", "error",
                    "-f", "lavfi", "-i", f"color=c={BG}:s={w}x{h}:r=24",
                    "-framerate", "24", "-i", os.path.join(SRC, "frame_%04d.png"),
                    "-filter_complex", "[0][1]overlay=shortest=1,format=yuv420p",
                    "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-movflags", "+faststart", mp4], check=True)
    print("video:", mp4, f"{os.path.getsize(mp4) / 1e6:.1f} MB")
else:
    print("FFmpeg no encontrado: se omite el video de vista previa")
