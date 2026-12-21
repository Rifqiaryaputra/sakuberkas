import type { Metadata } from 'next';
import { PasFotoWorkspace } from '@/components/pasFoto/PasFotoWorkspace';

export const metadata: Metadata = {
  title: 'Generator Pas Foto',
};

export default function PasFotoPage() {
  return <PasFotoWorkspace />;
}
