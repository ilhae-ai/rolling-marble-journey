# 베이크한 빛을 브라우저용으로 변환한다.  python encode.py <베이크 위치> <출력 위치> [화질]
#   day.webp   하늘 + 햇빛의 반사광(어두운 곳의 계조를 남기려고 세제곱근으로 부호화한 RGB)   lamp.webp  전구의 빛(흑백)
#   sun.webp   태양이 직접 보이는 비율(흑백)   desk.webp 같은 것의, 책상 상판 전용 세밀한 맵
#   ranges.bin 구획별 밝기 범위(day 와 lamp 를 원래 값으로 되돌리는 데 쓴다)
#   probes.bin 위치별 밝기(반정밀도 RGBA, rgb = 낮, a = 전구. gzip)   light.json 스케일 값
import sys, json, gzip, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from oidn import clean

D, O = sys.argv[1], sys.argv[2]; q = int(sys.argv[3]) if len(sys.argv) > 3 else 92
S = json.load(open(f'{D}/scene.json')); P = S['light']['PROBES']
load = lambda n: np.load(f'{D}/{n}.npy').astype('f4')[::-1]  # 위에서 아래로
sky, sun, lamp = load('sky'), load('sun'), load('lamp')
mask = sky[..., 3] > 0.5; H, W = mask.shape
day = np.maximum(sky[..., :3] + sun[..., :3], 0); lam = np.maximum(lamp[..., :1], 0)

# UV 전개도의 구획마다 번호를 매긴다
rects = np.frombuffer(gzip.open(f'{os.path.dirname(__file__)}/../../public/assets/charts.bin').read(), 'u2').reshape(-1, 4)
s = W / S['light']['ATLAS']['width']; cid = np.zeros((H, W), 'i4')
for i, (x, y, w, h) in enumerate(rects):
    y &= 0x7fff; cid[int(np.floor(y * s)):int(np.ceil((y + h) * s)), int(np.floor(x * s)):int(np.ceil((x + w) * s))] = i + 1
cid[~mask] = 0

# 다른 물체 안쪽에 가려진 점(빛이 전혀 닿지 않음)은 보이는 점의 값으로 채워 둔다. 남겨 두면 이음매에 검은색이 번진다
seen = mask & ((day.mean(-1) > 1e-4) | (lam[..., 0] > 1e-5)); print(f'가려진 점{(mask & ~seen).sum() / mask.sum() * 100:.1f}%')
idx = nd.distance_transform_edt(~seen, return_distances=False, return_indices=True); fill = lambda a: a[idx[0], idx[1]]
near = fill(cid); n = len(rects) + 1; own = np.where(cid > 0, cid, near); cnt = np.maximum(np.bincount(cid[seen], minlength=n), 1)

def smooth(img):
    """노이즈를 제거하고, 구획별 평균을 원래 값에 맞춰 밝기가 어긋나지 않게 한다"""
    full = fill(img); out = clean(full, near)
    for c in range(img.shape[-1]):
        a, b = (np.bincount(cid[seen], v[..., c][seen], minlength=n) / cnt for v in (full, out)); out[..., c] += (a - b)[near]
    return np.maximum(fill(out), 0)

# 8 비트의 단계를 촘촘히 쓰려고, 구획별 최솟값~최댓값을 0~255 로 늘려 기록한다. 되돌리기 위한 범위는 ranges.bin 에 둔다
r = np.random.default_rng(1); table = np.zeros((n, 8), 'f4')
def pack(img, scale, name, at):
    x = np.cbrt(np.clip(img / scale, 0, 1)); y = np.empty_like(x)
    for c in range(x.shape[-1]):
        v, k = x[..., c], cid[seen]; lo = np.full(n, 9.0, 'f4'); hi = np.zeros(n, 'f4'); np.minimum.at(lo, k, v[seen]); np.maximum.at(hi, k, v[seen]); lo = np.minimum(lo, hi); span = np.maximum(hi - lo, 0.03)
        table[:, at + c], table[:, at + 4 + c] = lo, span; y[..., c] = (v - lo[own]) / span[own]
    z = np.clip(np.round(y * 255 + r.random(y.shape[:2] + (1,)) - 0.5), 0, 255).astype('u1'); im = Image.fromarray(z.repeat(3, -1) if z.shape[-1] == 1 else z)
    im.save(f'{O}/{name}.webp', quality=q, method=6); print(name, im.size, f'{os.path.getsize(f"{O}/{name}.webp")/1024:.0f}KB', f'스케일 {scale:.2f}')
day, lam = smooth(day), smooth(lam); sd, sl = float(np.percentile(day[seen], 99.99)), float(np.percentile(lam[seen], 99.99)); pack(day, sd, 'day', 0); pack(lam, sl, 'lamp', 3)
open(f'{O}/ranges.bin', 'wb').write(gzip.compress(np.round(np.clip(table[1:], 0, 1) * 65535).astype('<u2').tobytes(), 9, mtime=0))

# 태양이 직접 보이는 비율
save1 = lambda a, name: (Image.fromarray(np.round(np.clip(a[..., 0], 0, 1) * 255).astype('u1')).convert('RGB').save(f'{O}/{name}.webp', quality=q, method=6), print(name, a.shape, f'{os.path.getsize(f"{O}/{name}.webp")/1024:.0f}KB'))
save1(fill(clean(fill(np.clip(load('direct')[..., :1], 0, 1)), near, False)), 'sun')
desk = np.clip(np.load(f'{D}/desk.npy').astype('f4')[::-1, :, :1], 0, 1); save1(clean(np.ascontiguousarray(desk), np.zeros(desk.shape[:2], 'i4'), False), 'desk')

# 격자: 물체에 묻힌 점은 근처의 묻히지 않은 점의 값으로 보충한다
nx, ny, nz = P['size']; sh = (nx, ny, nz, 6)
pd = np.maximum(np.load(f'{D}/sky_probe.npy') + np.load(f'{D}/sun_probe.npy'), 0).reshape(*sh, 3); pl = np.maximum(np.load(f'{D}/lamp_probe.npy'), 0).mean(-1).reshape(sh)
bad = np.load(f'{D}/bad.npy').reshape(nx, ny, nz); ii = nd.distance_transform_edt(bad, sampling=P['step'], return_distances=False, return_indices=True)
pd, pl = pd[tuple(ii)], pl[tuple(ii)]
V = np.concatenate([pd, pl[..., None]], -1).transpose(3, 2, 1, 0, 4)  # 방향, z, y, x
raw = gzip.compress(np.minimum(V, 60).astype('<f2').tobytes(), 9, mtime=0); open(f'{O}/probes.bin', 'wb').write(raw); print('격자',V.shape, f'{len(raw)/1024:.0f}KB')
json.dump({'day': round(sd, 4), 'lamp': round(sl, 4)}, open(f'{O}/light.json', 'w'))
