"""Pure conversion/compression implementations executed by the ARQ worker."""

from __future__ import annotations

import io
import logging
import os
import shutil
import subprocess
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from app.config import Settings
from app.formats import (
    CONVERSION_RULES,
    EXTENSION_KIND,
    IMAGE_EXTENSIONS,
    normalize_extension,
    normalize_level,
    normalize_target,
)

logger = logging.getLogger("sakuberkas.processing")


class ProcessingError(Exception):
    """Raised for expected, user-facing processing failures."""


@dataclass(slots=True)
class ProcessingResult:
    output_path: Path
    output_name: str


def _run(command: list[str], timeout: int) -> subprocess.CompletedProcess[str]:
    logger.debug("running subprocess: %s", command[0])
    try:
        return subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            shell=False,
        )
    except FileNotFoundError as exc:
        raise ProcessingError(f"Binary not found: {command[0]}") from exc
    except subprocess.TimeoutExpired as exc:
        raise ProcessingError("Processing timed out") from exc


def _unique_iso_profile() -> Path:
    """Create a throwaway LibreOffice profile so concurrent jobs never collide."""

    workdir = Path(tempfile.mkdtemp(prefix="sakuberkas-lo-")) / "profile"
    workdir.mkdir(parents=True, exist_ok=True)
    return workdir


def _file_uri(path: Path) -> str:
    return path.resolve().as_uri()


def _copy_named_input(source: Path, outdir: Path, target_ext: str) -> Path:
    """Give LibreOffice an ASCII stem; the original name may contain Unicode."""

    alias = outdir / f"__upload__{source.suffix}"
    if source.resolve() != alias.resolve():
        shutil.copyfile(source, alias)
    return alias


def run_libreoffice_convert(
    source: Path, outdir: Path, target_ext: str, settings: Settings, output_stem: str | None = None
) -> Path:
    outdir.mkdir(parents=True, exist_ok=True)
    profile = _unique_iso_profile()
    filter_map = {
        "pdf": "pdf:writer_pdf_Export",
        "docx": "docx:Office Open XML Text",
    }
    alias_source = outdir / f"__upload__{source.suffix}"
    if source.resolve() != alias_source.resolve():
        shutil.copyfile(source, alias_source)
    command = [
        settings.libreoffice_bin,
        "--headless",
        "--norestore",
        "--nolockcheck",
        "--nodefault",
        f"-env:UserInstallation={_file_uri(profile)}",
        "--convert-to",
        filter_map.get(target_ext, target_ext),
        "--outdir",
        str(outdir),
        str(alias_source),
    ]
    try:
        completed = _run(command, settings.subprocess_timeout_seconds)
    finally:
        shutil.rmtree(profile.parent, ignore_errors=True)
    produced = outdir / f"{alias_source.stem}.{target_ext}"
    expected = outdir / f"{(output_stem or source.stem)}.{target_ext}"
    if completed.returncode == 0 and produced.exists():
        if produced.resolve() != expected.resolve():
            if expected.exists():
                expected.unlink()
            produced.replace(expected)
    alias_source.unlink(missing_ok=True)
    if completed.returncode != 0 or not expected.exists():
        stderr = (completed.stderr or "").strip().splitlines()[-3:]
        raise ProcessingError(
            "LibreOffice conversion failed" + (f": {' '.join(stderr)}" if stderr else "")
        )
    return expected


PDF2DOCX_TUNING = {
    "connected_border_tolerance": 2.0,
    "min_border_clearance": 1.0,
    "line_overlap_threshold": 0.9,
    "line_break_free_space_ratio": 0.1,
    "new_paragraph_free_space_ratio": 0.85,
    "multi_processing": False,
}


