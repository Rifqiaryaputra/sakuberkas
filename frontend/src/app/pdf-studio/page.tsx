import type { Metadata } from 'next';
import { FileText } from 'lucide-react';
import { WorkspacePlaceholder } from '@/components/layout/WorkspacePlaceholder';

export const metadata: Metadata = {
  title: 'PDF Studio',
};

export default function PdfStudioPage() {
  return (
    <WorkspacePlaceholder
      icon={<FileText className="w-7 h-7" aria-hidden="true" />}
      title={
        <>
          PDF{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Studio
          </span>
        </>
      }
      description="Gabung, pisah, atur halaman, beri watermark, kompres, hingga amankan PDF — semua dalam satu halaman."
      phaseNote="Workspace all-in-one dengan tab Atur Halaman, Edit & Watermark, Optimasi & Keamanan, serta PDF Intelligence akan dibangun pada fase berikutnya."
      features={['Atur Halaman', 'Edit & Watermark', 'Optimasi & Keamanan', 'PDF Intelligence']}
    />
  );
}
