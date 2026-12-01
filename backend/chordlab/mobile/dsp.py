"""Numpy-only audio features for the on-device engine: CQT (matches librosa.cqt to 0.3%), tuning, beats, chroma."""
from __future__ import annotations

import numpy as np

SR = 22050
CQT_N = 32768
CQT_HOP = 2048
N_BINS = 144
BPO = 24
FMIN = 32.70319566257483  # C1
_ALPHA = (2 ** (2 / BPO) - 1) / (2 ** (2 / BPO) + 1)
_Q = 1 / _ALPHA
_kcache: dict = {}


def _kernels(tuning: float):
    key = round(tuning, 3)
    if key in _kcache:
        return _kcache[key]
    freqs = FMIN * 2.0 ** (tuning / BPO) * 2.0 ** (np.arange(N_BINS) / BPO)
    lens = _Q * SR / freqs
    rows, cols, vals = [], [], []
    for k, f in enumerate(freqs):
        half = int(np.floor(lens[k] / 2))
        t = np.arange(-half, half)
        w = np.hanning(len(t) + 1)[:-1]
        sig = w * np.exp(1j * 2 * np.pi * f * t / SR)
        sig /= np.abs(sig).sum()
        buf = np.zeros(CQT_N, complex)
        buf[t + CQT_N // 2] = sig
        F = np.conj(np.fft.fft(buf)[: CQT_N // 2 + 1]) / CQT_N * np.sqrt(lens[k])
        # sparsify: keep the bins holding 99.5% of the kernel's energy
        mag = np.abs(F)
        order = np.argsort(-mag)
        cum = np.cumsum(mag[order] ** 2)
        keep = order[: int(np.searchsorted(cum, 0.995 * cum[-1])) + 1]
        rows.append(np.full(len(keep), k)); cols.append(keep); vals.append(F[keep])
    r, c, v = np.concatenate(rows), np.concatenate(cols), np.concatenate(vals)
    _kcache[key] = (r, c, v)
    return r, c, v


def cqt(y: np.ndarray, tuning: float = 0.0) -> np.ndarray:
    """|CQT| (144 x frames), librosa-compatible (center=True, constant padding)."""
    r, c, v = _kernels(tuning)
    nfr = 1 + len(y) // CQT_HOP
    yp = np.pad(y.astype(np.float32), (CQT_N // 2, CQT_N // 2))
    out = np.zeros((N_BINS, nfr), np.float32)
    B = 64
    for s in range(0, nfr, B):
        b = min(B, nfr - s)
        Y = np.fft.rfft(_frames(yp, s * CQT_HOP, b, CQT_N, CQT_HOP), axis=1)   # (b, N/2+1)
        prod = Y[:, c] * v                                   # (b, nnz)
        acc = _rowsum(prod, r)
        out[:, s:s + Y.shape[0]] = np.abs(acc).T
    return out


def _frames(y: np.ndarray, start: int, count: int, size: int, hop: int) -> np.ndarray:
    """Strided view of `count` frames (no copy; safe for 32-bit WebAssembly address space)."""
    need = start + (count - 1) * hop + size
    if need > len(y):
        y = np.pad(y, (0, need - len(y)))
    base = y[start:]
    return np.lib.stride_tricks.as_strided(base, shape=(count, size), strides=(hop * y.strides[0], y.strides[0]), writeable=False)


def _rowsum(prod: np.ndarray, r: np.ndarray) -> np.ndarray:
    # sum products belonging to each kernel row (r is sorted by construction)
    bounds = np.flatnonzero(np.diff(r)) + 1
    starts = np.concatenate([[0], bounds])
    return np.add.reduceat(prod, starts, axis=1)


def btc_features(y: np.ndarray, tuning: float, mean: float, std: float, chunk_s: float = 10.0) -> np.ndarray:
    """Normalised log-CQT frames exactly as chords_btc.frame_probabilities builds them (10 s chunks)."""
    chunk = int(SR * chunk_s)
    feats = []
    for s in range(0, len(y), chunk):
        seg = y[s:s + chunk]
        if len(seg) < CQT_HOP:
            break
        feats.append(cqt(seg, tuning))
    f = np.log(np.concatenate(feats, axis=1) + 1e-6).T
    return ((f - mean) / std).astype(np.float32)


def chroma_from_cqt(C: np.ndarray) -> np.ndarray:
    """12 x frames chroma: semitone bins fully, the quarter-tone bins split between neighbours."""
    ch = np.zeros((12, C.shape[1]), np.float32)
    for b in range(N_BINS):
        semi = b // 2
        if b % 2 == 0:
            ch[semi % 12] += C[b]
        else:
            ch[semi % 12] += 0.5 * C[b]
            ch[(semi + 1) % 12] += 0.5 * C[b]
    m = ch.max(axis=0, keepdims=True)
    return ch / np.maximum(m, 1e-9)


def stft_mag(y: np.ndarray, n_fft: int = 2048, hop: int = 512) -> np.ndarray:
    yp = np.pad(y.astype(np.float32), (n_fft // 2, n_fft // 2))
    nfr = 1 + (len(yp) - n_fft) // hop
    w = np.hanning(n_fft + 1)[:-1].astype(np.float32)
    out = np.empty((n_fft // 2 + 1, nfr), np.float32)
    for s in range(0, nfr, 512):
        b = min(512, nfr - s)
        out[:, s:s + b] = np.abs(np.fft.rfft(_frames(yp, s * hop, b, n_fft, hop) * w, axis=1)).T
    return out   # (bins, frames)


def estimate_tuning(y: np.ndarray) -> float:
    """Deviation from A440 in fractions of a semitone, from the strongest spectral peaks (parabolic interpolation)."""
    S = stft_mag(y[: SR * 90], 4096, 2048)
    freqs = np.arange(S.shape[0]) * SR / 4096
    devs, wts = [], []
    for j in range(0, S.shape[1], 2):
        col = S[:, j]
        thr = col.max() * 0.1
        pk = np.flatnonzero((col[1:-1] > col[:-2]) & (col[1:-1] >= col[2:]) & (col[1:-1] > thr)) + 1
        pk = pk[(freqs[pk] > 80) & (freqs[pk] < 2000)]
        for p in pk[:20]:
            a, b, c = np.log(col[p - 1] + 1e-9), np.log(col[p] + 1e-9), np.log(col[p + 1] + 1e-9)
            off = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0
            f = (p + off) * SR / 4096
            midi = 69 + 12 * np.log2(f / 440)
            devs.append(midi - np.round(midi)); wts.append(col[p])
    if not devs:
        return 0.0
    ang = np.array(devs) * 2 * np.pi
    w = np.array(wts)
    mean = np.angle(np.sum(w * np.exp(1j * ang))) / (2 * np.pi)
    return float(np.clip(round(mean, 3), -0.5, 0.5))


def _mel_fb(n_fft: int = 2048, n_mels: int = 128, fmax: float = SR / 2) -> np.ndarray:
    def hz2mel(f):
        return 2595 * np.log10(1 + np.asanyarray(f) / 700)

    def mel2hz(m):
        return 700 * (10 ** (np.asanyarray(m) / 2595) - 1)
    pts = mel2hz(np.linspace(hz2mel(0), hz2mel(fmax), n_mels + 2))
    fft_f = np.linspace(0, SR / 2, n_fft // 2 + 1)
    fb = np.zeros((n_mels, len(fft_f)), np.float32)
    for i in range(n_mels):
        lo, ce, hi = pts[i], pts[i + 1], pts[i + 2]
        fb[i] = np.maximum(0, np.minimum((fft_f - lo) / (ce - lo + 1e-9), (hi - fft_f) / (hi - ce + 1e-9)))
    return fb


def onset_envelopes(y: np.ndarray):
    """Spectral-flux onset strength (all bands and bass only) at 512-sample hop (~43 fps)."""
    S = stft_mag(y)
    fb = _mel_fb()
    M = 10 * np.log10(np.maximum(fb @ (S ** 2), 1e-10))
    M = np.maximum(M, M.max() - 80)
    flux = np.maximum(0, np.diff(M, axis=1, prepend=M[:, :1]))
    env = flux.mean(axis=0)
    bass = flux[:12].mean(axis=0)   # < ~250 Hz
    env -= np.convolve(env, np.ones(16) / 16, mode="same")   # detrend like librosa's lag filter
    env = np.maximum(env, 0)
    return env / (env.std() + 1e-9), bass


def track_beats(y: np.ndarray) -> tuple[list[float], np.ndarray]:
    """Ellis (2007) dynamic-programming beat tracker with a log-normal tempo prior at 120 BPM."""
    env, bass = onset_envelopes(y)
    fps = SR / 512
    n = len(env)
    if n < fps * 4:
        return [], bass
    # tempo: windowed autocorrelation averaged over the song
    win = int(fps * 8)
    ac = np.zeros(int(fps * 2) + 1)
    for s in range(0, max(1, n - win), win // 2):
        seg = env[s:s + win] - env[s:s + win].mean()
        full = np.correlate(seg, seg, mode="full")[len(seg) - 1:len(seg) - 1 + len(ac)]
        ac[:len(full)] += full
    lags = np.arange(len(ac))
    bpm = np.where(lags > 0, 60 * fps / np.maximum(lags, 1), 0)
    prior = np.exp(-0.5 * (np.log2(np.maximum(bpm, 1) / 120) / 1.0) ** 2) * ((bpm >= 40) & (bpm <= 240))
    score = ac * prior
    L = int(np.argmax(score))
    if 1 <= L < len(ac) - 1:
        a, b, c = score[L - 1], score[L], score[L + 1]
        den = a - 2 * b + c
        period = L + (0.5 * (a - c) / den if den else 0)
    else:
        period = 60 * fps / 120
    # DP
    sig = period / 32
    k = np.arange(-int(4 * sig) - 1, int(4 * sig) + 2)
    local = np.convolve(env, np.exp(-0.5 * (k / max(sig, 1e-3)) ** 2), mode="same")
    tight = 100.0
    cum = local.copy()
    back = -np.ones(n, int)
    lo, hi = int(round(period / 2)), int(round(period * 2))
    window = np.arange(-hi, -lo + 1)
    cost = -tight * np.log(-window / period) ** 2
    for i in range(n):
        idx = i + window
        ok = idx >= 0
        if not ok.any():
            continue
        cand = cum[idx[ok]] + cost[ok]
        j = int(np.argmax(cand))
        if cand[j] > 0:
            cum[i] = local[i] + cand[j]
            back[i] = idx[ok][j]
    # last beat: strongest local maximum near the end
    tail = cum[max(0, n - int(period * 2)):]
    i = int(np.argmax(tail)) + max(0, n - int(period * 2))
    beats = []
    while i >= 0:
        beats.append(i)
        i = back[i]
    beats = np.array(beats[::-1])
    # trim weak beats at the edges
    thr = 0.5 * np.sqrt(np.mean(local[beats] ** 2)) if len(beats) else 0
    while len(beats) and local[beats[0]] < thr:
        beats = beats[1:]
    while len(beats) and local[beats[-1]] < thr:
        beats = beats[:-1]
    return [round(float(b * 512 / SR), 4) for b in beats], bass


def downbeat_phase(beat_times: list[float], bass: np.ndarray, bpb: int = 4) -> int:
    if not beat_times:
        return 0
    idx = np.clip((np.array(beat_times) * SR / 512).astype(int), 0, len(bass) - 1)
    strength = bass[idx]
    return int(max(range(bpb), key=lambda ph: strength[ph::bpb].mean() if len(strength[ph::bpb]) else 0))


def beat_sync(chroma: np.ndarray, beats: list[float], hop: int = CQT_HOP) -> np.ndarray:
    """Median chroma per beat interval (first column = before the first beat), like librosa.util.sync."""
    frames = np.clip((np.array(beats) * SR / hop).astype(int), 0, chroma.shape[1] - 1)
    bounds = np.concatenate([[0], frames, [chroma.shape[1]]])
    cols = []
    for a, b in zip(bounds[:-1], bounds[1:]):
        b = max(b, a + 1)
        cols.append(np.median(chroma[:, a:min(b, chroma.shape[1])], axis=1) if a < chroma.shape[1] else np.zeros(12))
    return np.array(cols).T
