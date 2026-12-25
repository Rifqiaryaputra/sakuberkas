'use client';

import {
  ChangeEvent,
  DragEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Crop as CropIcon,
  Download,
  FileCode2,
  FilePlus2,
  FileUp,
  Grid2X2,
  Info,
  LoaderCircle,
  Lock,
  LockKeyhole,
  LockOpen,
  Minimize2,
  PenLine,
  Pencil,
  RotateCw,
  ScanLine,
  ScanText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dropzone } from '@/components/ui/Dropzone';
import { FilenameInput } from '@/components/ui/FilenameInput';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Toggle } from '@/components/ui/Toggle';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import {
  ApiTimeoutError,
  type AiTranslateLanguage,
  compressFile,
  describeApiError,
  downloadJobFile,
  runPdfTool,
  summarizePdfText,
  translatePdfText,
  waitForJob,
  type JobStatusResponse,
  type PdfToolOperation,
} from '@/lib/api';
import {
  PdfPasswordError,
  buildEditedPdf,
  loadPdfSource,
} from '@/lib/pdfStudio/document';
import { extractMarkdown } from '@/lib/pdfStudio/markdown';
import { CropModal } from '@/components/pdfStudio/CropModal';
import { PageThumbnail } from '@/components/pdfStudio/PageThumbnail';
import { SignModal } from '@/components/pdfStudio/SignModal';
import type {
  CompressLevel,
  CropArea,
  InsertPosition,
  OverlaySettings,
  PageItem,
  PageNumberFormat,
  PageNumberMargin,
  PageNumberPosition,
  PdfSource,
  SignaturePlacement,
  SignatureScope,
  StudioTab,
} from '@/lib/pdfStudio/types';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

const COMPRESS_RATIOS: Record<CompressLevel, number> = {
  low: 0.8,
  medium: 0.6,
  high: 0.35,
};

const TABS: Array<{
  id: StudioTab;
  label: string;
  icon: typeof Grid2X2;
}> = [
  { id: 'organize', label: 'Atur Halaman', icon: Grid2X2 },
  { id: 'edit', label: 'Edit & Watermark', icon: Pencil },
  { id: 'optimize', label: 'Optimasi & Keamanan', icon: ShieldCheck },
  { id: 'intelligence', label: 'PDF Intelligence', icon: Zap },
];

const PAGE_NUMBER_POSITION_ORDER: Array<
  PageNumberPosition | 'blank'
> = [
  'top-left',
  'top-center',
  'top-right',
  'blank',
  'blank',
  'blank',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

function createInitialOverlay(): OverlaySettings {
  return {
    watermarkOn: false,
    watermarkText: 'RAHASIA',
    pageNumOn: false,
    pageNumPos: 'bottom-center',
    pageNumMargin: 'recommended',
    pageNumFirst: 1,
    pageNumFrom: 1,
    pageNumTo: 1,
    pageNumFormat: 'number',
  };
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  const kb = bytes / 1024;
  if (kb >= 1) return `${Math.round(kb)} KB`;
  return `${Math.round(bytes)} B`;
}

function getBaseName(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '');
}

function isPdfFile(file: File): boolean {
  return (
    file.type === 'application/pdf' ||
    /\.pdf$/i.test(file.name)
  );
}

function sanitizeOutputName(value: string): string {
  return value.trim().replace(/\.pdf$/i, '') || 'dokumen_hasil';
}

