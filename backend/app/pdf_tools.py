"""PDF security, OCR and repair operations backed by pikepdf / OCRmyPDF.

All functions are synchronous and called from the ARQ worker. Every helper
raises :class:`app.processing.ProcessingError` for expected, user-facing
failures so the worker can mark the job as failed with a readable message.
"""

from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
from pathlib import Path

from app.config import Settings
from app.processing import ProcessingError

logger = logging.getLogger("sakuberkas.pdf_tools")

# OCRmyPDF language packs installed in the Docker image (see deploy/).
DEFAULT_OCR_LANGUAGE = "ind+eng"


def _pikepdf():
    try:
        import pikepdf
    except Exception as exc:  # pragma: no cover - dependency missing in slim env
        raise ProcessingError("pikepdf tidak tersedia di server") from exc
    return pikepdf


def is_pdf_encrypted(source: Path) -> bool:
    """Return True when the PDF requires a password to open."""

    pikepdf = _pikepdf()
    try:
        with pikepdf.open(str(source)) as pdf:
            return bool(pdf.is_encrypted)
    except pikepdf.PasswordError:
        return True
    except Exception as exc:  # pragma: no cover - corrupt file
        raise ProcessingError("File PDF tidak dapat dibaca") from exc


def protect_pdf(source: Path, destination: Path, password: str) -> Path:
    """Encrypt a PDF with AES-256 (R6) using pikepdf."""

    if not password:
        raise ProcessingError("Password tidak boleh kosong")
    pikepdf = _pikepdf()
    try:
        with pikepdf.open(str(source)) as pdf:
            if pdf.is_encrypted:
                raise ProcessingError("PDF sudah terkunci password")
            encryption = pikepdf.Encryption(
                user=password,
                owner=password,
                R=6,  # AES-256
                allow=pikepdf.Permissions(
                    extract=True,
                    modify_other=True,
                    modify_annotation=True,
                    modify_form=True,
                    modify_assembly=True,
                    print_highres=True,
                    print_lowres=True,
                    accessibility=True,
                ),
            )
            pdf.save(str(destination), encryption=encryption)
    except ProcessingError:
        raise
    except pikepdf.PasswordError as exc:
        raise ProcessingError("PDF terkunci password") from exc
    except Exception as exc:  # pragma: no cover - pikepdf raises many types
        raise ProcessingError("Gagal memproteksi PDF") from exc
    return destination


def unlock_pdf(source: Path, destination: Path, password: str | None = None) -> Path:
    """Remove password protection from a PDF using pikepdf."""

    pikepdf = _pikepdf()
    try:
        with pikepdf.open(str(source), password=password or "") as pdf:
            if not pdf.is_encrypted:
                raise ProcessingError("PDF tidak terkunci password")
            pdf.save(str(destination))
    except ProcessingError:
        raise
    except pikepdf.PasswordError as exc:
        raise ProcessingError("Password salah atau PDF tidak dapat dibuka") from exc
    except Exception as exc:  # pragma: no cover
        raise ProcessingError("Gagal membuka proteksi PDF") from exc
    return destination


def repair_pdf(source: Path, destination: Path) -> Path:
    """Reconstruct a damaged PDF's cross-reference table with qpdf/pikepdf."""

    pikepdf = _pikepdf()
    try:
        with pikepdf.open(str(source), allow_overwriting_input=True) as pdf:
            # qpdf (bundled in pikepdf) rebuilds xref tables and recovers
            # objects with broken offsets.
            pdf.save(
                str(destination),
                fix_metadata_version=True,
                linearize=False,
                object_stream_mode=pikepdf.ObjectStreamMode.generate,
            )
    except pikepdf.PasswordError as exc:
        raise ProcessingError("PDF terkunci password; buka proteksi terlebih dahulu") from exc
    except Exception as exc:  # pragma: no cover
        raise ProcessingError("Gagal memperbaiki PDF") from exc
    return destination


def ocr_pdf(
    source: Path,
    destination: Path,
    language: str = DEFAULT_OCR_LANGUAGE,
    settings: Settings | None = None,
    timeout: int = 240,
) -> Path:
    """Run OCRmyPDF (Tesseract, default ``ind+eng``) to add a text layer."""

    # OCRmyPDF is invoked through its own Python module so it works in the
    # worker venv and in the Docker image without a shell shim.
    workdir = Path(tempfile.mkdtemp(prefix="sakuberkas-ocr-"))
    try:
        command = [
            _ocrmypdf_command(),
            "--skip-text",
            "--language",
            language,
            "--output-type",
            "pdfa-2",
            "--optimize",
            "1",
            "--deskew",
            "--verbose",
            "0",
            str(source),
            str(destination),
        ]
        try:
            completed = subprocess.run(
                command,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
                cwd=str(workdir),
                shell=False,
            )
        except FileNotFoundError as exc:
            raise ProcessingError("OCRmyPDF tidak tersedia di server") from exc
        except subprocess.TimeoutExpired as exc:
            raise ProcessingError("OCR melebihi batas waktu") from exc
    finally:
        shutil.rmtree(workdir, ignore_errors=True)

    if completed.returncode != 0 or not destination.exists():
        stderr = (completed.stderr or "").strip().splitlines()[-3:]
        detail = " ".join(stderr) if stderr else ""
        # OCRmyPDF exits 6 when a PDF already contains text (--skip-text
        # exits 0 instead, but guard against custom builds).
        if completed.returncode == 6 and Path(str(source)).exists():
            shutil.copyfile(source, destination)
            return destination
        raise ProcessingError("OCR gagal" + (f": {detail}" if detail else ""))
    return destination


def _ocrmypdf_command() -> str:
    """Resolve the OCRmyPDF console script next to the running Python."""

    import sys

    candidate = Path(sys.executable).parent / (
        "ocrmypdf.exe" if sys.platform == "win32" else "ocrmypdf"
    )
    if candidate.exists():
        return str(candidate)
    found = shutil.which("ocrmypdf")
    if found:
        return found
    return "ocrmypdf"


__all__ = [
    "DEFAULT_OCR_LANGUAGE",
    "is_pdf_encrypted",
    "ocr_pdf",
    "protect_pdf",
    "repair_pdf",
    "unlock_pdf",
]
