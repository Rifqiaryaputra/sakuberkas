/**
 * Centralized SakuBerkas backend API client.
 *
 * Base URL comes from `NEXT_PUBLIC_API_BASE_URL` (e.g. `http://127.0.0.1:8000`).
 * When unset, requests go to the same origin under `/api` (Nginx proxy in
 * deploy/, PRD Fase 6).
 *
 * Only heavy processes (Office conversion, PDF compression, Protect/Unlock,
 * OCR, Repair) touch this client; client-side features never call it.
 */

export const API_BASE_URL: string = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(
  /\/+$/,
  '',
);

/** Optional API key for developers (PRD API-5). Not required for the public web flow. */
export const API_KEY_STORAGE_KEY = 'sakuberkas_api_key';

export type JobType = 'convert' | 'compress' | 'pdf_tool' | 'remove_bg';
export type JobStatus = 'queued' | 'processing' | 'done' | 'failed';

export type CompressLevel = 'light' | 'medium' | 'maximum';
export type PdfToolOperation = 'protect' | 'unlock' | 'ocr' | 'repair';

export interface QueueInfo {
  position: number | null;
  active_jobs: number;
  max_jobs: number;
  waiting: number;
}

export interface JobAccepted {
  jobId: string;
  status: 'queued';
  queue: QueueInfo;
  message: string;
  /** Opaque token issued for public-web jobs (sent back as `X-Job-Token`). */
  jobToken?: string | null;
}

export interface JobStatusResponse {
  id: string;
  type: string;
  status: JobStatus;
  input_name: string;
  input_size: number;
  target_format: string | null;
  compression_level: string | null;
  ocr_language: string | null;
  output_name: string | null;
  output_size: number | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
  download_url: string | null;
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds: number | null;

  constructor(message: string, status: number, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ApiTimeoutError extends Error {
  constructor(message = 'Permintaan ke server melebihi batas waktu.') {
    super(message);
    this.name = 'ApiTimeoutError';
  }
}

export class ApiNetworkError extends Error {
  constructor(message = 'Tidak dapat terhubung ke server SakuBerkas.') {
    super(message);
    this.name = 'ApiNetworkError';
  }
}

function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

/** Read the developer API key from localStorage (optional). */
export function getStoredApiKey(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(API_KEY_STORAGE_KEY);
    return value && value.startsWith('sb_live_') ? value : null;
  } catch {
    return null;
  }
}

export function setStoredApiKey(value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, value.trim());
    } else {
      window.localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // Storage may be unavailable (private mode); ignore.
  }
}

function authHeaders(apiKey?: string | null): Record<string, string> {
  const key = apiKey ?? getStoredApiKey();
  return key ? { 'X-API-Key': key } : {};
}

/* Public-web jobs (no API key) get a per-job token in the 202 response.
 * Keep it in memory for polling/download; the backend only stores its hash. */
const jobTokens = new Map<string, string>();

function rememberJobToken(jobId: string, token: string | null | undefined): void {
  if (token) jobTokens.set(jobId, token);
}

function parseRetryAfter(response: Response): number | null {
  const raw = response.headers.get('Retry-After');
  if (!raw) return null;
  const seconds = Number.parseInt(raw, 10);
  return Number.isFinite(seconds) ? seconds : null;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') return body.detail;
      if (Array.isArray(body.detail)) {
        return body.detail
          .map((item) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object' && 'msg' in item) {
              return String((item as { msg?: unknown }).msg);
            }
            return '';
          })
          .filter(Boolean)
          .join('; ');
      }
    }
    const text = (await response.text()).trim();
    return text || `Permintaan gagal (HTTP ${response.status}).`;
  } catch {
    return `Permintaan gagal (HTTP ${response.status}).`;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: FormData | string;
  json?: unknown;
  timeoutMs?: number;
  apiKey?: string | null;
  jobToken?: string;
  signal?: AbortSignal;
}

