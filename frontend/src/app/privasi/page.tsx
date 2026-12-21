import type { Metadata } from 'next';
import { LegalPlaceholder } from '@/components/layout/LegalPlaceholder';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi',
};

export default function PrivasiPage() {
  return (
    <LegalPlaceholder
      title="Kebijakan Privasi"
      description="Informasi mengenai pengelolaan data dan privasi pengguna SakuBerkas."
    />
  );
}
