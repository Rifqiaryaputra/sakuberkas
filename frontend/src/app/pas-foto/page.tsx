import type { Metadata } from 'next';
import { Camera } from 'lucide-react';
import { WorkspacePlaceholder } from '@/components/layout/WorkspacePlaceholder';

export const metadata: Metadata = {
  title: 'Generator Pas Foto',
};

export default function PasFotoPage() {
  return (
    <WorkspacePlaceholder
      icon={<Camera className="w-7 h-7" aria-hidden="true" />}
      title={
        <>
          Generator{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Pas Foto A4
          </span>
        </>
      }
      description="Otomatis ganti warna background dengan AI, crop presisi, dan susun pas foto siap cetak ke kertas A4 (300 DPI)."
      phaseNote="Stepper dua tahap (Foto & Background, lalu Ukuran & Layout A4), pemisahan background AI di browser, dan ekspor PDF A4 akan dibangun pada fase berikutnya."
      features={['AI Background', 'Mix Ukuran', 'PDF A4 300 DPI']}
    />
  );
}