async function apiFetch(path: string, options: RequestOptions = {}): Promise<Response> {
  const { method = 'GET', body, json, timeoutMs = 60_000, apiKey, jobToken, signal } = options;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  const requestBody: BodyInit | undefined =
    json !== undefined ? JSON.stringify(json) : body;
  const isForm = typeof FormData !== 'undefined' && requestBody instanceof FormData;

  try {
    const response = await fetch(apiUrl(path), {
      method,
      body: requestBody,
      headers: {
        ...(requestBody ? {} : { Accept: 'application/json' }),
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(jobToken ? { 'X-Job-Token': jobToken } : authHeaders(apiKey)),
      },
      signal: controller.signal,
    });
    return response;
  } catch (error) {
    if (
      error instanceof DOMException &&
      (error.name === 'AbortError' || error.name === 'TimeoutError')
    ) {
      if (signal?.aborted) throw error;
      throw new ApiTimeoutError();
    }
    throw new ApiNetworkError();
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function parseAccepted(response: Response): Promise<JobAccepted> {
  if (response.ok) {
    const accepted = (await response.json()) as JobAccepted;
    rememberJobToken(accepted.jobId, accepted.jobToken);
    return accepted;
  }
  const message = await readErrorMessage(response);
  throw new ApiError(message, response.status, parseRetryAfter(response));
}

export interface ConvertRequest {
  file: File;
  target: string;
  signal?: AbortSignal;
}

/** POST /api/v1/convert — Office <-> PDF, images -> PDF, PDF -> images/Markdown. */
export async function convertFile(request: ConvertRequest): Promise<JobAccepted> {
  const form = new FormData();
  form.append('file', request.file);
  form.append('target', request.target);
  const response = await apiFetch('/api/v1/convert', {
    method: 'POST',
    body: form,
    timeoutMs: 120_000,
    signal: request.signal,
  });
  return parseAccepted(response);
}

export interface CompressRequest {
  file: File;
  level: CompressLevel;
  signal?: AbortSignal;
}

/** POST /api/v1/compress — PDF via Ghostscript; Office via Pillow (media/ only). */
export async function compressFile(request: CompressRequest): Promise<JobAccepted> {
  const form = new FormData();
  form.append('file', request.file);
  form.append('level', request.level);
  const response = await apiFetch('/api/v1/compress', {
    method: 'POST',
    body: form,
    timeoutMs: 120_000,
    signal: request.signal,
  });
  return parseAccepted(response);
}

export interface PdfToolRequest {
  file: File;
  operation: PdfToolOperation;
  password?: string;
  language?: string;
  signal?: AbortSignal;
}

/** POST /api/v1/pdf-tool — protect/unlock (pikepdf), ocr (ocrmypdf), repair. */
export async function runPdfTool(request: PdfToolRequest): Promise<JobAccepted> {
  const form = new FormData();
  form.append('file', request.file);
  form.append('operation', request.operation);
  if (request.password) form.append('password', request.password);
  if (request.language) form.append('language', request.language);
  const response = await apiFetch('/api/v1/pdf-tool', {
    method: 'POST',
    body: form,
    timeoutMs: 120_000,
    signal: request.signal,
  });
  return parseAccepted(response);
}

export interface RemoveBgRequest {
  file: File;
  signal?: AbortSignal;
}

/** POST /api/v1/photo/remove-bg - queue rembg background removal on the worker. */
export async function removeBgPhoto(request: RemoveBgRequest): Promise<JobAccepted> {
  const form = new FormData();
  form.append('file', request.file);
  const response = await apiFetch('/api/v1/photo/remove-bg', {
    method: 'POST',
    body: form,
    timeoutMs: 120_000,
    signal: request.signal,
  });
  return parseAccepted(response);
}

export interface AiTextRequest {
  text: string;
  signal?: AbortSignal;
}

export interface AiTextResponse {
  result: string;
  model: string;
}

/** POST /api/v1/ai/summarize - PDF Intelligence summary via backend Gemini. */
export async function summarizePdfText(
  request: AiTextRequest,
): Promise<AiTextResponse> {
  const response = await apiFetch('/api/v1/ai/summarize', {
    method: 'POST',
    json: { text: request.text, language: 'Bahasa Indonesia' },
    timeoutMs: 90_000,
    signal: request.signal,
  });
  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(message, response.status, parseRetryAfter(response));
  }
  return (await response.json()) as AiTextResponse;
}

export type AiTranslateLanguage = 'Bahasa Indonesia' | 'English' | 'Japanese' | 'Arabic';

/** POST /api/v1/ai/translate - PDF Intelligence translation via backend Gemini. */
export async function translatePdfText(
  request: AiTextRequest & { targetLang: AiTranslateLanguage },
): Promise<AiTextResponse> {
  const response = await apiFetch('/api/v1/ai/translate', {
    method: 'POST',
    json: { text: request.text, target_lang: request.targetLang },
    timeoutMs: 90_000,
    signal: request.signal,
  });
  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(message, response.status, parseRetryAfter(response));
  }
  return (await response.json()) as AiTextResponse;
}

