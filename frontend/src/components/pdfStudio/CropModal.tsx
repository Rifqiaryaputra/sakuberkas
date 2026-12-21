'use client';

import { useState } from 'react';
import { Crop as CropIcon, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import type { CropArea } from '@/lib/pdfStudio/types';

interface CropModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (crop: CropArea | null, scope: 'selected' | 'all') => void;
  onResetAll: () => void;
}

function clampPercent(raw: string): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(40, Math.max(0, parsed));
}

export function CropModal({ open, onClose, onApply, onResetAll }: CropModalProps) {
  const [top, setTop] = useState(8);
  const [bottom, setBottom] = useState(8);
  const [left, setLeft] = useState(8);
  const [right, setRight] = useState(8);
  const [scope, setScope] = useState<'selected' | 'all'>('selected');

  function updateValue(
    setter: (value: number) => void,
    raw: string,
  ) {
    setter(clampPercent(raw));
  }

  function handleReset() {
    setTop(0);
    setBottom(0);
    setLeft(0);
    setRight(0);
    onResetAll();
  }

  function handleApply() {
    const crop = { top, bottom, left, right };
    const isZero = top === 0 && bottom === 0 && left === 0 && right === 0;
    onApply(isZero ? null : crop, scope);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          <CropIcon className="w-4 h-4 text-mirai-500" aria-hidden="true" />
          Crop PDF (Pangkas Margin)
        </span>
      }
      description="Sesuaikan batas pemotongan area halaman dalam persen."
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
        <div className="flex justify-center rounded-xl bg-slate-100/80 dark:bg-canvas-dark p-4">
          <div className="relative w-36 aspect-[3/4] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark shadow-sm overflow-hidden p-3 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div className="h-2 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-1.5 w-5/6 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-1.5 w-4/5 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="h-1.5 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />

            <div
              className="pointer-events-none absolute border-2 border-dashed border-mirai-500 bg-mirai-500/10 transition-all"
              style={{
                top: `${top}%`,
                bottom: `${bottom}%`,
                left: `${left}%`,
                right: `${right}%`,
              }}
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="crop-top"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Atas (%)
              </label>
              <Input
                id="crop-top"
                type="number"
                min={0}
                max={40}
                value={top}
                onChange={(event) => updateValue(setTop, event.target.value)}
                className="h-9 px-2.5 text-center text-xs font-semibold"
              />
            </div>
            <div>
              <label
                htmlFor="crop-bottom"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Bawah (%)
              </label>
              <Input
                id="crop-bottom"
                type="number"
                min={0}
                max={40}
                value={bottom}
                onChange={(event) => updateValue(setBottom, event.target.value)}
                className="h-9 px-2.5 text-center text-xs font-semibold"
              />
            </div>
            <div>
              <label
                htmlFor="crop-left"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Kiri (%)
              </label>
              <Input
                id="crop-left"
                type="number"
                min={0}
                max={40}
                value={left}
                onChange={(event) => updateValue(setLeft, event.target.value)}
                className="h-9 px-2.5 text-center text-xs font-semibold"
              />
            </div>
            <div>
              <label
                htmlFor="crop-right"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Kanan (%)
              </label>
              <Input
                id="crop-right"
                type="number"
                min={0}
                max={40}
                value={right}
                onChange={(event) => updateValue(setRight, event.target.value)}
                className="h-9 px-2.5 text-center text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="crop-scope"
              className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              Terapkan pada
            </label>
            <Select
              id="crop-scope"
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as 'selected' | 'all')
              }
              className="h-9 text-xs"
            >
              <option value="selected">
                Halaman terpilih (atau semua jika kosong)
              </option>
              <option value="all">Semua halaman</option>
            </Select>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button type="button" variant="outline" size="md" onClick={handleReset}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </Button>
            <Button type="button" size="md" onClick={handleApply} className="flex-1">
              Terapkan Crop
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