def convert_pdf_to_docx_libreoffice(
    source: Path, destination: Path, settings: Settings | None = None
) -> Path:
    """Convert a PDF to DOCX with LibreOffice Writer's PDF import filter."""

    destination.parent.mkdir(parents=True, exist_ok=True)
    profile_root = Path(tempfile.mkdtemp(prefix="sakuberkas-lo-"))
    profile = profile_root / "profile"
    profile.mkdir(parents=True, exist_ok=True)
    binary = os.environ.get("SAKUBERKAS_LIBREOFFICE_BIN") or (
        settings.libreoffice_bin if settings is not None else "soffice"
    )
    timeout = settings.subprocess_timeout_seconds if settings is not None else 180
    command = [
        binary,
        "--headless",
        f"-env:UserInstallation={_file_uri(profile)}",
        "--infilter=writer_pdf_import",
        "--convert-to",
        "docx",
        "--outdir",
        str(destination.parent),
        str(source),
    ]
    try:
        completed = _run(command, timeout)
    finally:
        shutil.rmtree(profile_root, ignore_errors=True)
    produced = destination.parent / f"{source.stem}.docx"
    if completed.returncode != 0:
        stderr = (completed.stderr or "").strip().splitlines()[-3:]
        raise ProcessingError(
            "LibreOffice PDF to Word conversion failed"
            + (f": {' '.join(stderr)}" if stderr else "")
        )
    if produced.exists():
        if produced.resolve() != destination.resolve():
            if destination.exists():
                destination.unlink()
            produced.replace(destination)
    if not destination.exists():
        raise ProcessingError("PDF to Word conversion produced no output")
    return destination


def convert_pdf_to_docx(
    source: Path,
    destination: Path,
    *,
    engine: str = "pdf2docx",
    settings: Settings | None = None,
) -> Path:
    """Convert a PDF to DOCX using pdf2docx (default) or LibreOffice."""

    normalized_engine = (engine or "pdf2docx").strip().lower()
    if normalized_engine == "libreoffice":
        return convert_pdf_to_docx_libreoffice(source, destination, settings)
    if normalized_engine != "pdf2docx":
        raise ProcessingError(f"Unsupported PDF to Word engine: {engine}")
    from pdf2docx import Converter  # lazy import; heavy native dependency

    converter = None
    try:
        converter = Converter(str(source))
        converter.convert(str(destination), **PDF2DOCX_TUNING)
    except Exception as exc:  # pragma: no cover - pdf2docx raises many types
        raise ProcessingError("PDF to Word conversion failed") from exc
    finally:
        if converter is not None:
            try:
                converter.close()
            except Exception:  # pragma: no cover - cleanup best effort
                logger.debug("failed to close pdf2docx converter", exc_info=True)
    if not destination.exists():
        raise ProcessingError("PDF to Word conversion produced no output")
    return destination


def pdf_to_docx(
    source: Path,
    destination: Path,
    *,
    engine: str = "pdf2docx",
    settings: Settings | None = None,
) -> Path:
    return convert_pdf_to_docx(source, destination, engine=engine, settings=settings)


def pdf_to_xlsx(source: Path, destination: Path) -> Path:
    import pdfplumber
    from openpyxl import Workbook

    workbook = Workbook()
    default_sheet = workbook.active
    workbook.remove(default_sheet)
    try:
        with pdfplumber.open(str(source)) as pdf:
            for index, page in enumerate(pdf.pages, start=1):
                sheet = workbook.create_sheet(title=f"Halaman {index}"[:31])
                tables = page.extract_tables() or []
                row_cursor = 1
                for table in tables:
                    for row in table:
                        for col, value in enumerate(row, start=1):
                            sheet.cell(row=row_cursor, column=col, value=value)
                        row_cursor += 1
                    row_cursor += 1
                if not tables:
                    text = page.extract_text() or ""
                    for line_number, line in enumerate(text.splitlines(), start=1):
                        sheet.cell(row=line_number, column=1, value=line)
    except Exception as exc:
        raise ProcessingError("PDF to Excel conversion failed") from exc
    if len(workbook.worksheets) == 0:
        workbook.create_sheet(title="Halaman 1")
    workbook.save(destination)
    return destination


