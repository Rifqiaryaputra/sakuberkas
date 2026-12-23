"""Manual E2E smoke script against a running API + ARQ worker (not part of pytest)."""

from __future__ import annotations

import io
import time
import zipfile

import httpx
from PIL import Image

BASE = "http://127.0.0.1:8000"
API_KEY = __import__("os").environ["E2E_API_KEY"]


def make_docx() -> bytes:
    from docx import Document

    doc = Document()
    doc.add_heading("SakuBerkas E2E", level=1)
    doc.add_paragraph("Konversi Office ke PDF lewat antrean ARQ.")
    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


def make_pdf() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (400, 400), (91, 107, 240)).save(buffer, format="PDF")
    return buffer.getvalue()


def make_docx_with_media() -> bytes:
    image = Image.new("RGB", (1600, 1600))
    pixels = image.load()
    for x in range(1600):
        for y in range(1600):
            pixels[x, y] = ((x * 255) // 1600, (y * 255) // 1600, 128)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=98, subsampling=0)
    body = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body><w:p><w:r><w:t>Text stays</w:t></w:r></w:p></w:body></w:document>"
    )
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", body)
        archive.writestr("word/media/image1.jpg", buffer.getvalue())
    return out.getvalue()


def submit(client: httpx.Client, endpoint: str, filename: str, payload: bytes, data: dict) -> str:
    response = client.post(
        f"{BASE}/api/v1/{endpoint}",
        headers={"X-API-Key": API_KEY},
        files={"file": (filename, payload, "application/octet-stream")},
        data=data,
    )
    response.raise_for_status()
    body = response.json()
    print(f"  accepted {endpoint}: jobId={body['jobId']} queue={body['queue']}")
    return body["jobId"]


def wait_done(client: httpx.Client, job_id: str, timeout: float = 120.0) -> dict:
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        response = client.get(f"{BASE}/api/v1/jobs/{job_id}", headers={"X-API-Key": API_KEY})
        response.raise_for_status()
        last = response.json()
        if last["status"] in {"done", "failed"}:
            return last
        time.sleep(0.5)
    raise TimeoutError(f"job {job_id} still {last['status'] if last else 'unknown'}")


def download(client: httpx.Client, job_id: str) -> bytes:
    response = client.get(f"{BASE}/api/v1/download/{job_id}", headers={"X-API-Key": API_KEY})
    response.raise_for_status()
    return response.content


