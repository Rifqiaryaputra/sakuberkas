import type { Metadata } from 'next';
import { ArrowLeftRight } from 'lucide-react';
import { WorkspacePlaceholder } from '@/components/layout/WorkspacePlaceholder';

export const metadata: Metadata = {
  title: 'Konversi Dokumen',
};

export default function KonversiDokumenPage() {
  return (
    <WorkspacePlaceholder
      maxWidthClassName="max-w-5xl"
      icon={<ArrowLeftRight className="w-7 h-7" aria-hidden="true" />}
      title={
        <>
          Konversi{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Dokumen
          </span>
        </>
      }
      description="Ubah format file PDF, Word, Excel, PowerPoint, hingga Gambar secara bebas seperti Google Translate. Cepat, rapi, dan langsung siap unduh."
      phaseNote="Panel dual-pane DARI ⇄ KE, dropzone file, validasi format, dan integrasi konversi browser/backend akan dibangun pada fase berikutnya."
      features={['Tukar Format', 'Rename Hasil', 'Kompres Ukuran']}
    />
  );
}