def pdf_to_markdown(source: Path, destination: Path) -> Path:
    import pdfplumber

    lines: list[str] = [f"# {source.stem}", ""]
    try:
        with pdfplumber.open(str(source)) as pdf:
            for index, page in enumerate(pdf.pages, start=1):
                lines.append(f"## Halaman {index}")
                lines.append("")
                text = page.extract_text() or ""
                lines.extend(text.splitlines())
                lines.append("")
    except Exception as exc:
        raise ProcessingError("PDF to Markdown conversion failed") from exc
    destination.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    return destination


def image_to_pdf(source: Path, destination: Path) -> Path:
    try:
        with Image.open(source) as image:
            if image.mode in ("RGBA", "P", "LA"):
                background = Image.new("RGB", image.size, "white")
                background.paste(image.convert("RGBA"), mask=image.convert("RGBA").split()[-1])
                image = background
            elif image.mode != "RGB":
                image = image.convert("RGB")
            image.save(destination, "PDF", resolution=72.0)
    except Exception as exc:
        raise ProcessingError("Image to PDF conversion failed") from exc
    return destination


def pdf_to_images(source: Path, destination: Path, target: str) -> Path:
    """Render the first page of a PDF to JPG/PNG using pypdfium2."""

    try:
        import pypdfium2 as pdfium
    except Exception as exc:  # pragma: no cover
        raise ProcessingError("PDF renderer is unavailable") from exc
    try:
        pdf = pdfium.PdfDocument(str(source))
        page = pdf[0]
        bitmap = page.render(scale=2)
        image = bitmap.to_pil()
        fmt = "PNG" if target == "png" else "JPEG"
        if fmt == "JPEG" and image.mode != "RGB":
            image = image.convert("RGB")
        image.save(destination, fmt)
        # close handles
        if hasattr(page, "close"):
            page.close()
        if hasattr(pdf, "close"):
            pdf.close()
    except Exception as exc:
        raise ProcessingError("PDF to image conversion failed") from exc
    return destination


def _run_ghostscript_pdf(source: Path, destination: Path, level: str, settings: Settings) -> Path:
    preset = {"light": "/printer", "medium": "/ebook", "maximum": "/screen"}.get(level, "/ebook")
    command = [
        settings.ghostscript_bin,
        "-sDEVICE=pdfwrite",
        "-dCompatibilityLevel=1.4",
        f"-dPDFSETTINGS={preset}",
        "-dNOPAUSE",
        "-dQUIET",
        "-dBATCH",
        "-dDetectDuplicateImages=true",
        f"-sOutputFile={destination}",
        str(source),
    ]
    completed = _run(command, settings.subprocess_timeout_seconds)
    if completed.returncode != 0 or not destination.exists():
        stderr = (completed.stderr or "").strip().splitlines()[-2:]
        raise ProcessingError(
            "Ghostscript compression failed" + (f": {' '.join(stderr)}" if stderr else "")
        )
    return destination


def _rewrite_zip_member_preserving_metadata(source_path: Path, sink, info: zipfile.ZipInfo) -> None:
    with source_path.open("rb") as handle:
        shutil.copyfileobj(handle, sink)


def compress_office_document(source: Path, destination: Path, level: str) -> Path:
    """Compress images under ``*/media/`` inside Office ZIP containers only.

    Text, formulas and layout XML are copied byte-for-byte.
    """

    quality = {"light": 82, "medium": 72, "maximum": 60}.get(level, 72)
    max_dimension = {"light": 2400, "medium": 1800, "maximum": 1400}.get(level, 1800)
    with zipfile.ZipFile(source, "r") as archive, zipfile.ZipFile(destination, "w") as output:
        for info in archive.infolist():
            if info.is_dir():
                output.writestr(info, b"")
                continue
            normalized_name = info.filename.replace("\\", "/")
            is_media = "/media/" in f"/{normalized_name}" or normalized_name.startswith("media/")
            payload = archive.read(info)
            if is_media and Path(normalized_name).suffix.lower() in IMAGE_EXTENSIONS:
                try:
                    payload = _recompress_image_bytes(payload, quality, max_dimension)
                except Exception:
                    # Leave unreadable or unsupported media untouched.
                    pass
            entry = zipfile.ZipInfo(info.filename, date_time=info.date_time)
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = info.external_attr
            output.writestr(entry, payload)
    return destination


