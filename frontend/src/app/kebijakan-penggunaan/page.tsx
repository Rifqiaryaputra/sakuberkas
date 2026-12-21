import type { Metadata } from 'next';
import { LegalPlaceholder } from '@/components/layout/LegalPlaceholder';

export const metadata: Metadata = {
  title: 'Kebijakan Penggunaan Layanan',
};

export default function KebijakanPenggunaanPage() {
  return (
    <LegalPlaceholder
      title="Kebijakan Penggunaan Layanan"
      description="Aturan penggunaan layanan SakuBerkas."
    />
  );
}
