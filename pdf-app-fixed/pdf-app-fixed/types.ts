
export enum SelectionMode {
  BOX = 'box',
  TEXT = 'text',
  TABLE = 'table'
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RemovalPattern {
  id: string;
  type: SelectionMode;
  content?: string; // For text selection
  rect?: Rect; // For box/table selection
  pageWidth: number;
  pageHeight: number;
}

export interface ProcessingState {
  status: 'idle' | 'uploading' | 'processing' | 'completed' | 'error';
  progress: number;
  error: string | null;
  resultUrl: string | null;
}
