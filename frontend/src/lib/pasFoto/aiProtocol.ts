export type AiEngine = 'modnet' | 'mediapipe';

export interface SegmentRequest {
  type: 'segment';
  id: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface SegmentProgressMessage {
  type: 'progress';
  id: number;
  engine: AiEngine;
  message: string;
  progress?: number;
}

export interface SegmentResultMessage {
  type: 'result';
  id: number;
  engine: AiEngine;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface SegmentErrorMessage {
  type: 'error';
  id: number;
  message: string;
}

export type WorkerResponse =
  | SegmentProgressMessage
  | SegmentResultMessage
  | SegmentErrorMessage;

export const MAX_SEGMENT_DIMENSION = 1024;
