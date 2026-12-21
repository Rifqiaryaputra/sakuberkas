import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface CropArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export type SignatureKind = 'draw' | 'type';

export type SignatureScope = 'selected' | 'last' | 'all';

export interface SignaturePlacement {
  kind: SignatureKind;
  data: string;
  x: number;
  y: number;
  w: number;
}

export type PageNumberPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type PageNumberMargin = 'small' | 'recommended' | 'large';

export type PageNumberFormat = 'number' | 'page_of' | 'halaman' | 'roman';

export interface OverlaySettings {
  watermarkOn: boolean;
  watermarkText: string;
  pageNumOn: boolean;
  pageNumPos: PageNumberPosition;
  pageNumMargin: PageNumberMargin;
  pageNumFirst: number;
  pageNumFrom: number;
  pageNumTo: number;
  pageNumFormat: PageNumberFormat;
}

export interface PageItem {
  id: string;
  sourceId: string;
  sourceIndex: number;
  title: string;
  rotation: number;
  landscape: boolean;
  selected: boolean;
  crop: CropArea | null;
  signature: SignaturePlacement | null;
}

export interface PdfSource {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  pdfjsDoc: PDFDocumentProxy;
}

export type InsertPosition = 'start' | 'end' | 'after-selected';

export type StudioTab = 'organize' | 'edit' | 'optimize' | 'intelligence';

export type CompressLevel = 'low' | 'medium' | 'high';
