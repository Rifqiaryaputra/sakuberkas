import type { Metadata } from 'next';
import { LegalPlaceholder } from '@/components/layout/LegalPlaceholder';

export const metadata: Metadata = {
  title: 'Informasi Pengelolaan dan Penghapusan File',
};

export default function PenghapusanFilePage() {
  return (
    <LegalPlaceholder
      title="Informasi Pengelolaan dan Penghapusan File"
      description="Cara SakuBerkas menyimpan sementara dan menghapus file pengguna."
    />
  );
}
