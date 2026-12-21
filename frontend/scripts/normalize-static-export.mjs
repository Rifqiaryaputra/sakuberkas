// Workaround for Next.js 16 static export on Windows.
// On Windows, RSC segment payloads are written to nested directories such as
//   out/<route>/__next.<route>/__PAGE__.txt
// while the client requests the flat dot-separated file
//   out/<route>/__next.<route>.__PAGE__.txt
// This script flattens those nested `__next.*` directories. It is a no-op on
// platforms where the export already writes flat filenames.
import { existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'out');

function walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) walk(join(dir, entry.name));
  }

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('__next.')) continue;

    const nestedDir = join(dir, entry.name);
    for (const inner of readdirSync(nestedDir, { recursive: true, withFileTypes: true })) {
      if (!inner.isFile()) continue;
      const source = join(inner.parentPath, inner.name);
      const expanded = relative(nestedDir, source).split(sep).join('.');
      const destination = join(dir, `${entry.name}.${expanded}`);
      if (statSync(source).isFile() && !existsSync(destination)) {
        renameSync(source, destination);
      }
    }
    rmSync(nestedDir, { recursive: true, force: true });
  }
}

walk(outDir);
