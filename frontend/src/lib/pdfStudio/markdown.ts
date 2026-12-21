import type { PageItem, PdfSource } from './types';

function pageToMarkdown(pageNumber: number, lines: string[]): string {
  const body = lines.length
    ? lines.join('\n\n')
    : '_(Tidak ada teks yang dapat diekstrak dari halaman ini.)_';
  return `## Halaman ${pageNumber}\n\n${body}`;
}

/** Extract readable text from the current page order using PDF.js (client-side). */
export async function extractMarkdown({
  pages,
  sources,
  documentName,
}: {
  pages: PageItem[];
  sources: Map<string, PdfSource>;
  documentName: string;
}): Promise<string> {
  const sections: string[] = [];
  const title = documentName.replace(/\.pdf$/i, '') || 'Dokumen';

  for (let index = 0; index < pages.length; index += 1) {
    const item = pages[index];
    const source = sources.get(item.sourceId);
    if (!source) {
      sections.push(pageToMarkdown(index + 1, []));
      continue;
    }

    try {
      const page = await source.pdfjsDoc.getPage(item.sourceIndex + 1);
      const content = await page.getTextContent();
      const items: Array<{ str: string; transform: number[]; width: number }> = [];
      for (const entry of content.items) {
        if ('str' in entry && typeof entry.str === 'string' && entry.str.trim()) {
          items.push({
            str: entry.str,
            transform: entry.transform,
            width: entry.width,
          });
        }
      }

      const sorted = [...items].sort((a, b) => {
        const yDiff = b.transform[5] - a.transform[5];
        if (Math.abs(yDiff) > 2.5) return yDiff;
        return a.transform[4] - b.transform[4];
      });

      const lines: Array<{ y: number; text: string }> = [];
      let previousX = 0;

      for (const entry of sorted) {
        const y = entry.transform[5];
        const x = entry.transform[4];
        const lastLine = lines[lines.length - 1];
        const text = entry.str.replace(/\s+/g, ' ');

        if (lastLine && Math.abs(lastLine.y - y) <= 3) {
          const gap = x - previousX;
          const needsSpace =
            gap > (entry.width ?? 0) * 0.02 &&
            !lastLine.text.endsWith(' ') &&
            !text.startsWith(' ');
          lastLine.text += `${needsSpace ? ' ' : ''}${text}`;
        } else {
          lines.push({ y, text });
        }
        previousX = x + (entry.width ?? 0);
      }

      const cleaned = lines
        .map((line) => line.text.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      sections.push(pageToMarkdown(index + 1, cleaned));
    } catch (error) {
      console.error('Markdown page extraction error:', error);
      sections.push(pageToMarkdown(index + 1, []));
    }
  }

  return `# ${title}\n\n_Diekspor dari SakuBerkas PDF Studio._\n\n${sections.join('\n\n')}\n`;
}
