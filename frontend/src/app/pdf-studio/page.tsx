import type { Metadata } from 'next';
import { PdfStudioWorkspace } from '@/components/pdfStudio/PdfStudioWorkspace';

export const metadata: Metadata = {
  title: 'PDF Studio',
  description:
    'Gabung, pisah, atur halaman, beri watermark, kompres, hingga amankan PDF — semua diproses di browser Anda.',
};

export default function PdfStudioPage() {
  return <PdfStudioWorkspace />;
}