def _recompress_image_bytes(payload: bytes, quality: int, max_dimension: int) -> bytes:
    with Image.open(io.BytesIO(payload)) as image:
        fmt = (image.format or "PNG").upper()
        original = image.copy()
        if max(original.size) > max_dimension:
            original.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
        candidates: list[bytes] = []
        if fmt in {"JPG", "JPEG"}:
            buffer = io.BytesIO()
            original.save(buffer, format="JPEG", quality=quality, optimize=True)
            candidates.append(buffer.getvalue())
        elif fmt == "PNG":
            # Flat/repetitive PNGs can grow if re-encoded; keep the smaller of
            # lossless optimized PNG and palette-quantized PNG.
            buffer = io.BytesIO()
            original.save(buffer, format="PNG", optimize=True)
            candidates.append(buffer.getvalue())
            quantized = original.convert("P", palette=Image.Palette.ADAPTIVE, colors=256)
            buffer = io.BytesIO()
            quantized.save(buffer, format="PNG", optimize=True)
            candidates.append(buffer.getvalue())
        elif fmt == "WEBP":
            buffer = io.BytesIO()
            original.save(buffer, format="WEBP", quality=quality, method=4)
            candidates.append(buffer.getvalue())
        else:
            buffer = io.BytesIO()
            original.save(buffer, format=fmt, quality=quality)
            candidates.append(buffer.getvalue())
        best = min(candidates, key=len)
        return best if len(best) < len(payload) else payload


def compress_pdf(source: Path, destination: Path, level: str, settings: Settings) -> Path:
    return _run_ghostscript_pdf(source, destination, level, settings)


def process_convert(
    source: Path,
    job_output_dir: Path,
    original_name: str,
    target: str,
    settings: Settings,
) -> ProcessingResult:
    source_ext = normalize_extension(Path(original_name).suffix)
    target_normalized = normalize_target(target)
    kind = EXTENSION_KIND.get(source_ext)
    rule = next(
        (
            r
            for r in CONVERSION_RULES
            if r.target == target_normalized
            and (
                (kind == "office" and r.kind == "office_to_pdf")
                or (kind == "pdf" and r.kind.startswith("pdf_to_"))
                or (kind == "image" and r.kind == "image_to_pdf")
            )
        ),
        None,
    )
    if rule is None:
        raise ProcessingError(
            f"Conversion from {source_ext} to .{target_normalized} is not supported"
        )
    output_dir = job_output_dir / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(original_name).stem or "sakuberkas"
    if rule.kind == "office_to_pdf":
        output = run_libreoffice_convert(source, output_dir, "pdf", settings, output_stem=stem)
    elif rule.kind == "pdf_to_office" and target_normalized == "docx":
        output = convert_pdf_to_docx(
            source,
            output_dir / f"{stem}.docx",
            engine="pdf2docx",
            settings=settings,
        )
    elif rule.kind == "pdf_to_office" and target_normalized == "xlsx":
        output = pdf_to_xlsx(source, output_dir / f"{stem}.xlsx")
    elif rule.kind == "pdf_to_markdown":
        output = pdf_to_markdown(source, output_dir / f"{stem}.md")
    elif rule.kind == "image_to_pdf":
        output = image_to_pdf(source, output_dir / f"{stem}.pdf")
    elif rule.kind == "pdf_to_image":
        output = pdf_to_images(
            source, output_dir / f"{stem}.{target_normalized}", target_normalized
        )
    else:  # pragma: no cover - exhaustive above
        raise ProcessingError("Unsupported conversion")
    return ProcessingResult(output_path=output, output_name=output.name)


