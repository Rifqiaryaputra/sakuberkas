"""Supported file types and conversion/compression capability rules."""

from __future__ import annotations

from dataclasses import dataclass

OFFICE_EXTENSIONS = {".docx", ".xlsx", ".pptx"}
OFFICE_LEGACY_EXTENSIONS = {".doc", ".xls", ".ppt"}
OFFICE_ALL = OFFICE_EXTENSIONS | OFFICE_LEGACY_EXTENSIONS
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
PDF_EXTENSIONS = {".pdf"}
ALLOWED_EXTENSIONS = OFFICE_ALL | IMAGE_EXTENSIONS | PDF_EXTENSIONS

# Extensions that map to a "kind" understood by the worker.
EXTENSION_KIND = {
    **{ext: "office" for ext in OFFICE_ALL},
    **{ext: "image" for ext in IMAGE_EXTENSIONS},
    ".pdf": "pdf",
}

COMPRESSION_LEVELS = ("light", "medium", "maximum")
# Map UI level names to quality presets.
COMPRESSION_ALIASES = {
    "ringan": "light",
    "sedang": "medium",
    "maksimal": "maximum",
    "low": "light",
    "high": "maximum",
}


@dataclass(frozen=True, slots=True)
class ConversionRule:
    target: str
    engine: str
    kind: str  # "office_to_pdf", "pdf_to_office", "image_to_pdf", "pdf_to_image"


CONVERSION_RULES: tuple[ConversionRule, ...] = (
    # Office -> PDF
    *(ConversionRule(target="pdf", engine="libreoffice", kind="office_to_pdf") for _ in OFFICE_ALL),
    # PDF -> Office
    ConversionRule(target="docx", engine="pdf2docx", kind="pdf_to_office"),
    ConversionRule(target="xlsx", engine="pdfplumber+openpyxl", kind="pdf_to_office"),
    # Image -> PDF
    *(ConversionRule(target="pdf", engine="pillow", kind="image_to_pdf") for _ in IMAGE_EXTENSIONS),
    # PDF -> Image
    *(
        ConversionRule(target=target, engine="pdfium", kind="pdf_to_image")
        for target in ("jpg", "jpeg", "png")
    ),
    # PDF -> Markdown (case-sensitive tests expect this option)
    ConversionRule(target="md", engine="pdfplumber", kind="pdf_to_markdown"),
)

CONVERSION_TARGETS = {
    "pdf": {"label": "PDF"},
    "docx": {"label": "Word (.docx)"},
    "xlsx": {"label": "Excel (.xlsx)"},
    "jpg": {"label": "JPG"},
    "jpeg": {"label": "JPEG"},
    "png": {"label": "PNG"},
    "md": {"label": "Markdown"},
}


def normalize_extension(extension: str) -> str:
    ext = extension.lower()
    if not ext.startswith("."):
        ext = f".{ext}"
    return ext


def normalize_target(target: str) -> str:
    return target.lower().lstrip(".")


def normalize_level(level: str | None) -> str:
    if not level:
        return "medium"
    normalized = level.strip().lower()
    return COMPRESSION_ALIASES.get(normalized, normalized)


def supported_targets_for(extension: str) -> list[str]:
    ext = normalize_extension(extension)
    kind = EXTENSION_KIND.get(ext)
    if kind is None:
        return []
    targets: list[str] = []
    for rule in CONVERSION_RULES:
        if kind == "office" and rule.kind == "office_to_pdf":
            targets.append(rule.target)
        elif kind == "pdf" and rule.kind.startswith("pdf_to_"):
            targets.append(rule.target)
        elif kind == "image" and rule.kind == "image_to_pdf":
            targets.append(rule.target)
    return sorted(set(targets))


def is_conversion_allowed(source_ext: str, target: str) -> bool:
    return normalize_target(target) in supported_targets_for(source_ext)


def compression_supported(extension: str) -> bool:
    kind = EXTENSION_KIND.get(normalize_extension(extension))
    return kind in {"pdf", "office"}


# PDF Studio "Optimasi & Keamanan" operations that run on the backend.
PDF_TOOL_OPERATIONS = ("protect", "unlock", "ocr", "repair")

# Magic-byte signatures checked right after the upload is streamed to disk.
_ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
_OLE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def magic_bytes_match(extension: str, header: bytes) -> bool:
    """Return True when ``header`` matches the real file signature of ``extension``."""

    ext = normalize_extension(extension)
    if ext == ".pdf":
        return header.startswith(b"%PDF-")
    if ext in {".jpg", ".jpeg"}:
        return header.startswith(b"\xff\xd8\xff")
    if ext == ".png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == ".webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    if ext in OFFICE_EXTENSIONS:
        return header.startswith(_ZIP_MAGIC)
    if ext in OFFICE_LEGACY_EXTENSIONS:
        return header.startswith(_OLE_MAGIC)
    return False


def pdf_tool_supported(extension: str) -> bool:
    return normalize_extension(extension) in PDF_EXTENSIONS
