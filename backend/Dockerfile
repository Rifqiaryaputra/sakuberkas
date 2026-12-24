# SakuBerkas backend image (FastAPI API and ARQ worker).
# Berisi LibreOffice headless, Ghostscript, qpdf, OCRmyPDF, dan Tesseract
# dengan paket bahasa Indonesia + Inggris.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PATH="/app/.venv/bin:$PATH" \
    SAKUBERKAS_LIBREOFFICE_BIN=soffice \
    SAKUBERKAS_GHOSTSCRIPT_BIN=gs \
    U2NET_HOME=/cache/rembg

# System dependencies:
# - LibreOffice Writer/Calc/Impress untuk konversi Office -> PDF
# - Ghostscript untuk kompresi PDF
# - qpdf + pikepdf (wheel) untuk repair/proteksi PDF
# - OCRmyPDF (wheel pip) + Tesseract `ind` + `eng`, unpaper, pngquant
# - font Liberation + pustaka grafis minimal untuk LibreOffice headless
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libreoffice-writer \
        libreoffice-calc \
        libreoffice-impress \
        ghostscript \
        qpdf \
        unpaper \
        pngquant \
        tesseract-ocr \
        tesseract-ocr-ind \
        tesseract-ocr-eng \
        fonts-liberation \
        libgl1 \
        libgomp1 \
        libxinerama1 \
        libsm6 \
        libice6 \
        libxrender1 \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies from the lockfile first for better layer caching.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY app ./app

RUN useradd --create-home --uid 10001 sakuberkas \
    && mkdir -p /app/data /tmp/sakuberkas_jobs /cache/rembg \
    && chown -R sakuberkas:sakuberkas /app/data /tmp/sakuberkas_jobs /cache/rembg

USER sakuberkas

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