/** GET /api/v1/jobs/{id} — poll job status (does not consume rate limit). */
export async function getJobStatus(jobId: string, signal?: AbortSignal): Promise<JobStatusResponse> {
  const response = await apiFetch(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    timeoutMs: 15_000,
    signal,
    jobToken: jobTokens.get(jobId),
  });
  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(message, response.status, parseRetryAfter(response));
  }
  return (await response.json()) as JobStatusResponse;
}

/** Absolute download URL for a completed job. */
export function downloadUrlFor(jobId: string): string {
  return apiUrl(`/api/v1/download/${encodeURIComponent(jobId)}`);
}

/** Download the job result as a Blob (handles 404/409/410 gracefully). */
export async function downloadJobFile(jobId: string, signal?: AbortSignal): Promise<Blob> {
  const response = await apiFetch(`/api/v1/download/${encodeURIComponent(jobId)}`, {
    timeoutMs: 120_000,
    signal,
    jobToken: jobTokens.get(jobId),
  });
  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(message, response.status, parseRetryAfter(response));
  }
  return response.blob();
}

export interface WaitForJobOptions {
  /** Poll interval in milliseconds (default 1000). */
  intervalMs?: number;
  /** Total timeout in milliseconds (default 5 minutes, matching ARQ job timeout). */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Called on every poll response (e.g. to update queue/progress UI). */
  onUpdate?: (status: JobStatusResponse) => void;
}

/**
 * Poll `GET /api/v1/jobs/{id}` until the job reaches `done` or `failed`.
 * Rejects with `ApiTimeoutError` after `timeoutMs` or when aborted.
 */
export async function waitForJob(
  jobId: string,
  options: WaitForJobOptions = {},
): Promise<JobStatusResponse> {
  const { intervalMs = 1000, timeoutMs = 5 * 60 * 1000, signal, onUpdate } = options;
  const startedAt = Date.now();

  while (true) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const status = await getJobStatus(jobId, signal);
    onUpdate?.(status);
    if (status.status === 'done' || status.status === 'failed') {
      return status;
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new ApiTimeoutError(
        'Proses di server masih berjalan. Coba lagi beberapa saat atau cek status job nanti.',
      );
    }
    await sleep(intervalMs);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** Human-friendly error message for any thrown API error. */
export function describeApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      if (error.retryAfterSeconds && error.retryAfterSeconds >= 3600) {
        return `${error.message} Coba lagi ${Math.ceil(error.retryAfterSeconds / 3600)} jam lagi.`;
      }
      return error.message;
    }
    if (error.status === 413) return 'Ukuran file melebihi batas 50 MB.';
    if (error.status === 401) return 'API Key tidak valid atau tidak ada.';
    if (error.status === 403) return 'Akses ditolak. Verifikasi keamanan atau API Key diperlukan.';
    if (error.status === 503) return 'Server sedang sibuk. Coba lagi sebentar.';
    return error.message;
  }
  if (error instanceof ApiTimeoutError) return error.message;
  if (error instanceof ApiNetworkError) {
    return 'Tidak dapat terhubung ke server SakuBerkas. Periksa koneksi internet Anda.';
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Proses dibatalkan.';
  }
  return 'Terjadi kesalahan tak terduga. Coba lagi.';
}
