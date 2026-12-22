import type { Metadata } from 'next';
import { KonversiWorkspace } from '@/components/konversi/KonversiWorkspace';

export const metadata: Metadata = {
  title: 'Konversi Dokumen',
  description:
    'Konversi PDF, Word, Excel, PowerPoint, dan gambar secara bebas. Proses ringan di browser, konversi Office lewat VPS API.',
};

export default function KonversiDokumenPage() {
  return <KonversiWorkspace />;
}
