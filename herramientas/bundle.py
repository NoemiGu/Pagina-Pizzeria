"""Pack site/ into one self-contained HTML (CSS, JS, data and images inlined)."""
import base64, os, re, sys, json
SITE, OUT = sys.argv[1], sys.argv[2]
MIME = {'.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'}
cache = {}
def uri(rel):
    if rel not in cache:
        p = os.path.join(SITE, rel)
        raw = open(p, 'rb').read()
        if p.endswith('.webp') and len(raw) > 60000:  # big photos: re-encode lighter for the single-file copy
            import io; from PIL import Image
            b = io.BytesIO(); Image.open(p).save(b, 'WEBP', quality=72, method=6, alpha_quality=80)
            if b.tell() < len(raw): raw = b.getvalue()
        cache[rel] = 'data:%s;base64,%s' % (MIME[os.path.splitext(p)[1]], base64.b64encode(raw).decode())
    return cache[rel]
rd = lambda n: open(os.path.join(SITE, n), encoding='utf-8').read()
ASSET_RE = r'assets/[\w\-/]+\.(?:webp|png|jpe?g|svg|woff2)'
static = lambda s: re.sub(ASSET_RE, lambda m: uri(m.group(0)) if os.path.exists(os.path.join(SITE, m.group(0))) else m.group(0), s)

html = rd('index.html')
html = re.sub(r'(\.(?:css|js))\?v=\d+"', r'\1"', html)  # la versión solo sirve para la caché del navegador
# dynamic paths built in js/*.js -> lookup table
dyn = {}
def jsref(js):  # every literal asset path in JS becomes a lookup, so each image is stored once
    def f(m):
        q, path = m.group(1), m.group(2)
        if not os.path.exists(os.path.join(SITE, path)): return m.group(0)
        dyn[path] = uri(path); return '__A(%s%s%s)' % (q, path, q)
    return re.sub(r'(["\'])(' + ASSET_RE + r')\1', f, js)
for folder in ('props', 'arma'):
    for f in os.listdir(os.path.join(SITE, 'assets', folder)):
        dyn['assets/%s/%s' % (folder, f)] = uri('assets/%s/%s' % (folder, f))
def script(name):
    js = re.sub(r'`(assets/(?:props|arma)/[^`]*)`', r'__A(`\1`)', rd(name))
    if name == 'js/arma.js': assert '__A(`assets/arma/${k}.webp`)' in js, 'dynamic arma path not rewritten'
    return jsref(js)
lookup_fn = lambda: 'window.__AS=%s;window.__A=function(p){return window.__AS[p]||p};' % json.dumps(dyn)
safe = lambda js: js.replace('</script', '<\\/script')

html = re.sub(r'<link rel="preload"[^>]*>\n?', '', html)
# la secuencia del horno pesa más de 100 MB: el archivo único muestra solo la imagen fija de la presentación
horno_tag = '<script src="js/horno.js"></script>\n'
assert horno_tag in html, 'horno script tag not found'
html = html.replace(horno_tag, '')
# etiquetas para compartir y datos de restaurante: solo sirven publicadas en un dominio; en el archivo único no se incrustan
html = re.sub(r'<!-- Compartir.*?</script>\n', '', html, flags=re.S)
html = static(html)  # HTML attributes only, before scripts go in
html = re.sub(r'<link rel="stylesheet" href="(css/[\w.-]+\.css)">',
              lambda m: '<style>\n%s\n</style>' % static(rd(m.group(1)).replace('../assets/', 'assets/')), html)
html = re.sub(r'<script src="(vendor/[\w.-]+\.js)"></script>',
              lambda m: '<script>%s</script>' % safe(rd(m.group(1))), html)
# cada sección sigue en su propia etiqueta y en el mismo orden; la tabla de imágenes va antes que todas
own = {m: script(m) for m in re.findall(r'<script src="(js/[\w.-]+\.js)"></script>', html)}
html = html.replace('<script src="js/data.js">', '<script>%s</script>\n<script src="js/data.js">' % lookup_fn())
for name, js in own.items():
    html = html.replace('<script src="%s"></script>' % name, '<script>%s</script>' % safe(js))
assert '<script src=' not in html, 'a script tag was not inlined'
left = [x for x in re.findall(r'["\'(`]assets/[^"\')`]+', html) if x[1:] not in dyn]
print('unresolved:', left[:10])
open(OUT, 'w', encoding='utf-8').write(html)
print('size MB', round(os.path.getsize(OUT) / 1e6, 2))
