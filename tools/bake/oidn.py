"""베이크한 빛의 노이즈를 제거한다. Blender 에 딸려 오는 OpenImageDenoise 를 직접 호출한다.

UV 전개도에는 서로 다른 면이 이웃해 배치되어 있으므로, 그대로 넘기면 옆 면의 색이 섞인다.
그래서 구획마다 다른 색과 방향을 "단서 이미지"로 넘겨, 구획 경계를 선명하게 유지시킨다.
"""
import ctypes, glob, os, site
import numpy as np

def _library():
    roots = site.getsitepackages(); found = [p for r in roots for pat in ('libOpenImageDenoise.so*', 'libOpenImageDenoise*.dylib', 'OpenImageDenoise*.dll') for p in glob.glob(f'{r}/bpy/lib/{pat}')]  # 리눅스 / macOS / 윈도
    if not found: raise RuntimeError('OpenImageDenoise 를 찾을 수 없다(bpy 를 설치한 Python 으로 실행할 것)')
    o = ctypes.CDLL(sorted(found)[0]); P, S, Z = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t
    o.oidnNewDevice.restype = P; o.oidnNewDevice.argtypes = [ctypes.c_int]; o.oidnCommitDevice.argtypes = [P]; o.oidnSetDeviceInt.argtypes = [P, S, ctypes.c_int]
    o.oidnNewFilter.restype = P; o.oidnNewFilter.argtypes = [P, S]; o.oidnSetFilterBool.argtypes = [P, S, ctypes.c_bool]
    o.oidnSetSharedFilterImage.argtypes = [P, S, P, ctypes.c_int, Z, Z, Z, Z, Z]
    for f in ('oidnCommitFilter', 'oidnExecuteFilter', 'oidnReleaseFilter', 'oidnReleaseDevice'): getattr(o, f).argtypes = [P]
    o.oidnGetDeviceError.argtypes = [P, ctypes.POINTER(S)]; o.oidnGetDeviceError.restype = ctypes.c_int
    return o

def clean(img, chart, hdr=True, threads=3):
    """img: (H, W, 1 또는 3). chart: 구획 번호 (H, W). 반환값은 같은 형태"""
    o = _library(); d = o.oidnNewDevice(0); o.oidnSetDeviceInt(d, b'numThreads', threads); o.oidnCommitDevice(d)
    H, W = img.shape[:2]; one = img.shape[-1] == 1; color = np.ascontiguousarray(np.repeat(img, 3, -1) if one else img, 'f4'); out = np.empty_like(color)
    r = np.random.default_rng(7); n = int(chart.max()) + 1; tint = r.uniform(0.1, 0.9, (n, 3)).astype('f4'); way = r.normal(size=(n, 3)).astype('f4'); way /= np.linalg.norm(way, axis=1, keepdims=True)
    albedo, normal = np.ascontiguousarray(tint[chart]), np.ascontiguousarray(way[chart])
    f = o.oidnNewFilter(d, b'RT')
    for name, a in ((b'color', color), (b'albedo', albedo), (b'normal', normal), (b'output', out)): o.oidnSetSharedFilterImage(f, name, a.ctypes.data, 3, W, H, 0, 0, 0)
    o.oidnSetFilterBool(f, b'hdr', hdr); o.oidnSetFilterBool(f, b'srgb', not hdr); o.oidnSetFilterBool(f, b'cleanAux', True); o.oidnCommitFilter(f); o.oidnExecuteFilter(f)
    m = ctypes.c_char_p(); e = o.oidnGetDeviceError(d, ctypes.byref(m)); o.oidnReleaseFilter(f); o.oidnReleaseDevice(d)
    if e: raise RuntimeError(f'OpenImageDenoise: {m.value}')
    return out[..., :1].copy() if one else out
