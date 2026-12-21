'use client';

import { useState } from 'react';
import { FilePlus2, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dropzone } from '@/components/ui/Dropzone';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import type { InsertPosition } from '@/lib/pdfStudio/types';

interface MergeModalProps {
  open: boolean;
  defaultPosition: InsertPosition;
  busy: boolean;
  onClose: () => void;
  onMergeFiles: (files: File[], position: InsertPosition) => void;
  onInsertSample: (position: InsertPosition) => void;
}

export function MergeModal({
  open,
  defaultPosition,
  busy,
  onClose,
  onMergeFiles,
  onInsertSample,
}: MergeModalProps) {
  const [position, setPosition] = useState<InsertPosition>(defaultPosition);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Gabungkan / Sisipkan PDF"
      description="Pilih file PDF dari perangkat Anda atau gunakan sampel."
    >
      <div className="space-y-4">
        <div>
          <label
            htmlFor="merge-position"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Posisi penempatan
          </label>
          <Select
            id="merge-position"
            value={position}
            onChange={(event) => setPosition(event.target.value as InsertPosition)}
            disabled={busy}
          >
            <option value="end">Di akhir dokumen</option>
            <option value="start">Di awal dokumen</option>
            <option value="after-selected">Setelah halaman yang dipilih</option>
          </Select>
        </div>

        <Dropzone
          inputId="merge-pdf-input"
          accept=".pdf,application/pdf"
          multiple
          disabled={busy}
          onFiles={(files) => onMergeFiles(files, position)}
          icon={<FilePlus2 className="w-6 h-6" aria-hidden="true" />}
          title={busy ? 'Memuat file PDF...' : 'Klik untuk pilih file PDF'}
          description="Bisa pilih lebih dari satu file sekaligus"
          className="py-6"
        />

        {busy ? (
          <p className="flex items-center justify-center gap-2 text-[11px] font-medium text-mirai-600 dark:text-mirai-200">
            <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Membaca halaman PDF...
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="subtle"
            size="sm"
            disabled={busy}
            onClick={() => onInsertSample(position)}
          >
            + Tambah 2 Halaman Sampel
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
