# Builds the metronome sounds the user picked (W4, W3, W1, B2, P2, P4).
# Recordings: Versilian Community Sample Library (VCSL, CC0) — https://github.com/sgossner/VCSL
# Beat 1 = the same hit pitched up a fifth (clearly different); other beats are softer.
# usage: python3 make-metronome-sounds.py <VCSL dir> <dir with oldwood*.wav> <out dir>
import subprocess, sys, wave, numpy as np
from scipy.signal import butter, lfilter
SRC, OLD, OUT = sys.argv[1:4]; SR = 44100
P = SRC + '/Idiophones/Struck Idiophones/'
def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()
def prep(x, secs=0.4):
    a = np.abs(x); s = max(0, int(np.argmax(a > a.max() * 0.04)) - 40); x = x[s:s + int(SR * secs)].copy()
    n = len(x); f = min(n, int(SR * 0.06)); x[n - f:] *= np.linspace(1, 0, f)
    return x / (np.abs(x).max() + 1e-9) * 0.92
def up(x, ratio=1.5):
    idx = np.arange(0, len(x) - 1, ratio); return prep(np.interp(idx, np.arange(len(x)), x).astype(np.float32))
def rim():
    t = np.arange(int(SR * 0.12)) / SR; n = np.random.default_rng(3).standard_normal(len(t)) * np.exp(-t / 0.004)
    b, a = butter(2, [1500 / (SR / 2), 5000 / (SR / 2)], 'band'); return lfilter(b, a, n) * 4 + np.sin(2 * np.pi * 820 * t) * np.exp(-t / 0.02)
def save(name, x):
    with wave.open(f'{OUT}/{name}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
def pair(name, accent, normal):
    save(name + '-accent', up(prep(accent))); save(name, prep(normal) * 0.68); print(name)
pair('dry', load(P + 'Woodblock/wood_click3_vl2.wav'), load(P + 'Woodblock/wood_click3_vl1.wav'))
pair('round', load(P + 'Woodblock/wood_click_f_rr1.wav'), load(P + 'Woodblock/wood_click_pp_rr1.wav'))
pair('wood', load(OLD + '/oldwood-accent.wav'), load(OLD + '/oldwood.wav'))
pair('cowbell', load(P + 'Cowbells/Cowbell2_Normal_v3_rr1_Mid.wav'), load(P + 'Cowbells/Cowbell2_Muted_v3_rr1_Mid.wav'))
pair('tamb', load(P + 'Tambourine 1/Tamb1_Hit_v2_rr1_Mid.wav'), load(P + 'Tambourine 1/Tamb1_Hit_v1_rr1_Mid.wav'))
r = rim(); pair('rim', r, r)
