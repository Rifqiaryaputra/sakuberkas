import type { Metadata } from 'next';
import { ScannerWorkspace } from '@/components/scanner/ScannerWorkspace';

export const metadata: Metadata = {
  title: 'Scan Dokumen',
  description:
    'Scan dokumen ke PDF langsung dari kamera atau galeri. Deteksi kertas otomatis, koreksi perspektif, filter bersih, dan ekspor PDF 100% di browser.',
};

export default function ScanDokumenPage() {
  return <ScannerWorkspace />;
}
