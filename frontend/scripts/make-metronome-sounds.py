# Build the metronome sound set: real recorded percussion (VCSL, CC0) + a synthesized classic click.
import subprocess, sys, wave, numpy as np
from scipy.signal import butter, lfilter
SRC = sys.argv[1]; OUT = sys.argv[2]; SR = 44100
def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()
def save(name, x, secs=0.38, gain=0.92):
    a = np.abs(x); thr = a.max() * 0.04
    start = max(0, int(np.argmax(a > thr)) - 40)          # trim silence before the hit
    x = x[start:start + int(SR * secs)]
    n = len(x); fade = min(n, int(SR * 0.06))
    x[n - fade:] *= np.linspace(1, 0, fade)               # gentle tail
    x = x / (np.abs(x).max() + 1e-9) * gain
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(f'{OUT}/{name}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    print(name, f'{n / SR:.2f}s')
P = SRC + '/Idiophones/Struck Idiophones/'
save('wood-accent', load(P + 'Woodblock/wood_click_ff.wav'))
save('wood', load(P + 'Woodblock/wood_click_mp.wav'), gain=0.8)
save('claves-accent', load(P + 'Claves/Claves1_Hit_v3_rr1_Mid.wav'))
save('claves', load(P + 'Claves/Claves1_Hit_v2_rr1_Mid.wav'), gain=0.8)
save('cowbell-accent', load(P + 'Cowbells/Cowbell1_Normal_v3_rr1_Mid.wav'), secs=0.45)
save('cowbell', load(P + 'Cowbells/Cowbell1_Muted_v3_rr1_Mid.wav'), gain=0.8)
save('agogo-accent', load(P + 'Agogo Bells/Agogo_High_v3_rr1_Mid.wav'), secs=0.45)
save('agogo', load(P + 'Agogo Bells/Agogo_Low_v2_rr1_Mid.wav'), secs=0.45, gain=0.85)
save('slap-accent', load(P + 'Slapstick/slapstick_rr1.wav'))
save('slap', load(P + 'Slapstick/slapstick_quiet_rr1.wav'), gain=0.75)
# classic digital click (like stage metronomes): a very short resonant tick
def tick(freq, decay):
    t = np.arange(int(SR * 0.08)) / SR
    rng = np.random.default_rng(1)
    noise = rng.standard_normal(len(t)) * np.exp(-t / 0.0015)
    b, a = butter(2, [freq * 0.8 / (SR / 2), freq * 1.25 / (SR / 2)], 'band')
    body = lfilter(b, a, noise) * 6 + np.sin(2 * np.pi * freq * t) * np.exp(-t / decay)
    return body.astype(np.float32)
save('click-accent', tick(2600, 0.012), secs=0.08)
save('click', tick(1700, 0.010), secs=0.08, gain=0.8)
