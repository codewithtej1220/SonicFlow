FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DEFAULT_TIMEOUT=180 \
    HF_HUB_DOWNLOAD_TIMEOUT=180

WORKDIR /app

COPY requirements.txt .
# pip doesn't resume a download that stalls, so try again before failing the build.
RUN pip install -r requirements.txt || pip install -r requirements.txt || pip install -r requirements.txt

# Download Shruti's Hindi and English model (about 32 MB, Apache-2.0) at build
# time, pinned to one revision, so transcription works offline. If the download
# fails, the build carries on and the model downloads on first use instead.
RUN python -c "from huggingface_hub import snapshot_download as d; d('udgamlabs/Shruti-ONNX', revision='77a3b4cdb7e3c80e7ba4dc814853c8474788df97', allow_patterns=['hi/onnx/*', 'LICENSE', 'NOTICE'], local_dir='/models/shruti')" || rm -rf /models/shruti

COPY . .
RUN mkdir -p /app/data /app/videos

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
