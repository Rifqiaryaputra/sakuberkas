import {
  type AiEngine,
  type SegmentRequest,
  type WorkerResponse,
} from '@/lib/pasFoto/aiProtocol';
import {
  cleanForegroundFromMask,
  estimateOriginalBackgroundColor,
  resampleAlpha,
} from '@/lib/pasFoto/foreground';

interface WorkerScope {
  onmessage: ((event: MessageEvent<SegmentRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

const MODNET_MODEL_ID = 'Xenova/modnet';
const MEDIAPIPE_WASM_BASE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const MEDIAPIPE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

type TransformersModule = typeof import('@huggingface/transformers');
type ModnetModel = Awaited<
  ReturnType<TransformersModule['AutoModel']['from_pretrained']>
>;
type ModnetProcessor = Awaited<
  ReturnType<TransformersModule['AutoProcessor']['from_pretrained']>
>;
type VisionModule = typeof import('@mediapipe/tasks-vision');
type MediaPipeSegmenter = Awaited<
  ReturnType<VisionModule['ImageSegmenter']['createFromOptions']>
>;

interface ProgressLike {
  status: string;
  progress?: number;
}

interface ModnetCache {
  transformers: TransformersModule;
  model: ModnetModel;
  processor: ModnetProcessor;
}

let modnetCache: ModnetCache | null = null;
let mediaPipeSegmenter: MediaPipeSegmenter | null = null;

function postProgress(
  id: number,
  engine: AiEngine,
  message: string,
  progress?: number,
) {
  scope.postMessage({ type: 'progress', id, engine, message, progress });
}

async function ensureModnet(
  id: number,
): Promise<ModnetCache> {
  if (modnetCache) return modnetCache;

  const transformers = await import('@huggingface/transformers');
  transformers.env.allowLocalModels = false;

  let lastReported = -1;
  const progressCallback = (info: ProgressLike) => {
    if (info.status === 'progress' && typeof info.progress === 'number') {
      const rounded = Math.max(0, Math.min(100, Math.round(info.progress)));
      if (rounded >= 100 || rounded - lastReported >= 5) {
        lastReported = rounded;
        postProgress(
          id,
          'modnet',
          `Mengunduh model AI MODNet... ${rounded}%`,
          rounded,
        );
      }
    } else if (info.status === 'initiate' && lastReported < 0) {
      postProgress(id, 'modnet', 'Menyiapkan model AI MODNet...');
    } else if (info.status === 'ready') {
      postProgress(id, 'modnet', 'Model AI siap. Memisahkan background...');
    }
  };

  const model = await transformers.AutoModel.from_pretrained(MODNET_MODEL_ID, {
    device: 'wasm',
    dtype: 'fp32',
    progress_callback: progressCallback,
  });
  const processor = await transformers.AutoProcessor.from_pretrained(
    MODNET_MODEL_ID,
    { progress_callback: progressCallback },
  );

  modnetCache = { transformers, model, processor };
  return modnetCache;
}

async function segmentWithModnet(
  id: number,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Float32Array> {
  postProgress(id, 'modnet', 'Menyiapkan model AI MODNet...');
  const { transformers, model, processor } = await ensureModnet(id);
  postProgress(id, 'modnet', 'Memisahkan objek & merapikan tepi...');

  const rawImage = new transformers.RawImage(
    new Uint8ClampedArray(rgba),
    width,
    height,
    4,
  );
  const inputs = await processor(rawImage);
  const output = await model({ input: inputs.pixel_values });
  const maskTensor = output.output[0].mul(255).to('uint8');
  const maskImage = transformers.RawImage.fromTensor(maskTensor);

  const maskWidth = maskImage.width;
  const maskHeight = maskImage.height;
  const maskChannels = maskImage.channels || 1;
  const sourceAlpha = new Float32Array(maskWidth * maskHeight);
  for (let i = 0; i < sourceAlpha.length; i++) {
    sourceAlpha[i] = maskImage.data[i * maskChannels] / 255.0;
  }

  return resampleAlpha(sourceAlpha, maskWidth, maskHeight, width, height);
}

async function ensureMediaPipe(id: number): Promise<MediaPipeSegmenter> {
  if (mediaPipeSegmenter) return mediaPipeSegmenter;

  postProgress(id, 'mediapipe', 'Menyiapkan model AI alternatif (MediaPipe)...');
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(
    MEDIAPIPE_WASM_BASE,
  );
  mediaPipeSegmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: MEDIAPIPE_MODEL_URL,
      delegate: 'CPU',
    },
    runningMode: 'IMAGE',
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  });
  return mediaPipeSegmenter;
}

function pickForegroundMask(
  masks: Array<{ data: Float32Array; width: number; height: number }>,
): { data: Float32Array; width: number; height: number } {
  if (masks.length === 1) return masks[0];

  // For multi-class matting output, prefer the mask where the center is
  // stronger than the border (person in the middle, backdrop at the edges).
  let best = masks[0];
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const mask of masks) {
    let centerSum = 0;
    let centerCount = 0;
    let borderSum = 0;
    let borderCount = 0;
    const margin = Math.max(1, Math.floor(Math.min(mask.width, mask.height) * 0.1));

    for (let y = 0; y < mask.height; y += 2) {
      for (let x = 0; x < mask.width; x += 2) {
        const value = mask.data[y * mask.width + x];
        const insideCenter =
          x >= mask.width * 0.35 &&
          x <= mask.width * 0.65 &&
          y >= mask.height * 0.35 &&
          y <= mask.height * 0.85;
        const onBorder =
          x < margin ||
          x >= mask.width - margin ||
          y < margin ||
          y >= mask.height - margin;
        if (insideCenter) {
          centerSum += value;
          centerCount++;
        }
        if (onBorder) {
          borderSum += value;
          borderCount++;
        }
      }
    }

    const centerAvg = centerCount > 0 ? centerSum / centerCount : 0;
    const borderAvg = borderCount > 0 ? borderSum / borderCount : 0;
    const score = centerAvg - borderAvg;
    if (score > bestScore) {
      bestScore = score;
      best = mask;
    }
  }
  return best;
}

