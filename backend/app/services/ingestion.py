import io
import re
from pathlib import Path
from bs4 import BeautifulSoup
import httpx
from PIL import Image
from pypdf import PdfReader


def clean_whitespace(text: str) -> str:
    """Normalize line endings and collapse excessive blank lines."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_pdf_text(file_bytes: bytes) -> str:
    """Extract readable text across all pages of a PDF byte buffer."""
    reader = PdfReader(io.BytesIO(file_bytes))
    pages: list[str] = []
    for idx, page in enumerate(reader.pages, start=1):
        extracted = (page.extract_text() or "").strip()
        if extracted:
            pages.append(f"[Page {idx}]\n{extracted}")
    text = clean_whitespace("\n\n".join(pages))
    if not text:
        raise ValueError("No selectable text found in PDF. Try uploading a page screenshot/image for vision extraction.")
    return text


async def extract_url_text(url: str) -> tuple[str, str]:
    """Fetch a webpage and extract clean article title and readable text."""
    headers = {
        "User-Agent": "LearnMateLocalTutor/1.0 (+https://localhost)"
    }
    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()

    soup = BeautifulSoup(response.text, "html.parser")
    title = (soup.title.string.strip() if soup.title and soup.title.string else "") or url

    for tag in soup(["script", "style", "noscript", "nav", "footer", "aside", "header", "svg"]):
        tag.decompose()

    main_container = soup.find("main") or soup.find("article") or soup.body or soup
    blocks: list[str] = []
    for elem in main_container.find_all(["h1", "h2", "h3", "h4", "p", "li", "pre", "code"]):
        text = elem.get_text(" ", strip=True)
        if len(text) >= 20 or elem.name in {"h1", "h2", "h3"}:
            if elem.name in {"h1", "h2", "h3"}:
                blocks.append(f"\n## {text}")
            else:
                blocks.append(text)

    if not blocks:
        raw_fallback = main_container.get_text("\n", strip=True)
        blocks = [line for line in raw_fallback.splitlines() if len(line.strip()) > 15]

    cleaned = clean_whitespace("\n".join(blocks))
    if len(cleaned) < 30:
        raise ValueError("Could not extract meaningful study text from this URL.")
    return title[:255], cleaned


def inspect_image_metadata(file_bytes: bytes, filename: str) -> tuple[int, int, str]:
    """Validate image bytes using Pillow and return (width, height, format)."""
    with Image.open(io.BytesIO(file_bytes)) as img:
        width, height = img.size
        fmt = img.format or Path(filename).suffix.lstrip(".").upper() or "PNG"
    return width, height, fmt


def chunk_text(text: str, chunk_size: int = 160, overlap: int = 30) -> list[str]:
    """Split study text into overlapping word-window chunks while respecting paragraph boundaries."""
    cleaned = clean_whitespace(text)
    if not cleaned:
        return []

    paragraphs = [p.strip() for p in cleaned.split("\n\n") if p.strip()]
    words: list[str] = []
    for para in paragraphs:
        para_words = para.split()
        if para_words:
            words.extend(para_words)
            words.append("\n\n")

    if words and words[-1] == "\n\n":
        words.pop()

    if len(words) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    step = max(20, chunk_size - overlap)
    idx = 0
    while idx < len(words):
        window = words[idx : idx + chunk_size]
        chunk_str = " ".join(w for w in window if w != "\n\n").strip()
        if chunk_str:
            chunks.append(chunk_str)
        if idx + chunk_size >= len(words):
            break
        idx += step
    return chunks
