import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pdfjsRoot = path.join(root, 'node_modules', 'pdfjs-dist');
const targetRoot = path.join(root, 'public', 'pdfjs');

if (!existsSync(pdfjsRoot)) {
  console.error('pdfjs-dist is not installed. Run npm install first.');
  process.exit(1);
}

rmSync(targetRoot, { recursive: true, force: true });
mkdirSync(targetRoot, { recursive: true });

cpSync(path.join(pdfjsRoot, 'build', 'pdf.worker.min.mjs'), path.join(targetRoot, 'pdf.worker.min.mjs'));

for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  const from = path.join(pdfjsRoot, dir);
  if (existsSync(from)) {
    cpSync(from, path.join(targetRoot, dir), { recursive: true });
  }
}

console.log('PDF.js browser assets copied to public/pdfjs');