async function segmentWithMediaPipe(
  id: number,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Float32Array> {
  const segmenter = await ensureMediaPipe(id);
  postProgress(
    id,
    'mediapipe',
    'Memisahkan objek dengan MediaPipe & merapikan tepi...',
  );

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('OffscreenCanvas 2D context unavailable');

  const imageData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imageData, 0, 0);

  const result = segmenter.segment(canvas);
  try {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) {
      throw new Error('MediaPipe did not return a confidence mask');
    }

    const candidates = masks.map((mask) => ({
      data: mask.getAsFloat32Array(),
      width: mask.width,
      height: mask.height,
    }));
    const chosen = pickForegroundMask(candidates);
    return resampleAlpha(
      chosen.data,
      chosen.width,
      chosen.height,
      width,
      height,
    );
  } finally {
    result.close();
  }
}

async function handleSegment(request: SegmentRequest) {
  const { id, width, height } = request;
  const rgba = new Uint8ClampedArray(request.rgba);

  try {
    const bgInfo = estimateOriginalBackgroundColor(rgba, width, height);

    let alpha: Float32Array;
    let engine: AiEngine;
    try {
      alpha = await segmentWithModnet(id, rgba, width, height);
      engine = 'modnet';
    } catch (modnetError) {
      console.warn('MODNet failed, falling back to MediaPipe:', modnetError);
      postProgress(
        id,
        'mediapipe',
        'Beralih ke mesin AI alternatif (MediaPipe)...',
      );
      alpha = await segmentWithMediaPipe(id, rgba, width, height);
      engine = 'mediapipe';
    }

    postProgress(id, engine, 'Merapikan tepi & menyiapkan hasil...');
    const cleaned = cleanForegroundFromMask(
      rgba,
      alpha,
      width,
      height,
      bgInfo,
    );

    const response: WorkerResponse = {
      type: 'result',
      id,
      engine,
      width,
      height,
      rgba: cleaned,
    };
    scope.postMessage(response, [cleaned.buffer as ArrayBuffer]);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'AI segmentation failed';
    scope.postMessage({ type: 'error', id, message });
  }
}

let serialQueue: Promise<void> = Promise.resolve();

scope.onmessage = (event: MessageEvent<SegmentRequest>) => {
  if (event.data?.type !== 'segment') return;
  const request = event.data;
  // Run one segmentation at a time so model loading and ONNX inference never race.
  serialQueue = serialQueue
    .then(() => handleSegment(request))
    .catch((error) => {
      console.error('AI worker queue error:', error);
    });
};
