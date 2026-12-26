"""화면에서 쓰는 글자만 뽑아낸 글꼴 파일을 만든다.

  python tools/build-fonts.py <@fontsource 를 풀어 둔 곳>

  그곳에 gowun-batang 과 noto-sans-kr(둘 다 SIL OFL 1.1)를 넣어 둔다.
  (예: npm install @fontsource/gowun-batang @fontsource/noto-sans-kr 후 node_modules/@fontsource)
"""
import re, sys
from pathlib import Path
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

src, root = Path(sys.argv[1]), Path(__file__).resolve().parent.parent
out = root / 'src/fonts'; out.mkdir(exist_ok=True)
read = lambda *g: ''.join(p.read_text('utf8') for k in g for p in sorted(root.glob(k)))
strip = lambda s: re.sub(r'(?m)^\s*//[^\n]*$', '', re.sub(r'(?s)/\*.*?\*/', '', s))  # 주석의 글자는 필요 없다
everything = strip(read('index.html', 'src/main.js', 'src/app/*.js', 'src/render/*.js', 'src/assets.js'))
ascii_ = ''.join(map(chr, range(0x20, 0x7f)))
text = set(everything) | set(ascii_) | set(',.·‘’()→←—–−×÷±≈∝≤≥°²³⁴½¼⅒√∞μπρθωαλσΩ…')
explain = (root / 'src/app/explain.js').read_text('utf8')
title = set('데굴데굴 구슬 여행중력을 바꿔 보기사진 찍기이 작품에 대하여' + ascii_) | set(''.join(re.findall(r"name: '([^']+)'", explain)))

def make(pkg, weight, chars, name):
    font = None; want = {ord(c) for c in chars if ord(c) >= 0x20}; parts = []
    for sub in ('korean', 'latin', 'latin-ext', 'extra', 'greek', 'cyrillic'):
        f = src / pkg / 'files' / f'{pkg}-{sub}-{weight}-normal.woff2'
        if not f.exists(): continue
        t = TTFont(f); have = set(t.getBestCmap()) & want
        if not have: continue
        want -= have; o = subset.Options(); o.flavor = None; o.layout_features = ['*'] if sub == 'korean' else ['kern', 'liga']; o.name_IDs = [0, 13, 14]; o.notdef_outline = True; o.hinting = False
        s = subset.Subsetter(o); s.populate(unicodes=have); s.subset(t); p = out / f'~{name}-{sub}.ttf'; t.flavor = None; t.save(p); parts.append(p)
    font = Merger().merge([str(p) for p in parts]) if len(parts) > 1 else TTFont(parts[0])
    font.flavor = 'woff2'; dst = out / f'{name}.woff2'; font.save(dst)
    for p in parts: p.unlink()
    lost = ''.join(sorted(chr(c) for c in want))
    print(f'{dst.name}: {len(font.getBestCmap())} 자 {dst.stat().st_size / 1024:.0f}KB', f'/ 글꼴에 없는 글자: {lost}' if lost else '')

make('gowun-batang', 700, title, 'marble-title')
make('noto-sans-kr', 400, text, 'marble-text')
make('noto-sans-kr', 700, text, 'marble-text-bold')
for pkg in ('gowun-batang', 'noto-sans-kr'): (out / f'OFL-{pkg}.txt').write_text((src / pkg / 'LICENSE').read_text('utf8'), 'utf8')