def main() -> None:
    with httpx.Client(timeout=60) as client:
        print("1. DOCX -> PDF")
        job = submit(client, "convert", "laporan.docx", make_docx(), {"target": "pdf"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        pdf = download(client, job)
        assert pdf.startswith(b"%PDF"), pdf[:10]
        print(f"  done output={status['output_name']} bytes={len(pdf)}")

        print("2. PDF -> DOCX")
        job = submit(client, "convert", "sumber.pdf", make_pdf(), {"target": "docx"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        docx = download(client, job)
        assert docx[:2] == b"PK"
        print(f"  done output={status['output_name']} bytes={len(docx)}")

        print("3. PDF -> XLSX")
        job = submit(client, "convert", "sumber.pdf", make_pdf(), {"target": "xlsx"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        xlsx = download(client, job)
        assert xlsx[:2] == b"PK"
        print(f"  done output={status['output_name']} bytes={len(xlsx)}")

        print("4. PDF -> PNG")
        job = submit(client, "convert", "sumber.pdf", make_pdf(), {"target": "png"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        png = download(client, job)
        assert png[:8] == b"\x89PNG\r\n\x1a\n"
        print(f"  done output={status['output_name']} bytes={len(png)}")

        print("5. PDF -> MD")
        job = submit(client, "convert", "sumber.pdf", make_pdf(), {"target": "md"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        md = download(client, job)
        assert md.startswith(b"#"), md[:40]
        assert status["output_name"] == "sumber.md", status
        print(f"  done output={status['output_name']} bytes={len(md)}")

        print("6. PNG -> PDF")
        png_payload = io.BytesIO()
        Image.new("RGB", (300, 300), (255, 0, 0)).save(png_payload, format="PNG")
        job = submit(client, "convert", "foto.png", png_payload.getvalue(), {"target": "pdf"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        assert download(client, job).startswith(b"%PDF")
        print(f"  done output={status['output_name']}")

        print("7. Compress PDF (Ghostscript)")
        job = submit(client, "compress", "sumber.pdf", make_pdf(), {"level": "maksimal"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        compressed = download(client, job)
        assert compressed.startswith(b"%PDF")
        print(f"  done output={status['output_name']} bytes={len(compressed)}")

        print("8. Compress DOCX (media only)")
        source = make_docx_with_media()
        job = submit(client, "compress", "dok.docx", source, {"level": "maksimal"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        compressed = download(client, job)
        print(f"  done output={status['output_name']} bytes={len(source)} -> {len(compressed)}")
        with zipfile.ZipFile(io.BytesIO(source)) as before, zipfile.ZipFile(
            io.BytesIO(compressed)
        ) as after:
            assert before.read("word/document.xml") == after.read("word/document.xml")
            before_media = before.read("word/media/image1.jpg")
            after_media = after.read("word/media/image1.jpg")
            assert len(after_media) < len(before_media)

        print("9. PDF protect (pikepdf AES-256) -> unlock roundtrip")
        job = submit(client, "pdf-tool", "rahasia.pdf", make_pdf(), {
            "operation": "protect",
            "password": "e2e-rahasia",
        })
        status = wait_done(client, job)
        assert status["status"] == "done", status
        assert status["target_format"] == "protect", status
        protected = download(client, job)
        assert protected.startswith(b"%PDF")
        import pikepdf

        with pikepdf.open(io.BytesIO(protected), password="e2e-rahasia") as pdf:
            assert pdf.is_encrypted
        try:
            pikepdf.open(io.BytesIO(protected))
            raise AssertionError("protected PDF should require password")
        except pikepdf.PasswordError:
            pass
        print(f"  done output={status['output_name']} bytes={len(protected)}")

        job = submit(client, "pdf-tool", status["output_name"], protected, {
            "operation": "unlock",
            "password": "e2e-rahasia",
        })
        status = wait_done(client, job)
        assert status["status"] == "done", status
        unlocked = download(client, job)
        with pikepdf.open(io.BytesIO(unlocked)) as pdf:
            assert not pdf.is_encrypted
            assert len(pdf.pages) == 1
        # Password must never leak into job status or persisted errors.
        assert "e2e-rahasia" not in str(status)
        print(f"  done output={status['output_name']} bytes={len(unlocked)}")

        print("10. PDF repair (qpdf via pikepdf)")
        job = submit(client, "pdf-tool", "rusak.pdf", make_pdf(), {"operation": "repair"})
        status = wait_done(client, job)
        assert status["status"] == "done", status
        repaired = download(client, job)
        with pikepdf.open(io.BytesIO(repaired)) as pdf:
            assert len(pdf.pages) == 1
        print(f"  done output={status['output_name']} bytes={len(repaired)}")

        print("11. PDF OCR (ocrmypdf ind+eng; fails readable if Tesseract absent)")
        job = submit(client, "pdf-tool", "scan.pdf", make_pdf(), {
            "operation": "ocr",
            "language": "ind+eng",
        })
        status = wait_done(client, job)
        if status["status"] == "done":
            assert download(client, job).startswith(b"%PDF")
            print(f"  done output={status['output_name']}")
        else:
            assert "OCR" in (status["error"] or ""), status
            print(f"  skipped (tesseract not installed): {status['error']}")

        print("12. Unsupported target -> 422")
        response = client.post(
            f"{BASE}/api/v1/convert",
            headers={"X-API-Key": API_KEY},
            files={"file": ("x.docx", make_docx(), "application/octet-stream")},
            data={"target": "exe"},
        )
        assert response.status_code == 422, response.status_code

        print("13. Missing key on read-only endpoints -> 401")
        response = client.get(f"{BASE}/api/v1/jobs/{job}", headers={"X-API-Key": "sb_live_wrong"})
        assert response.status_code == 401, response.status_code
        response = client.get(f"{BASE}/api/v1/jobs/{job}")
        assert response.status_code == 401, response.status_code

    print("ALL E2E CHECKS PASSED")


if __name__ == "__main__":
    main()
