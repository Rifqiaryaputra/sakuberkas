export interface Point {
  x: number;
  y: number;
}

export type Quad = [Point, Point, Point, Point];

export type ScanFilter = 'original' | 'magic' | 'bw';

export type PaperSizeKey = 'fit' | 'a4' | 'f4' | 'letter';

export type OrientationMode = 'auto' | 'portrait' | 'landscape';

export type WatermarkPattern = 'single' | 'repeat';

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  pattern: WatermarkPattern;
  opacity: number;
}

export interface ScannedPage {
  id: string;
  croppedCanvas: HTMLCanvasElement;
  rotation: number;
  filter: ScanFilter;
  watermark?: WatermarkSettings;
}
