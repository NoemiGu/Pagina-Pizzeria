"""Pack site/ into one self-contained HTML (CSS, JS, data and images inlined)."""
import base64, os, re, sys, json
SITE, OUT = sys.argv[1], sys.argv[2]
MIME = {'.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml'}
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
ASSET_RE = r'assets/[\w\-/]+\.(?:webp|png|jpe?g|svg)'
static = lambda s: re.sub(ASSET_RE, lambda m: uri(m.group(0)) if os.path.exists(os.path.join(SITE, m.group(0))) else m.group(0), s)

html, css, app, data = rd('index.html'), rd('styles.css'), rd('app.js'), rd('data.js')
# dynamic paths built in app.js -> lookup table
dyn = {}
def jsref(js):  # every literal asset path in JS becomes a lookup, so each image is stored once
    def f(m):
        q, path = m.group(1), m.group(2)
        if not os.path.exists(os.path.join(SITE, path)): return m.group(0)
        dyn[path] = uri(path); return '__A(%s%s%s)' % (q, path, q)
    return re.sub(r'(["\'])(' + ASSET_RE + r')\1', f, js)
for folder in ('props', 'arma', 'hero/m'):
    for f in os.listdir(os.path.join(SITE, 'assets', folder)):
        dyn['assets/%s/%s' % (folder, f)] = uri('assets/%s/%s' % (folder, f))
app = re.sub(r'`(assets/(?:props|arma|hero)/[^`]*)`', r'__A(`\1`)', app)
assert '__A(`assets/arma/T_${k}.webp`)' in app, 'dynamic arma path not rewritten'
# the single file carries only the light hero sequence (640 px, one frame in two)
hero_set = 'const SET = innerWidth <= 900 ? "m" : "d"'
assert hero_set in app, 'hero sequence selector not found'
app = app.replace(hero_set, 'const SET = "m"')
app = jsref(app)
data = jsref(data)
lookup_fn = lambda: 'window.__AS=%s;window.__A=function(p){return window.__AS[p]||p};' % json.dumps(dyn)
safe = lambda js: js.replace('</script', '<\\/script')

html = re.sub(r'<link rel="preload"[^>]*>\n?', '', html)
# etiquetas para compartir y datos de restaurante: solo sirven publicadas en un dominio; en el archivo único no se incrustan
html = re.sub(r'<!-- Compartir.*?</script>\n', '', html, flags=re.S)
html = static(html)  # HTML attributes only, before scripts go in
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n%s\n</style>' % static(css))
html = re.sub(r'<script src="(vendor/[\w.-]+\.js)"></script>',
              lambda m: '<script>%s</script>' % safe(rd(m.group(1))), html)
html = html.replace('<script src="data.js"></script>', '<script>%s</script>\n<script>%s</script>' % (lookup_fn(), safe(data)))
html = html.replace('<script src="app.js"></script>', '<script>%s</script>\n' % safe(app))
assert '<script src=' not in html, 'a script tag was not inlined'
left = [x for x in re.findall(r'["\'(`]assets/[^"\')`]+', html) if x[1:] not in dyn]
print('unresolved:', left[:10])
open(OUT, 'w', encoding='utf-8').write(html)
print('size MB', round(os.path.getsize(OUT) / 1e6, 2))
