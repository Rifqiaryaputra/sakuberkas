import {
  type AiEngine,
  type SegmentProgressMessage,
  type SegmentRequest,
  MAX_SEGMENT_DIMENSION,
  type WorkerResponse,
} from './aiProtocol';

export interface ForegroundProgress {
  engine: AiEngine;
  message: string;
  progress?: number;
}

export interface ForegroundResult {
  engine: AiEngine;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

interface PendingRequest {
  resolve: (result: ForegroundResult) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: ForegroundProgress) => void;
}

let worker: Worker | null = null;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingRequest>();

function rejectAllPending(error: Error) {
  for (const request of pendingRequests.values()) {
    request.reject(error);
  }
  pendingRequests.clear();
}

function resetWorker(error: Error) {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  rejectAllPending(error);
}

function handleWorkerMessage(event: MessageEvent<WorkerResponse>) {
  const message = event.data;
  const pending = pendingRequests.get(message.id);
  if (!pending) return;

  if (message.type === 'progress') {
    const progress: SegmentProgressMessage = message;
    pending.onProgress?.({
      engine: progress.engine,
      message: progress.message,
      progress: progress.progress,
    });
    return;
  }

  pendingRequests.delete(message.id);
  if (message.type === 'result') {
    pending.resolve({
      engine: message.engine,
      width: message.width,
      height: message.height,
      rgba: message.rgba,
    });
  } else {
    pending.reject(new Error(message.message));
  }
}

function getWorker(): Worker {
  if (worker) return worker;

  const instance = new Worker(
    new URL('../../workers/pasFotoAi.worker.ts', import.meta.url),
    { type: 'module' },
  );
  instance.addEventListener('message', handleWorkerMessage);
  instance.addEventListener('error', (event) => {
    console.error('Pas Foto AI worker error:', event.message);
    resetWorker(new Error(event.message || 'AI worker failed to start'));
  });
  instance.addEventListener('messageerror', () => {
    resetWorker(new Error('AI worker message could not be deserialized'));
  });
  worker = instance;
  return instance;
}

function prepareInput(source: HTMLCanvasElement): {
  width: number;
  height: number;
  imageData: ImageData;
} {
  let width = source.width;
  let height = source.height;
  if (width > MAX_SEGMENT_DIMENSION || height > MAX_SEGMENT_DIMENSION) {
    if (width > height) {
      height = Math.round((height * MAX_SEGMENT_DIMENSION) / width);
      width = MAX_SEGMENT_DIMENSION;
    } else {
      width = Math.round((width * MAX_SEGMENT_DIMENSION) / height);
      height = MAX_SEGMENT_DIMENSION;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context is unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  return { width, height, imageData: ctx.getImageData(0, 0, width, height) };
}

export async function segmentForeground(
  source: HTMLCanvasElement,
  onProgress?: (progress: ForegroundProgress) => void,
): Promise<ForegroundResult> {
  const { width, height, imageData } = prepareInput(source);
  const activeWorker = getWorker();
  const id = nextRequestId++;
  const rgba = new Uint8ClampedArray(imageData.data);

  return new Promise<ForegroundResult>((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject, onProgress });
    const request: SegmentRequest = {
      type: 'segment',
      id,
      width,
      height,
      rgba,
    };
    try {
      activeWorker.postMessage(request, [rgba.buffer as ArrayBuffer]);
    } catch (error) {
      pendingRequests.delete(id);
      reject(
        error instanceof Error
          ? error
          : new Error('Failed to send image to AI worker'),
      );
    }
  });
}
