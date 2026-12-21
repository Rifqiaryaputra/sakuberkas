import type {
  OverlaySettings,
  PageNumberFormat,
  PageNumberMargin,
  PageNumberPosition,
} from './types';

export function toRoman(num: number): string {
  const map: Array<[string, number]> = [
    ['m', 1000],
    ['cm', 900],
    ['d', 500],
    ['cd', 400],
    ['c', 100],
    ['xc', 90],
    ['l', 50],
    ['xl', 40],
    ['x', 10],
    ['ix', 9],
    ['v', 5],
    ['iv', 4],
    ['i', 1],
  ];
  let result = '';
  let value = Math.max(1, Math.floor(num));
  for (const [symbol, amount] of map) {
    while (value >= amount) {
      result += symbol;
      value -= amount;
    }
  }
  return result;
}

export function formatPageNumber(
  num: number,
  total: number,
  format: PageNumberFormat,
): string {
  if (format === 'page_of') return `${num} / ${total}`;
  if (format === 'halaman') return `Hal ${num}`;
  if (format === 'roman') return toRoman(num);
  return `${num}`;
}

/** Returns the formatted label for the 1-based output page, or null when outside the range. */
export function getDisplayPageNumber(
  pageNo: number,
  totalPages: number,
  overlay: Pick<
    OverlaySettings,
    'pageNumOn' | 'pageNumFrom' | 'pageNumTo' | 'pageNumFirst' | 'pageNumFormat'
  >,
): string | null {
  if (!overlay.pageNumOn) return null;
  if (pageNo < overlay.pageNumFrom || pageNo > overlay.pageNumTo) return null;
  const value = pageNo - overlay.pageNumFrom + Math.max(1, overlay.pageNumFirst);
  return formatPageNumber(value, totalPages, overlay.pageNumFormat);
}

export const PAGE_NUMBER_POSITIONS: PageNumberPosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

export const PAGE_NUMBER_POSITION_LABELS: Record<PageNumberPosition, string> = {
  'top-left': 'Kiri atas',
  'top-center': 'Tengah atas',
  'top-right': 'Kanan atas',
  'bottom-left': 'Kiri bawah',
  'bottom-center': 'Tengah bawah',
  'bottom-right': 'Kanan bawah',
};

export const PAGE_NUMBER_MARGIN_CLASSES: Record<
  PageNumberMargin,
  { top: string; bottom: string; left: string; right: string }
> = {
  small: { top: 'top-1', bottom: 'bottom-1', left: 'left-1', right: 'right-1' },
  recommended: {
    top: 'top-2',
    bottom: 'bottom-2',
    left: 'left-2',
    right: 'right-2',
  },
  large: {
    top: 'top-3.5',
    bottom: 'bottom-3.5',
    left: 'left-3.5',
    right: 'right-3.5',
  },
};

export const PAGE_NUMBER_POSITION_CLASSES: Record<PageNumberPosition, string> = {
  'top-left': 'top-2 left-2',
  'top-center': 'top-2 left-1/2 -translate-x-1/2',
  'top-right': 'top-2 right-2',
  'bottom-left': 'bottom-2 left-2',
  'bottom-center': 'bottom-2 left-1/2 -translate-x-1/2',
  'bottom-right': 'bottom-2 right-2',
};

export function getPageNumberPositionClasses(
  position: PageNumberPosition,
  margin: PageNumberMargin,
): string {
  const offsets = PAGE_NUMBER_MARGIN_CLASSES[margin];
  const top = position.startsWith('top');
  const horizontal = position.endsWith('left')
    ? offsets.left
    : position.endsWith('right')
      ? offsets.right
      : 'left-1/2 -translate-x-1/2';
  return `${top ? offsets.top : offsets.bottom} ${horizontal}`;
}