def process_compress(
    source: Path,
    job_output_dir: Path,
    original_name: str,
    level: str | None,
    settings: Settings,
) -> ProcessingResult:
    source_ext = normalize_extension(Path(original_name).suffix)
    kind = EXTENSION_KIND.get(source_ext)
    normalized_level = normalize_level(level)
    output_dir = job_output_dir / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    suffix = Path(original_name).suffix or source_ext
    destination = output_dir / f"{Path(original_name).stem}_compressed{suffix}"
    if kind == "pdf":
        output = compress_pdf(source, destination, normalized_level, settings)
    elif kind == "office":
        output = compress_office_document(source, destination, normalized_level)
    else:
        raise ProcessingError(f"Compression is not supported for {source_ext}")
    return ProcessingResult(output_path=output, output_name=output.name)



_rembg_sessions: dict[str, object] = {}


def _get_rembg_session(model: str):
    from rembg import new_session

    session = _rembg_sessions.get(model)
    if session is None:
        session = new_session(model)
        _rembg_sessions[model] = session
    return session


def process_remove_bg(
    source: Path,
    job_output_dir: Path,
    original_name: str,
    settings: Settings,
) -> ProcessingResult:
    """Remove photo background with rembg (onnxruntime, CPU only).

    Runs inside the ARQ worker so the API container stays lightweight. Large
    photos are downscaled to ``settings.rembg_max_pixels`` before inference so
    a 4 GB RAM device does not swap.
    """

    from PIL import Image
    from rembg import remove

    try:
        with Image.open(source) as opened:
            opened.load()
            image = opened.convert("RGBA")
    except Exception as exc:  # pragma: no cover - depends on Pillow plugins
        raise ProcessingError("Gagal membaca file gambar untuk hapus latar.") from exc

    width, height = image.size
    if width <= 0 or height <= 0:
        raise ProcessingError("Dimensi gambar tidak valid.")
    pixels = width * height
    if pixels > settings.rembg_max_pixels:
        scale = (settings.rembg_max_pixels / pixels) ** 0.5
        image = image.resize(
            (max(1, int(width * scale)), max(1, int(height * scale))),
            Image.Resampling.LANCZOS,
        )

    output_dir = job_output_dir / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(original_name).stem or "foto"
    destination = output_dir / f"{stem}_nobg.png"

    try:
        session = _get_rembg_session(settings.rembg_model)
        cutout = remove(
            image,
            session=session,
            alpha_matting=True,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
            alpha_matting_erode_size=5,
            post_process_mask=True,
        )
    except ProcessingError:
        raise
    except Exception as exc:  # pragma: no cover - onnxruntime/model errors
        logger.exception("rembg failed")
        raise ProcessingError(
            "Gagal menghapus latar foto di server. Coba lagi atau gunakan mode lokal."
        ) from exc

    cutout.save(destination, format="PNG")
    return ProcessingResult(output_path=destination, output_name=destination.name)

def process_pdf_tool(
    source: Path,
    job_output_dir: Path,
    original_name: str,
    operation: str,
    settings: Settings,
    *,
    password: str | None = None,
    language: str | None = None,
) -> ProcessingResult:
    """Run a PDF Studio security/optimisation operation (pikepdf/OCRmyPDF)."""

    from app import pdf_tools  # lazy import keeps pikepdf out of API startup

    op = operation.strip().lower()
    if op not in {"protect", "unlock", "ocr", "repair"}:
        raise ProcessingError(f"Operasi PDF tidak dikenal: {operation}")
    output_dir = job_output_dir / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(original_name).stem or "sakuberkas"
    suffix_map = {
        "protect": "_protected",
        "unlock": "_unlocked",
        "ocr": "_ocr",
        "repair": "_repaired",
    }
    destination = output_dir / f"{stem}{suffix_map[op]}.pdf"

    if op == "protect":
        output = pdf_tools.protect_pdf(source, destination, password or "")
    elif op == "unlock":
        output = pdf_tools.unlock_pdf(source, destination, password)
    elif op == "ocr":
        output = pdf_tools.ocr_pdf(
            source,
            destination,
            language or pdf_tools.DEFAULT_OCR_LANGUAGE,
            settings,
        )
    else:  # repair
        output = pdf_tools.repair_pdf(source, destination)
    return ProcessingResult(output_path=output, output_name=output.name)