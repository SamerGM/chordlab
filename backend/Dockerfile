# ChordLab API + worker image (multi-arch: linux/arm64 for Oracle Ampere, linux/amd64)
FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    CHORDLAB_DATA=/data CHORDLAB_MODELS=/models TORCH_HOME=/models/torch HF_HOME=/models/hf

RUN apt-get update && apt-get install -y --no-install-recommends \
        ffmpeg rubberband-cli libsndfile1 git build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
# CPU-only torch wheels (the CUDA build is useless on a GPU-less server and 3 GB larger)
RUN pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt \
 && pip install --no-deps basic-pitch==0.4.0 \
 && pip install cython \
 && pip install --no-build-isolation "madmom @ git+https://github.com/CPJKU/madmom@27f032e8947204902c675e5e341a3faf5dc86dae" \
 && apt-get purge -y build-essential && apt-get autoremove -y

# Download model weights at build time (nothing is downloaded during a request).
ARG DEMUCS_MODEL=htdemucs
ARG WHISPER_MODEL=small
ARG KARAOKE_MODEL=UVR_MDXNET_KARA_2.onnx
RUN mkdir -p /models && \
    python -c "from demucs.pretrained import get_model; get_model('${DEMUCS_MODEL}'); get_model('htdemucs_6s')" && \
    python -c "from audio_separator.separator import Separator; Separator(model_file_dir='/models/uvr').load_model(model_filename='${KARAOKE_MODEL}')" && \
    python -c "from faster_whisper import WhisperModel; WhisperModel('${WHISPER_MODEL}', device='cpu', compute_type='int8', download_root='/models/whisper')"

COPY . .
RUN python -m pytest -q tests/test_theory.py

EXPOSE 8000
CMD ["uvicorn", "chordlab.api:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
