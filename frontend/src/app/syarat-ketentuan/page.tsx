import type { Metadata } from 'next';
import { LegalPlaceholder } from '@/components/layout/LegalPlaceholder';

export const metadata: Metadata = {
  title: 'Syarat dan Ketentuan',
};

export default function SyaratKetentuanPage() {
  return (
    <LegalPlaceholder
      title="Syarat dan Ketentuan"
      description="Ketentuan penggunaan layanan SakuBerkas."
    />
  );
}