function parseSplitGroups(
  value: string,
  maxPages: number,
): { groups: number[][]; error: string | null } {
  const error = `Rentang split tidak valid (maksimal halaman ${maxPages})`;
  const parts = value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return { groups: [], error: null };

  const groups: number[][] = [];
  for (const part of parts) {
    let indices: number[] = [];
    if (part.includes('-')) {
      const pieces = part.split('-');
      if (pieces.length !== 2) return { groups: [], error };
      const start = Number.parseInt(pieces[0].trim(), 10);
      const end = Number.parseInt(pieces[1].trim(), 10);
      if (!Number.isFinite(start) || !Number.isFinite(end)) {
        return { groups: [], error };
      }
      const from = Math.min(start, end);
      const to = Math.max(start, end);
      if (from < 1 || to > maxPages) return { groups: [], error };
      for (let page = from; page <= to; page += 1) indices.push(page - 1);
    } else {
      const page = Number.parseInt(part, 10);
      if (!Number.isFinite(page) || page < 1 || page > maxPages) {
        return { groups: [], error };
      }
      indices = [page - 1];
    }
    groups.push(indices);
  }
  return { groups, error: null };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadBytes(bytes: Uint8Array, filename: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadBlob(
    new Blob([copy], { type: 'application/pdf' }),
    filename,
  );
}

function downloadText(text: string, filename: string) {
  downloadBlob(
    new Blob([text], { type: 'text/markdown;charset=utf-8' }),
    filename,
  );
}

export function PdfStudioWorkspace() {
  const { toast: showToast } = useToast();

  const [activeTab, setActiveTab] = useState<StudioTab>('organize');
  const [activeFileName, setActiveFileName] = useState('');
  const [fileBytes, setFileBytes] = useState(0);
  const [isProtected, setIsProtected] = useState(false);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [overlay, setOverlay] = useState<OverlaySettings>(createInitialOverlay);
  const [insertPosition, setInsertPosition] = useState<InsertPosition>('end');
  const [splitRange, setSplitRange] = useState('');
  const [splitStatus, setSplitStatus] = useState('');
  const [compressLevel, setCompressLevel] = useState<CompressLevel>('medium');
  const [exportName, setExportName] = useState('');
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [isMarkdownBusy, setIsMarkdownBusy] = useState(false);
  const [markdownResult, setMarkdownResult] = useState<{
    content: string;
    filename: string;
  } | null>(null);
  const [splitError, setSplitError] = useState('');
  const [splitDownloadList, setSplitDownloadList] = useState<
    Array<{ filename: string; bytes: Uint8Array; label: string }>
  >([]);
  const [aiAction, setAiAction] = useState<'summary' | 'translate' | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiTranslateLang, setAiTranslateLang] =
    useState<AiTranslateLanguage>('English');
  const [aiResult, setAiResult] = useState<{
    kind: 'summary' | 'translate';
    content: string;
    filename: string;
    label: string;
  } | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [signModalOpen, setSignModalOpen] = useState(false);

  // Backend Optimasi & Keamanan (PRD PDFS-1..4)
  const [pdfPassword, setPdfPassword] = useState('');
  const [optimizeBusy, setOptimizeBusy] = useState<
    PdfToolOperation | 'compress' | null
  >(null);
  const [optimizeProgress, setOptimizeProgress] = useState('');
  const [optimizeQueueNote, setOptimizeQueueNote] = useState<string | null>(null);
  const [optimizeResult, setOptimizeResult] = useState<{
    operation: PdfToolOperation | 'compress';
    filename: string;
    size: number;
  } | null>(null);
  const activeFileBytesRef = useRef<Uint8Array | null>(null);
  const optimizeAbortRef = useRef<AbortController | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);
  const [sourcesMap, setSourcesMap] = useState<Map<string, PdfSource>>(
    () => new Map(),
  );
  const sourcesRef = useRef<Map<string, PdfSource>>(sourcesMap);
  const pagesRef = useRef<PageItem[]>([]);
  const sourceCounterRef = useRef(0);
  const pageCounterRef = useRef(0);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    const sources = sourcesRef.current;
    return () => {
      sources.forEach((source) => {
        void source.pdfjsDoc.loadingTask.destroy().catch(() => undefined);
      });
      sources.clear();
    };
  }, []);

  const selectedCount = useMemo(
    () => pages.filter((page) => page.selected).length,
    [pages],
  );
  const allSelected = pages.length > 0 && selectedCount === pages.length;
  const showLockedState = isProtected && pages.length === 0;
  const hasPages = pages.length > 0;
  const hasActiveFile = Boolean(activeFileName);

  const baseName = getBaseName(activeFileName) || 'dokumen';
  const compressEstimate = fileBytes * COMPRESS_RATIOS[compressLevel];
  const signPreviewPage =
    pages.find((page) => page.selected) || pages[pages.length - 1] || null;
  const signPreviewTitle =
    signPreviewPage?.title || 'Pratinjau Penempatan';
  const splitPreview = useMemo(
    () =>
      splitRange.trim() && pages.length > 0
        ? parseSplitGroups(splitRange, pages.length)
        : null,
    [splitRange, pages.length],
  );
  const isSplitMode = Boolean(splitRange.trim());
  const splitFileCount =
    splitPreview && !splitPreview.error ? splitPreview.groups.length : 0;

  useEffect(() => {
    if (insertPosition === 'after-selected' && selectedCount === 0) {
      setInsertPosition('end');
    }
  }, [insertPosition, selectedCount]);

  function nextSourceId(): string {
    sourceCounterRef.current += 1;
    return `source-${sourceCounterRef.current}`;
  }

  function nextPageId(): string {
    pageCounterRef.current += 1;
    return `page-${pageCounterRef.current}`;
  }

  function replaceSources(nextSources: Map<string, PdfSource>) {
    sourcesRef.current = nextSources;
    setSourcesMap(nextSources);
  }

  function destroyAllSources() {
    sourcesRef.current.forEach((source) => {
      void source.pdfjsDoc.loadingTask.destroy().catch(() => undefined);
    });
    replaceSources(new Map());
  }

  function createPagesForSource(
    source: PdfSource,
    titlePrefix: string | null,
  ): PageItem[] {
    return Array.from({ length: source.pageCount }, (_, index) => ({
      id: nextPageId(),
      sourceId: source.id,
      sourceIndex: index,
      title: titlePrefix
        ? `${titlePrefix} • Hal ${index + 1}`
        : `Halaman ${index + 1}`,
      rotation: 0,
      landscape: false,
      selected: false,
      crop: null,
      signature: null,
    }));
  }

  function applyLoadedSource(source: PdfSource, byteLength: number, filename: string) {
    destroyAllSources();
    replaceSources(new Map([[source.id, source]]));
    activeFileBytesRef.current = source.bytes;
    const nextPages = createPagesForSource(source, null);
    pagesRef.current = nextPages;
    setPages(nextPages);
    setActiveFileName(filename);
    setFileBytes(byteLength);
    setIsProtected(false);
    setExportName(`${getBaseName(filename)}_edited`);
    setOptimizeResult(null);
    setOverlay((previous) => ({
      ...previous,
      watermarkOn: false,
      pageNumOn: false,
      pageNumFirst: 1,
      pageNumFrom: 1,
      pageNumTo: nextPages.length,
    }));
    setSplitRange('');
    setSplitError('');
    setSplitStatus('');
    setSplitDownloadList([]);
    setInsertPosition('end');
    setMarkdownResult(null);
    setAiResult(null);
    setAiError('');
    setActiveTab('organize');
  }

  function applyLockedFile(
    filename: string,
    byteLength: number,
    rawBytes?: Uint8Array | null,
  ) {
    destroyAllSources();
    activeFileBytesRef.current = rawBytes ?? null;
    pagesRef.current = [];
    setPages([]);
    setActiveFileName(filename);
    setFileBytes(byteLength);
    setIsProtected(true);
    setExportName(`${getBaseName(filename)}_edited`);
    setOptimizeResult(null);
    setSplitRange('');
    setSplitError('');
    setSplitStatus('');
    setSplitDownloadList([]);
    setInsertPosition('end');
    setMarkdownResult(null);
    setAiResult(null);
    setAiError('');
    setActiveTab('organize');
  }

  async function handleActiveUpload(files: File[]) {
    const file = files[0];
    if (!file) return;
    if (!isPdfFile(file)) {
      showToast('Mohon unggah file PDF (.pdf) yang valid.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast('Ukuran file melebihi batas 50 MB.', 'error');
      return;
    }

    setIsLoadingDoc(true);
    let rawBytes: Uint8Array | null = null;
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      rawBytes = bytes;
      const source = await loadPdfSource(bytes, nextSourceId(), file.name);
      applyLoadedSource(source, bytes.byteLength, file.name);
      showToast(`File ${file.name} berhasil dimuat`, 'success');
    } catch (error) {
      if (error instanceof PdfPasswordError) {
        applyLockedFile(file.name, file.size, rawBytes);
        showToast(
          'PDF terkunci password. Gunakan tab Optimasi & Keamanan → Unlock untuk membuka proteksi.',
          'error',
        );
      } else {
        console.error('PDF load error:', error);
        showToast(
          'Gagal membaca file PDF. Pastikan file valid dan tidak rusak.',
          'error',
        );
      }
    } finally {
      setIsLoadingDoc(false);
    }
  }

  function handleTopUploadChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length > 0) void handleActiveUpload(files);
  }

  function commitMergedSources(
    loadedSources: PdfSource[],
    position: InsertPosition,
  ): boolean {
    const currentPages = pagesRef.current;
    let insertIndex = currentPages.length;

    if (position === 'start') {
      insertIndex = 0;
    } else if (position === 'after-selected') {
      const selectedIndex = currentPages.findIndex((page) => page.selected);
      if (selectedIndex < 0) {
        loadedSources.forEach((source) => {
          void source.pdfjsDoc.loadingTask.destroy().catch(() => undefined);
        });
        showToast(
          'Pilih 1 halaman dulu jika ingin menyisipkan setelah halaman terpilih',
          'error',
        );
        return false;
      }
      insertIndex = selectedIndex + 1;
    }

    const nextSources = new Map(sourcesRef.current);
    loadedSources.forEach((source) => nextSources.set(source.id, source));
    replaceSources(nextSources);
    const newPages = loadedSources.flatMap((source) =>
      createPagesForSource(source, getBaseName(source.name)),
    );
    const nextPages = [
      ...currentPages.slice(0, insertIndex),
      ...newPages,
      ...currentPages.slice(insertIndex),
    ];

    pagesRef.current = nextPages;
    setPages(nextPages);
    setFileBytes((previous) =>
      previous +
      loadedSources.reduce((total, source) => total + source.bytes.byteLength, 0),
    );
    setOverlay((previous) => ({ ...previous, pageNumTo: nextPages.length }));
    setMarkdownResult(null);
    showToast(
      `${newPages.length} halaman berhasil ditambahkan di posisi ${insertIndex + 1}`,
      'success',
    );
    return true;
  }

  async function handleMergeFiles(inputFiles: File[], position: InsertPosition) {
    if (isMerging) return;
    if (isProtected) {
      showToast('PDF terkunci password. Unlock dulu sebelum menyisipkan file.', 'error');
      return;
    }
    let files = inputFiles.filter((file) => file && isPdfFile(file));
    if (files.length === 0) {
      showToast('Pilih file PDF (.pdf) yang valid.', 'error');
      return;
    }

    setIsMerging(true);
    try {
      if (!pagesRef.current.length) {
        const first = files[0];
        await handleActiveUpload([first]);
        files = files.slice(1);
        if (files.length === 0) return;
      }
      if (
        position === 'after-selected' &&
        !pagesRef.current.some((page) => page.selected)
      ) {
        showToast(
          'Pilih 1 halaman dulu jika ingin menyisipkan setelah halaman terpilih',
          'error',
        );
        return;
      }

      const loaded: PdfSource[] = [];
      let skipped = 0;

      for (const file of files) {
        if (file.size > MAX_FILE_BYTES) {
          skipped += 1;
          continue;
        }
        try {
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          const source = await loadPdfSource(bytes, nextSourceId(), file.name);
          loaded.push(source);
        } catch (error) {
          if (!(error instanceof PdfPasswordError)) {
            console.error('Insert file load error:', error);
          }
          skipped += 1;
        }
      }

      if (loaded.length === 0) {
        if (skipped > 0) {
          showToast('Tidak ada file PDF valid yang bisa disisipkan.', 'error');
        }
        return;
      }

      commitMergedSources(loaded, position);
      if (skipped > 0) {
        showToast(`${skipped} file dilewati karena terkunci atau tidak valid.`, 'error');
      }
    } finally {
      setIsMerging(false);
    }
  }

  function handleInsertInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length > 0) void handleMergeFiles(files, insertPosition);
  }

  function handleToggleSelect(id: string) {
    setPages((previous) =>
      previous.map((page) =>
        page.id === id ? { ...page, selected: !page.selected } : page,
      ),
    );
  }

  function handleSelectAll() {
    setPages((previous) =>
      previous.map((page) => ({ ...page, selected: !allSelected })),
    );
  }

  function handleRotateSelected() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    const hasSelection = pages.some((page) => page.selected);
    setPages((previous) =>
      previous.map((page) =>
        hasSelection && !page.selected
          ? page
          : { ...page, rotation: (page.rotation + 90) % 360 },
      ),
    );
  }

  function handleToggleLandscape() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (selectedCount === 0) {
      showToast(
        'Pilih 1 atau lebih halaman untuk diubah ke kertas Landscape',
        'info',
      );
      return;
    }
    setPages((previous) =>
      previous.map((page) =>
        page.selected ? { ...page, landscape: !page.landscape } : page,
      ),
    );
  }

  function handleDeleteClick() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (selectedCount === 0) {
      showToast('Pilih halaman yang ingin dihapus terlebih dahulu', 'error');
      return;
    }
    setDeleteModalOpen(true);
  }

  function executeDeleteSelected() {
    const nextPages = pages.filter((page) => !page.selected);
    if (nextPages.length === 0) {
      destroyAllSources();
      activeFileBytesRef.current = null;
      pagesRef.current = [];
      setPages([]);
      setActiveFileName('');
      setFileBytes(0);
      setIsProtected(false);
      setExportName('');
      setOverlay(createInitialOverlay());
      setInsertPosition('end');
      setSplitRange('');
      setSplitError('');
      setSplitStatus('');
      setSplitDownloadList([]);
      setMarkdownResult(null);
      setAiResult(null);
      setAiError('');
      setOptimizeResult(null);
      setOptimizeQueueNote(null);
      setDeleteModalOpen(false);
      showToast('Semua halaman dihapus. Silakan pilih file PDF baru.', 'info');
      return;
    }
    pagesRef.current = nextPages;
    setPages(nextPages);
    setOverlay((previous) => ({
      ...previous,
      pageNumFrom: Math.max(1, Math.min(previous.pageNumFrom, nextPages.length)),
      pageNumTo: Math.min(previous.pageNumTo, nextPages.length),
    }));
    setMarkdownResult(null);
    setAiResult(null);
    setDeleteModalOpen(false);
  }

  function handleMovePage(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= pages.length) return;
    const nextPages = [...pages];
    const [moved] = nextPages.splice(index, 1);
    nextPages.splice(targetIndex, 0, moved);
    pagesRef.current = nextPages;
    setPages(nextPages);
    setMarkdownResult(null);
  }

  function handleDragStart(event: DragEvent<HTMLDivElement>, index: number) {
    setDraggedIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    try {
      event.dataTransfer.setData('text/plain', String(index));
    } catch {
      // Some browsers block dataTransfer access during synthetic drag events.
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>, index: number) {
    event.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    setDragOverIndex(index);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setDragOverIndex(null);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, targetIndex: number) {
    event.preventDefault();
    setDragOverIndex(null);

    let fromIndex = draggedIndex;
    if (fromIndex === null) {
      const parsed = Number.parseInt(event.dataTransfer.getData('text/plain'), 10);
      if (Number.isFinite(parsed)) fromIndex = parsed;
    }
    setDraggedIndex(null);

    if (fromIndex === null || fromIndex === targetIndex) return;
    const current = pagesRef.current;
    if (fromIndex < 0 || fromIndex >= current.length) return;
    const nextPages = [...current];
    const [moved] = nextPages.splice(fromIndex, 1);
    nextPages.splice(targetIndex, 0, moved);
    pagesRef.current = nextPages;
    setPages(nextPages);
    setMarkdownResult(null);
  }

  function handleDragEnd() {
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  function handleSplitInputChange(value: string) {
    setSplitRange(value);
    setSplitStatus('');
    if (!value.trim()) {
      setSplitError('');
      return;
    }
    if (pages.length === 0) {
      setSplitError('');
      return;
    }
    const parsed = parseSplitGroups(value, pages.length);
    setSplitError(parsed.error ?? '');
  }

  async function extractTextFromLoadedPages(targetPages: PageItem[]): Promise<string> {
    const blocks: string[] = [];
    for (let index = 0; index < targetPages.length; index += 1) {
      const page = targetPages[index];
      const source = sourcesRef.current.get(page.sourceId);
      if (!source) continue;
      try {
        const pdfPage = await source.pdfjsDoc.getPage(page.sourceIndex + 1);
        const content = await pdfPage.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        blocks.push(`[Halaman ${index + 1}]\n${text}`);
      } catch (error) {
        console.error('Text extraction error on page:', error);
      }
    }
    return blocks.join('\n\n').slice(0, 18000);
  }

  async function runAi(action: 'summary' | 'translate') {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (aiAction) return;
    setAiAction(action);
    setAiError('');
    setAiResult(null);
    try {
      const text = await extractTextFromLoadedPages(pages);
      if (!text.trim()) {
        setAiError(
          'Teks PDF tidak bisa dibaca (mungkin hasil scan). Coba OCR dulu di tab Optimasi & Keamanan.',
        );
        return;
      }
      if (action === 'summary') {
        const response = await summarizePdfText({ text });
        setAiResult({
          kind: 'summary',
          content: response.result,
          filename: `${baseName}_ringkasan.md`,
          label: 'AI Summarizer',
        });
      } else {
        const response = await translatePdfText({
          text,
          targetLang: aiTranslateLang,
        });
        setAiResult({
          kind: 'translate',
          content: response.result,
          filename: `${baseName}_${aiTranslateLang.toLowerCase().replace(/\s+/g, '_')}.md`,
          label: `Translate PDF (${aiTranslateLang})`,
        });
      }
    } catch (error) {
      console.error('PDF AI error:', error);
      const message =
        error instanceof Error && 'status' in error
          ? describeApiError(error)
          : error instanceof Error
            ? error.message
            : 'Fitur AI gagal diproses. Coba lagi.';
      setAiError(message);
    } finally {
      setAiAction(null);
    }
  }

  function handleDownloadAiResult() {
    if (!aiResult) return;
    downloadBlob(
      new Blob([aiResult.content], { type: 'text/markdown;charset=utf-8' }),
      aiResult.filename,
    );
  }

  function updateOverlay(patch: Partial<OverlaySettings>) {
    setOverlay((previous) => ({ ...previous, ...patch }));
  }

  function parsePositiveNumber(raw: string, fallback: number, max?: number): number {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return fallback;
    const value = Math.max(1, parsed);
    return max ? Math.min(max, value) : value;
  }

  function handleApplyCrop(crop: CropArea | null, scope: 'selected' | 'all') {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    const applyAll = scope === 'all' || selectedCount === 0;
    setPages((previous) =>
      previous.map((page) =>
        applyAll || page.selected ? { ...page, crop } : page,
      ),
    );
    setCropModalOpen(false);
  }

  function handleResetCropAll() {
    setPages((previous) =>
      previous.map((page) => ({ ...page, crop: null })),
    );
  }

  function handleApplySignature(
    signature: SignaturePlacement,
    scope: SignatureScope,
  ) {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }

    const targetIndices = new Set<number>();
    if (scope === 'all') {
      pages.forEach((_, index) => targetIndices.add(index));
    } else if (scope === 'last') {
      targetIndices.add(pages.length - 1);
    } else {
      pages.forEach((page, index) => {
        if (page.selected) targetIndices.add(index);
      });
      if (targetIndices.size === 0) targetIndices.add(pages.length - 1);
    }

    setPages((previous) =>
      previous.map((page, index) =>
        targetIndices.has(index) ? { ...page, signature } : page,
      ),
    );
    setSignModalOpen(false);
  }

  function handleRemoveSignatures() {
    setPages((previous) =>
      previous.map((page) => ({ ...page, signature: null })),
    );
    setSignModalOpen(false);
  }

  async function handleMarkdown() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (isMarkdownBusy) return;
    setIsMarkdownBusy(true);
    try {
      const content = await extractMarkdown({
        pages,
        sources: sourcesRef.current,
        documentName: activeFileName || 'Dokumen.pdf',
      });
      setMarkdownResult({
        content,
        filename: `${baseName}.md`,
      });
    } catch (error) {
      console.error('Markdown extraction error:', error);
      showToast('Gagal mengekstrak teks PDF ke Markdown.', 'error');
    } finally {
      setIsMarkdownBusy(false);
    }
  }

  function handleDownloadMarkdown() {
    if (!markdownResult) return;
    downloadText(markdownResult.content, markdownResult.filename);
  }

  async function handleExport() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (isExporting) return;
    const finalName = sanitizeOutputName(exportName);
    const trimmed = splitRange.trim();
    let groups: number[][] | null = null;
    if (trimmed) {
      const parsed = parseSplitGroups(trimmed, pages.length);
      if (parsed.error || parsed.groups.length === 0) {
        const message =
          parsed.error ?? `Rentang split tidak valid (maksimal halaman ${pages.length})`;
        setSplitError(message);
        showToast(message, 'error');
        return;
      }
      groups = parsed.groups;
    }

    setExportName(finalName);
    setIsExporting(true);
    setSplitError('');
    try {
      if (groups) {
        const items: Array<{ filename: string; bytes: Uint8Array; label: string }> = [];
        for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
          const subset = groups[groupIndex].map((pageIndex) => pages[pageIndex]);
          const bytes = await buildEditedPdf({
            pages: subset,
            sources: sourcesRef.current,
            overlay,
          });
          const filename =
            groups.length === 1
              ? `${finalName}_split.pdf`
              : `${finalName}_split_${groupIndex + 1}.pdf`;
          items.push({
            filename,
            bytes,
            label: `File ${groupIndex + 1} — ${subset.length} halaman`,
          });
        }
        setSplitDownloadList(items);
        const selectedIndices = new Set(groups.flat());
        setPages((previous) =>
          previous.map((page, index) => ({
            ...page,
            selected: selectedIndices.has(index),
          })),
        );
        setSplitStatus(
          groups.length === 1
            ? `${items[0].label} berhasil dipisah dan diunduh.`
            : `${groups.length} file PDF split siap diunduh.`,
        );
        for (let index = 0; index < items.length; index += 1) {
          if (index > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, 450));
          }
          downloadBytes(items[index].bytes, items[index].filename);
        }
        showToast(
          groups.length === 1
            ? `File split ${items[0].filename} berhasil diunduh.`
            : `${groups.length} file split berhasil diunduh.`,
          'success',
        );
      } else {
        const bytes = await buildEditedPdf({
          pages,
          sources: sourcesRef.current,
          overlay,
        });
        downloadBytes(bytes, `${finalName}.pdf`);
        setSplitDownloadList([]);
        setSplitStatus('');
        showToast(`PDF ${finalName}.pdf berhasil diunduh!`, 'success');
      }
    } catch (error) {
      console.error('PDF export error:', error);
      showToast('Gagal memproses PDF. Coba lagi.', 'error');
    } finally {
      setIsExporting(false);
    }
  }

  function openCropModal() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    setCropModalOpen(true);
  }

  function openSignModal() {
    if (!hasPages) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    setSignModalOpen(true);
  }

  /**
   * Build the PDF bytes to send to the backend. When the document has been
   * edited in the workspace (rotation, crop, watermark, page order) we rebuild
   * it in the browser first so the backend receives the current state.
   * A locked file (no pages loaded) is sent as-is so Unlock can run.
   */
  async function getActivePdfBytes(): Promise<Uint8Array> {
    if (hasPages && !isProtected) {
      const edited = await buildEditedPdf({
        pages,
        sources: sourcesRef.current,
        overlay,
      });
      return edited;
    }
    if (activeFileBytesRef.current) return activeFileBytesRef.current;
    throw new Error('No active PDF');
  }

  async function runOptimizeOperation(operation: PdfToolOperation) {
    if (!hasActiveFile) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (optimizeBusy) return;

    if (operation === 'protect') {
      if (!pdfPassword.trim()) {
        showToast('Masukkan password untuk mengunci PDF.', 'error');
        return;
      }
      if (isProtected) {
        showToast('PDF ini sudah terkunci password.', 'error');
        return;
      }
    }
    if (operation === 'unlock') {
      if (!isProtected && !pdfPassword.trim()) {
        showToast('Masukkan password yang akan dihapus dari PDF.', 'error');
        return;
      }
    }

    setOptimizeBusy(operation);
    setOptimizeProgress('Menyiapkan file PDF...');
    setOptimizeQueueNote(null);
    setOptimizeResult(null);

    const controller = new AbortController();
    optimizeAbortRef.current = controller;

    try {
      const bytes = await getActivePdfBytes();
      const uploadName = activeFileName || 'dokumen.pdf';
      const uploadFile = new File([new Uint8Array(bytes)], uploadName, {
        type: 'application/pdf',
      });

      setOptimizeProgress('Mengunggah ke VPS API...');
      const accepted = await runPdfTool({
        file: uploadFile,
        operation,
        password: operation === 'protect' || operation === 'unlock' ? pdfPassword : undefined,
        language: operation === 'ocr' ? 'ind+eng' : undefined,
        signal: controller.signal,
      });

      if (accepted.queue.waiting > 0 || accepted.queue.active_jobs >= accepted.queue.max_jobs) {
        setOptimizeQueueNote(
          `Server sedang sibuk — antrean: ${accepted.queue.waiting} menunggu, ${accepted.queue.active_jobs}/${accepted.queue.max_jobs} diproses.`,
        );
      }
      setOptimizeProgress('Memproses di VPS API...');

      const finalStatus: JobStatusResponse = await waitForJob(accepted.jobId, {
        intervalMs: 1000,
        timeoutMs: 6 * 60 * 1000,
        signal: controller.signal,
        onUpdate: (status) => {
          if (status.status === 'queued') setOptimizeProgress('Menunggu antrean di VPS API...');
          else if (status.status === 'processing') {
            setOptimizeProgress('Memproses di VPS API...');
            setOptimizeQueueNote(null);
          }
        },
      });

      if (finalStatus.status === 'failed') {
        throw new Error(finalStatus.error || 'Operasi gagal diproses di server.');
      }

      setOptimizeProgress('Mengunduh hasil...');
      const blob = await downloadJobFile(accepted.jobId, controller.signal);
      const outputName = finalStatus.output_name || `${baseName}_${operation}.pdf`;
      downloadBlob(blob, outputName);

      setOptimizeResult({
        operation,
        filename: outputName,
        size: blob.size,
      });
      showToast(`${operationLabel(operation)} selesai — ${outputName} diunduh.`, 'success');
      if (operation === 'unlock') {
        // After unlocking the PDF is no longer protected in this session.
        setIsProtected(false);
      }
      if (operation === 'protect') {
        setPdfPassword('');
      }
    } catch (error) {
      console.error('Optimize operation error:', error);
      if (error instanceof ApiTimeoutError) {
        showToast(error.message, 'info');
      } else if (error instanceof Error && !('status' in error)) {
        showToast(error.message, 'error');
      } else {
        showToast(describeApiError(error), 'error');
      }
    } finally {
      setOptimizeBusy(null);
      setOptimizeProgress('');
      optimizeAbortRef.current = null;
    }
  }

  function operationLabel(operation: PdfToolOperation): string {
    switch (operation) {
      case 'protect':
        return 'Proteksi password';
      case 'unlock':
        return 'Unlock PDF';
      case 'ocr':
        return 'OCR PDF';
      case 'repair':
        return 'Repair PDF';
      default:
        return 'Operasi';
    }
  }

  /** Compress via the backend (Ghostscript) and download the result. */
  async function handleCompressPdf() {
    if (!hasActiveFile) {
      showToast('Unggah PDF terlebih dahulu.', 'error');
      return;
    }
    if (optimizeBusy) return;
    setOptimizeBusy('compress');
    setOptimizeProgress('Menyiapkan file PDF...');
    setOptimizeQueueNote(null);
    setOptimizeResult(null);

    const controller = new AbortController();
    optimizeAbortRef.current = controller;

    try {
      const bytes = await getActivePdfBytes();
      const uploadFile = new File([new Uint8Array(bytes)], activeFileName || 'dokumen.pdf', {
        type: 'application/pdf',
      });
      const apiLevel =
        compressLevel === 'low' ? 'light' : compressLevel === 'high' ? 'maximum' : 'medium';

      setOptimizeProgress('Mengunggah ke VPS API...');
      const accepted = await compressFile({
        file: uploadFile,
        level: apiLevel,
        signal: controller.signal,
      });
      if (accepted.queue.waiting > 0 || accepted.queue.active_jobs >= accepted.queue.max_jobs) {
        setOptimizeQueueNote(
          `Server sedang sibuk — antrean: ${accepted.queue.waiting} menunggu, ${accepted.queue.active_jobs}/${accepted.queue.max_jobs} diproses.`,
        );
      }
      setOptimizeProgress('Mengompres di VPS API...');

      const finalStatus = await waitForJob(accepted.jobId, {
        intervalMs: 1000,
        timeoutMs: 6 * 60 * 1000,
        signal: controller.signal,
        onUpdate: (status) => {
          if (status.status === 'queued') setOptimizeProgress('Menunggu antrean di VPS API...');
          else if (status.status === 'processing') {
            setOptimizeProgress('Mengompres di VPS API...');
            setOptimizeQueueNote(null);
          }
        },
      });
      if (finalStatus.status === 'failed') {
        throw new Error(finalStatus.error || 'Kompresi gagal diproses di server.');
      }

      const blob = await downloadJobFile(accepted.jobId, controller.signal);
      const outputName = finalStatus.output_name || `${baseName}_compressed.pdf`;
      downloadBlob(blob, outputName);
      setOptimizeResult({ operation: 'compress', filename: outputName, size: blob.size });
      showToast(`Kompresi selesai — ${outputName} (${formatFileSize(blob.size)}) diunduh.`, 'success');
    } catch (error) {
      console.error('Compress PDF error:', error);
      if (error instanceof ApiTimeoutError) {
        showToast(error.message, 'info');
      } else if (error instanceof Error && !('status' in error)) {
        showToast(error.message, 'error');
      } else {
        showToast(describeApiError(error), 'error');
      }
    } finally {
      setOptimizeBusy(null);
      setOptimizeProgress('');
      optimizeAbortRef.current = null;
    }
  }

  const fileMeta = hasPages
    ? `${pages.length} halaman • ${formatFileSize(fileBytes)}`
    : showLockedState
      ? `Terkunci password • ${formatFileSize(fileBytes)}`
      : 'Belum ada PDF aktif';

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-12">
      <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2.5">
          PDF{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Studio
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Gabung, pisah, atur halaman, beri watermark, kompres, hingga amankan
          PDF — semua dalam satu halaman.
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <input
          ref={fileInputRef}
          id="pdf-upload-input"
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={handleTopUploadChange}
        />
        <input
          ref={insertInputRef}
          id="pdf-insert-input"
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={handleInsertInputChange}
        />

        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 font-bold text-[11px] flex items-center justify-center shrink-0">
              PDF
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p
                  id="active-file-name"
                  title={activeFileName || undefined}
                  className="text-sm font-bold text-slate-900 dark:text-white truncate"
                >
                  {activeFileName || 'Belum ada file PDF'}
                </p>
                {isProtected ? (
                  <span id="doc-lock-badge" className="shrink-0 inline-flex">
                    <Badge variant="amber" size="sm">
                      <LockKeyhole className="w-2.5 h-2.5" aria-hidden="true" />
                      Terkunci
                    </Badge>
                  </span>
                ) : null}
              </div>
              <p
                id="active-file-meta"
                className="text-[11px] text-slate-500 dark:text-slate-400"
              >
                {fileMeta}
              </p>
            </div>
          </div>

        </div>

        <div className="px-3 sm:px-6 pt-1.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain no-scrollbar">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-tab={tab.id}
                id={`tab-${tab.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'shrink-0 whitespace-nowrap min-h-[44px] px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40 rounded-t-lg',
                  active
                    ? 'border-mirai-500 text-mirai-600 dark:text-mirai-200'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
                )}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80">
          <div className="lg:col-span-8 p-4 sm:p-6 bg-slate-50/50 dark:bg-canvas-dark/30 min-h-[360px] sm:min-h-[440px]">
            {isLoadingDoc ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center text-center">
                <LoaderCircle
                  className="w-7 h-7 animate-spin text-mirai-500 mb-3"
                  aria-hidden="true"
                />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Membaca file PDF...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Menyiapkan halaman dan pratinjau di browser.
                </p>
              </div>
            ) : showLockedState ? (
              <div
                id="locked-state"
                className="flex min-h-[320px] flex-col items-center justify-center text-center px-5"
              >
                <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center mb-3.5">
                  <LockKeyhole className="w-7 h-7" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  PDF Terkunci Password
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed mb-4">
                  File <span className="font-semibold">{activeFileName}</span>{' '}
                  memerlukan password untuk dibuka. Fitur Unlock akan tersambung
                  ke backend pada Fase 5; sementara ini unggah PDF lain untuk
                  melanjutkan.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Pilih PDF Lain
                </Button>
              </div>
            ) : pages.length === 0 ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 w-full">
                <Dropzone
                  inputId="pdf-studio-dropzone-input"
                  accept=".pdf,application/pdf"
                  onFiles={(files) => {
                    void handleActiveUpload(files);
                  }}
                  icon={<FileUp className="w-6 h-6" aria-hidden="true" />}
                  title="Pilih File PDF"
                  description="Klik atau seret file PDF ke sini (maks. 50 MB)"
                  className="w-full py-9"
                />
                <Link
                  href="/scan-dokumen"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-mirai-600 dark:text-mirai-200 hover:bg-mirai-50 dark:hover:bg-mirai-500/15 transition-colors"
                >
                  <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
                  Scan Dokumen
                </Link>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Pratinjau Halaman
                    </span>
                    <span className="hidden md:inline text-[11px] text-slate-400 dark:text-slate-500">
                      • Seret atau klik panah untuk urutkan
                    </span>
                    <span
                      id="selected-count-badge"
                      className={selectedCount === 0 ? 'hidden' : 'inline-flex'}
                    >
                      <Badge variant="indigo" size="sm">
                        {selectedCount} dipilih
                      </Badge>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
                    <button
                      type="button"
                      id="btn-select-all"
                      onClick={handleSelectAll}
                      className="shrink-0 h-9 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark hover:border-mirai-300 text-[11px] font-semibold text-mirai-600 dark:text-mirai-200 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        {allSelected ? 'Batal pilih' : 'Pilih semua'}
                      </span>
                    </button>
                    <button
                      type="button"
                      id="btn-rotate"
                      onClick={handleRotateSelected}
                      className="shrink-0 h-9 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1">
                        <RotateCw className="w-3 h-3" aria-hidden="true" />
                        Putar 90°
                      </span>
                    </button>
                    <button
                      type="button"
                      id="btn-landscape"
                      onClick={handleToggleLandscape}
                      className="shrink-0 h-9 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1">
                        <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                        Landscape
                      </span>
                    </button>
                    <button
                      type="button"
                      id="btn-delete"
                      onClick={handleDeleteClick}
                      className="shrink-0 h-9 min-h-[36px] px-2.5 rounded-lg border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-500/10 hover:bg-rose-100/70 text-[11px] font-semibold text-rose-600 dark:text-rose-400 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        Hapus
                      </span>
                    </button>
                  </div>
                </div>

                <div
                  id="pages-grid"
                  className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4"
                >
                  {pages.map((page, index) => (
                    <PageThumbnail
                      key={page.id}
                      page={page}
                      index={index}
                      total={pages.length}
                      source={sourcesMap.get(page.sourceId)}
                      overlay={overlay}
                      isDragging={draggedIndex === index}
                      isDragOver={dragOverIndex === index}
                      onToggleSelect={handleToggleSelect}
                      onMove={handleMovePage}
                      onDragStart={handleDragStart}
                      onDragOver={handleDragOver}
                      onDragEnter={handleDragEnter}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onDragEnd={handleDragEnd}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="lg:col-span-4 p-4 sm:p-6 flex flex-col justify-between gap-6">
            <div className="flex-1">
              {activeTab === 'organize' ? (
                <div id="panel-organize" className="space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                      Struktur &amp; Pisah Dokumen
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Gunakan tombol di atas pratinjau untuk putar, landscape,
                      atau hapus halaman.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-canvas-dark space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="insert-position-select"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Gabung / Sisipkan PDF
                      </label>
                      <Badge variant="indigo" size="sm">
                        Merge
                      </Badge>
                    </div>
                    {hasPages ? (
                      <Select
                        id="insert-position-select"
                        value={insertPosition}
                        onChange={(event) =>
                          setInsertPosition(event.target.value as InsertPosition)
                        }
                        className="h-10 sm:h-9 text-xs"
                      >
                        <option value="end">Di akhir dokumen</option>
                        <option value="start">Di awal dokumen</option>
                        <option value="after-selected" disabled={selectedCount === 0}>
                          {selectedCount === 0
                            ? 'Setelah halaman yang dipilih (pilih halaman dulu)'
                            : 'Setelah halaman yang dipilih'}
                        </option>
                      </Select>
                    ) : null}
                    <Button
                      type="button"
                      id="btn-open-merge"
                      variant="subtle"
                      size="md"
                      className="w-full"
                      disabled={isMerging}
                      onClick={() => insertInputRef.current?.click()}
                    >
                      {isMerging ? (
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {hasPages
                        ? '+ Tambah / Sisipkan File PDF'
                        : '+ Upload File PDF'}
                    </Button>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-canvas-dark space-y-2">
                    <label
                      htmlFor="split-range-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Split PDF berdasarkan rentang
                    </label>
                    <Input
                      id="split-range-input"
                      type="text"
                      placeholder="Contoh: 1-3, 5"
                      value={splitRange}
                      disabled={!hasPages}
                      onChange={(event) => handleSplitInputChange(event.target.value)}
                      className="h-10 sm:h-9 text-xs"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Pisahkan beberapa rentang dengan koma, misal 1-3, 5. Hasil
                      diunduh lewat tombol di kanan bawah.
                    </p>
                    {splitError ? (
                      <p
                        id="split-error-text"
                        role="alert"
                        className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                      >
                        {splitError}
                      </p>
                    ) : null}
                    {splitStatus ? (
                      <p
                        id="split-status-text"
                        role="status"
                        className="text-[11px] font-medium text-mirai-600 dark:text-mirai-200"
                      >
                        {splitStatus}
                      </p>
                    ) : null}
                    {splitDownloadList.length > 0 ? (
                      <div id="split-download-list" className="space-y-1.5">
                        {splitDownloadList.map((item) => (
                          <button
                            key={item.filename}
                            type="button"
                            onClick={() => downloadBytes(item.bytes, item.filename)}
                            className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark px-2.5 py-2 text-left hover:border-mirai-300 transition-colors"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                {item.filename}
                              </span>
                              <span className="block text-[10px] text-slate-400">
                                {item.label}
                              </span>
                            </span>
                            <Download className="w-3.5 h-3.5 text-mirai-500 shrink-0" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {activeTab === 'edit' ? (
                <div id="panel-edit" className="space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                      Edit, Watermark &amp; Nomor
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Perubahan langsung tampil pada pratinjau halaman.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-canvas-dark space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="toggle-watermark"
                        className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        Tambah Watermark
                      </label>
                      <Toggle
                        id="toggle-watermark"
                        checked={overlay.watermarkOn}
                        onCheckedChange={(checked) =>
                          updateOverlay({ watermarkOn: checked })
                        }
                        aria-label="Aktifkan watermark"
                      />
                    </div>
                    <Input
                      id="watermark-text"
                      type="text"
                      value={overlay.watermarkText}
                      onChange={(event) =>
                        updateOverlay({ watermarkText: event.target.value })
                      }
                      placeholder="Teks watermark..."
                      className="h-10 sm:h-9 text-xs"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-canvas-dark space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="toggle-page-numbers"
                        className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        Nomor Halaman
                      </label>
                      <Toggle
                        id="toggle-page-numbers"
                        checked={overlay.pageNumOn}
                        onCheckedChange={(checked) =>
                          updateOverlay({
                            pageNumOn: checked,
                            pageNumTo: hasPages
                              ? Math.min(
                                  Math.max(1, overlay.pageNumTo),
                                  pages.length,
                                )
                              : overlay.pageNumTo,
                          })
                        }
                        aria-label="Aktifkan nomor halaman"
                      />
                    </div>

                    {overlay.pageNumOn ? (
                      <div
                        id="page-number-config"
                        className="space-y-3 pt-3 border-t border-slate-200/70 dark:border-slate-800"
                      >
                        <div className="flex items-start gap-3">
                          <div>
                            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                              Posisi
                            </span>
                            <div className="grid grid-cols-3 gap-1 w-[136px] p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark">
                              {PAGE_NUMBER_POSITION_ORDER.map((position, index) => {
                                if (position === 'blank') {
                                  return (
                                    <div
                                      key={`blank-${index}`}
                                      className="h-10 rounded bg-slate-50/70 dark:bg-canvas-dark/60"
                                      aria-hidden="true"
                                    />
                                  );
                                }
                                const active = overlay.pageNumPos === position;
                                return (
                                  <button
                                    key={position}
                                    type="button"
                                    data-pos={position}
                                    title={position}
                                    aria-label={`Posisi nomor ${position}`}
                                    aria-pressed={active}
                                    onClick={() =>
                                      updateOverlay({ pageNumPos: position })
                                    }
                                    className={cn(
                                      'pos-cell h-10 rounded flex items-center justify-center border border-dashed transition-colors',
                                      active
                                        ? 'border-mirai-500 bg-mirai-50 dark:bg-mirai-500/20'
                                        : 'border-slate-200 dark:border-slate-700 hover:bg-mirai-50 dark:hover:bg-mirai-500/10',
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        'w-2 h-2 rounded-full',
                                        active
                                          ? 'bg-mirai-500'
                                          : 'bg-slate-300 dark:bg-slate-600',
                                      )}
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex-1 min-w-0 space-y-2">
                            <div>
                              <label
                                htmlFor="page-num-margin"
                                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                              >
                                Margin
                              </label>
                              <Select
                                id="page-num-margin"
                                value={overlay.pageNumMargin}
                                onChange={(event) =>
                                  updateOverlay({
                                    pageNumMargin: event.target.value as PageNumberMargin,
                                  })
                                }
                                className="h-9 px-2.5 text-xs"
                              >
                                <option value="small">Kecil</option>
                                <option value="recommended">Disarankan</option>
                                <option value="large">Besar</option>
                              </Select>
                            </div>
                            <div>
                              <label
                                htmlFor="page-num-first"
                                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                              >
                                Angka awal
                              </label>
                              <Input
                                id="page-num-first"
                                type="number"
                                min={1}
                                value={overlay.pageNumFirst}
                                onChange={(event) =>
                                  updateOverlay({
                                    pageNumFirst: parsePositiveNumber(
                                      event.target.value,
                                      1,
                                    ),
                                  })
                                }
                                className="h-9 px-2.5 text-xs"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="page-num-from"
                              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                            >
                              Dari hal
                            </label>
                            <Input
                              id="page-num-from"
                              type="number"
                              min={1}
                              max={Math.max(1, pages.length)}
                              value={overlay.pageNumFrom}
                              onChange={(event) =>
                                updateOverlay({
                                  pageNumFrom: parsePositiveNumber(
                                    event.target.value,
                                    1,
                                    Math.max(1, pages.length),
                                  ),
                                })
                              }
                              className="h-9 px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="page-num-to"
                              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                            >
                              Sampai hal
                            </label>
                            <Input
                              id="page-num-to"
                              type="number"
                              min={1}
                              max={Math.max(1, pages.length)}
                              value={overlay.pageNumTo}
                              onChange={(event) =>
                                updateOverlay({
                                  pageNumTo: parsePositiveNumber(
                                    event.target.value,
                                    Math.max(1, pages.length),
                                    Math.max(1, pages.length),
                                  ),
                                })
                              }
                              className="h-9 px-2.5 text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="page-num-format"
                            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                          >
                            Format teks
                          </label>
                          <Select
                            id="page-num-format"
                            value={overlay.pageNumFormat}
                            onChange={(event) =>
                              updateOverlay({
                                pageNumFormat: event.target.value as PageNumberFormat,
                              })
                            }
                            className="h-9 px-2.5 text-xs"
                          >
                            <option value="number">1, 2, 3 (Disarankan)</option>
                            <option value="page_of">1 dari N</option>
                            <option value="halaman">Halaman 1</option>
                            <option value="roman">i, ii, iii (Romawi)</option>
                          </Select>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      id="btn-open-crop"
                      variant="outline"
                      size="md"
                      className="w-full"
                      onClick={openCropModal}
                    >
                      <CropIcon className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                      Crop PDF
                    </Button>
                    <Button
                      type="button"
                      id="btn-open-sign"
                      variant="outline"
                      size="md"
                      className="w-full"
                      onClick={openSignModal}
                    >
                      <PenLine className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                      Sign PDF
                    </Button>
                  </div>
                </div>
              ) : null}

              {activeTab === 'optimize' ? (
                <div id="panel-optimize" className="space-y-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Optimasi &amp; Keamanan
                      </h2>
                      <Badge variant="indigo" size="sm">
                        VPS API
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Kompres ukuran, OCR, perbaiki file, atau beri password.
                    </p>
                  </div>

                  {isProtected ? (
                    <div
                      id="optimize-locked-note"
                      className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-2"
                    >
                      <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                      <p>
                        PDF ini terkunci password. Masukkan password yang benar lalu klik{' '}
                        <strong>Unlock</strong> untuk membuka proteksi dan memuat halaman.
                      </p>
                    </div>
                  ) : null}

                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-canvas-dark space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Kompres PDF
                      </span>
                      <span
                        id="compress-size-label"
                        className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                      >
                        {fileBytes > 0 ? `~${formatFileSize(compressEstimate)}` : '-'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['low', 'Ringan'],
                          ['medium', 'Sedang'],
                          ['high', 'Maksimal'],
                        ] as Array<[CompressLevel, string]>
                      ).map(([level, label]) => {
                        const active = compressLevel === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            data-clevel={level}
                            aria-pressed={active}
                            disabled={optimizeBusy !== null}
                            onClick={() => setCompressLevel(level)}
                            className={cn(
                              'py-2 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-60',
                              active
                                ? 'border-mirai-500 bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
                            )}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <Button
                      type="button"
                      id="btn-compress-pdf"
                      variant="primary"
                      size="md"
                      className="w-full"
                      disabled={!hasActiveFile || optimizeBusy !== null || isProtected}
                      onClick={() => {
                        void handleCompressPdf();
                      }}
                    >
                      {optimizeBusy === 'compress' ? (
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {optimizeBusy === 'compress' ? 'Mengompres...' : 'Kompres Sekarang'}
                    </Button>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-canvas-dark space-y-2">
                    <label
                      htmlFor="pdf-password-input"
                      className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      Password PDF (Protect / Unlock)
                    </label>
                    <Input
                      id="pdf-password-input"
                      type="password"
                      placeholder="Masukkan password untuk kunci..."
                      className="h-10 sm:h-9 text-xs"
                      value={pdfPassword}
                      onChange={(event) => setPdfPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      PDF dienkripsi dengan AES-256 (pikepdf). Password tidak disimpan di server.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        id="btn-protect"
                        disabled={!hasActiveFile || optimizeBusy !== null || isProtected}
                        onClick={() => {
                          void runOptimizeOperation('protect');
                        }}
                        className="h-10 sm:h-9 rounded-lg bg-mirai-50 dark:bg-mirai-500/15 hover:bg-mirai-100 dark:hover:bg-mirai-500/25 text-xs font-semibold text-mirai-600 dark:text-mirai-200 transition-colors disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                      >
                        {optimizeBusy === 'protect' ? (
                          <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        Protect
                      </button>
                      <button
                        type="button"
                        id="btn-unlock"
                        disabled={!hasActiveFile || optimizeBusy !== null}
                        onClick={() => {
                          void runOptimizeOperation('unlock');
                        }}
                        className="h-10 sm:h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                      >
                        {optimizeBusy === 'unlock' ? (
                          <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        Unlock
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      id="btn-ocr"
                      variant="outline"
                      size="md"
                      className="w-full"
                      disabled={!hasActiveFile || optimizeBusy !== null || isProtected}
                      onClick={() => {
                        void runOptimizeOperation('ocr');
                      }}
                    >
                      {optimizeBusy === 'ocr' ? (
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin text-mirai-500" aria-hidden="true" />
                      ) : (
                        <ScanText className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                      )}
                      {optimizeBusy === 'ocr' ? 'OCR...' : 'OCR PDF'}
                    </Button>
                    <Button
                      type="button"
                      id="btn-repair"
                      variant="outline"
                      size="md"
                      className="w-full"
                      disabled={!hasActiveFile || optimizeBusy !== null || isProtected}
                      onClick={() => {
                        void runOptimizeOperation('repair');
                      }}
                    >
                      {optimizeBusy === 'repair' ? (
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin text-mirai-500" aria-hidden="true" />
                      ) : (
                        <Wrench className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                      )}
                      {optimizeBusy === 'repair' ? 'Memperbaiki...' : 'Repair PDF'}
                    </Button>
                  </div>

                  {optimizeBusy ? (
                    <div
                      id="optimize-progress"
                      className="p-3 rounded-xl border border-mirai-200/70 dark:border-mirai-500/30 bg-mirai-50/60 dark:bg-mirai-500/10 space-y-1.5"
                    >
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-mirai-700 dark:text-mirai-200">
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        {optimizeProgress || 'Memproses di VPS API...'}
                      </div>
                      {optimizeQueueNote ? (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {optimizeQueueNote}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {optimizeResult ? (
                    <div
                      id="optimize-result"
                      className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                      <p className="break-words">
                        <strong>{optimizeResult.filename}</strong> (
                        {formatFileSize(optimizeResult.size)}) berhasil diunduh.
                      </p>
                    </div>
                  ) : null}

                  <div className="p-3 rounded-xl border border-mirai-200/70 dark:border-mirai-500/30 bg-mirai-50/60 dark:bg-mirai-500/10 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 text-mirai-500 mt-0.5 shrink-0" aria-hidden="true" />
                    <p>
                      Fitur di tab ini diproses di VPS API (Ghostscript, pikepdf, OCRmyPDF) karena
                      termasuk proses berat. File dikirim ke server dan hasilnya langsung diunduh.
                    </p>
                  </div>
                </div>
              ) : null}

              {activeTab === 'intelligence' ? (
                <div id="panel-intelligence" className="space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                      PDF Intelligence
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Fitur AI untuk memahami isi dokumen lebih cepat.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      id="btn-ai-summary"
                      onClick={() => {
                        void runAi('summary');
                      }}
                      disabled={!hasPages || aiAction !== null}
                      className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark hover:border-mirai-400 disabled:opacity-60 disabled:cursor-not-allowed text-left flex items-center justify-between gap-3 transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        {aiAction === 'summary' ? (
                          <LoaderCircle className="w-4 h-4 animate-spin text-mirai-500 shrink-0" aria-hidden="true" />
                        ) : (
                          <Sparkles className="w-4 h-4 text-mirai-500 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">
                            {aiAction === 'summary' ? 'Merangkum...' : 'AI Summarizer'}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Rangkum poin penting PDF
                          </span>
                        </span>
                      </span>
                      <Badge variant="emerald" size="sm" className="shrink-0">
                        Gemini
                      </Badge>
                    </button>

                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Translate PDF
                        </span>
                        <Badge variant="emerald" size="sm">
                          Gemini
                        </Badge>
                      </div>
                      <Select
                        id="ai-translate-lang"
                        value={aiTranslateLang}
                        onChange={(event) =>
                          setAiTranslateLang(event.target.value as AiTranslateLanguage)
                        }
                        disabled={aiAction !== null}
                        className="h-10 sm:h-9 text-xs"
                        aria-label="Bahasa target terjemahan"
                      >
                        <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                        <option value="English">English</option>
                        <option value="Japanese">Japanese</option>
                        <option value="Arabic">Arabic</option>
                      </Select>
                      <Button
                        type="button"
                        id="btn-ai-translate"
                        variant="outline"
                        size="md"
                        className="w-full"
                        disabled={!hasPages || aiAction !== null}
                        onClick={() => {
                          void runAi('translate');
                        }}
                      >
                        {aiAction === 'translate' ? (
                          <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                        )}
                        {aiAction === 'translate'
                          ? 'Menerjemahkan...'
                          : `Terjemahkan ke ${aiTranslateLang}`}
                      </Button>
                    </div>

                    <button
                      type="button"
                      id="btn-pdf-markdown"
                      onClick={() => {
                        void handleMarkdown();
                      }}
                      disabled={isMarkdownBusy || !hasPages}
                      className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark hover:border-mirai-400 disabled:opacity-60 disabled:cursor-not-allowed text-left flex items-center justify-between gap-3 transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        {isMarkdownBusy ? (
                          <LoaderCircle className="w-4 h-4 animate-spin text-mirai-500 shrink-0" aria-hidden="true" />
                        ) : (
                          <FileCode2 className="w-4 h-4 text-mirai-500 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">
                            {isMarkdownBusy ? 'Mengekstrak teks...' : 'PDF to Markdown'}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Ekstrak teks rapi format .md
                          </span>
                        </span>
                      </span>
                      <Badge variant="emerald" size="sm" className="shrink-0">
                        Client
                      </Badge>
                    </button>
                  </div>

                  {aiError ? (
                    <p
                      id="ai-error-text"
                      role="alert"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                    >
                      {aiError}
                    </p>
                  ) : null}

                  {aiResult ? (
                    <div
                      id="ai-result-box"
                      className="p-3.5 rounded-xl border border-mirai-200 dark:border-mirai-500/30 bg-mirai-50/60 dark:bg-mirai-500/10 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs text-slate-800 dark:text-slate-100">
                          {aiResult.label}
                        </strong>
                        <Badge variant="emerald" size="sm">
                          Siap
                        </Badge>
                      </div>
                      <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white/70 dark:bg-canvas-dark/70 border border-mirai-100 dark:border-mirai-500/20 p-2.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 font-sans">
                        {aiResult.content}
                      </pre>
                      <Button
                        type="button"
                        id="btn-download-ai"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={handleDownloadAiResult}
                      >
                        <Download className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                        Download {aiResult.filename}
                      </Button>
                    </div>
                  ) : null}

                  {markdownResult ? (
                    <div
                      id="markdown-result-box"
                      className="p-3.5 rounded-xl border border-mirai-200 dark:border-mirai-500/30 bg-mirai-50/60 dark:bg-mirai-500/10 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs text-slate-800 dark:text-slate-100">
                          PDF to Markdown
                        </strong>
                        <Badge variant="emerald" size="sm">
                          Siap
                        </Badge>
                      </div>
                      <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white/70 dark:bg-canvas-dark/70 border border-mirai-100 dark:border-mirai-500/20 p-2.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 font-sans">
                        {markdownResult.content}
                      </pre>
                      <Button
                        type="button"
                        id="btn-download-markdown"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={handleDownloadMarkdown}
                      >
                        <Download className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                        Download {markdownResult.filename}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <label
                  htmlFor="export-filename"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Nama file hasil
                </label>
                <FilenameInput
                  id="export-filename"
                  value={exportName}
                  onValueChange={setExportName}
                  extension=".pdf"
                  placeholder="nama_file_hasil"
                  disabled={!hasPages}
                />
              </div>

              <Button
                type="button"
                id="btn-export-pdf"
                size="lg"
                className="w-full h-11"
                disabled={!hasPages || isProtected || isExporting}
                onClick={() => {
                  void handleExport();
                }}
              >
                {isExporting ? (
                  <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {isExporting
                    ? 'Memproses PDF...'
                    : isSplitMode
                      ? splitFileCount > 1
                        ? `Proses & Unduh Split (${splitFileCount} File PDF)`
                        : 'Proses & Unduh Split (1 PDF)'
                      : 'Proses & Unduh PDF'}
                </span>
              </Button>
              {!hasPages ? (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center">
                  Unggah PDF untuk mengaktifkan ekspor.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <Modal
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        size="sm"
        title={
          selectedCount >= pages.length && pages.length > 0
            ? 'Hapus Semua Halaman?'
            : 'Hapus Halaman Terpilih?'
        }
        description={
          selectedCount >= pages.length && pages.length > 0
            ? `Anda akan menghapus seluruh ${selectedCount} halaman. Dokumen akan direset ke kondisi kosong.`
            : `Anda akan menghapus ${selectedCount} halaman terpilih dari dokumen ini. Pastikan pilihan Anda sudah benar.`
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
              {selectedCount >= pages.length && pages.length > 0
                ? 'Semua halaman akan dihapus dan Anda perlu mengunggah file PDF baru untuk mulai lagi.'
                : 'Halaman yang dihapus tidak dapat dikembalikan setelah PDF diproses.'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setDeleteModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="md"
              onClick={executeDeleteSelected}
            >
              {selectedCount >= pages.length && pages.length > 0
                ? 'Ya, Hapus Semua'
                : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>

      {cropModalOpen ? (
        <CropModal
          open
          onClose={() => setCropModalOpen(false)}
          onApply={handleApplyCrop}
          onResetAll={handleResetCropAll}
        />
      ) : null}

      {signModalOpen ? (
        <SignModal
          open
          pageTitle={signPreviewTitle}
          page={signPreviewPage}
          source={
            signPreviewPage
              ? sourcesMap.get(signPreviewPage.sourceId)
              : undefined
          }
          onClose={() => setSignModalOpen(false)}
          onApply={handleApplySignature}
          onRemove={handleRemoveSignatures}
        />
      ) : null}
    </main>
  );
}
