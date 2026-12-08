/**
 * Which ask step the page shows (`screens/food.md` Route 8 "Choosing the ask step"). The choice comes from what the
 * browser can do, never from its name.
 */
export type AskFlow = 'share' | 'copyPhoto' | 'basic';

export interface AskFlowInputs {
  /** `matchMedia('(pointer: coarse)')` matches: a touch screen is the main pointer. */
  readonly coarsePointer: boolean;
  /** `navigator.canShare({ files: [file] })` is `true`. */
  readonly canShareFiles: boolean;
  /** `ClipboardItem` and `navigator.clipboard.write` exist. */
  readonly canWriteImage: boolean;
}

export function chooseAskFlow(inputs: AskFlowInputs): AskFlow {
  if (inputs.coarsePointer && inputs.canShareFiles) return 'share';
  return inputs.canWriteImage ? 'copyPhoto' : 'basic';
}

export function probeCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

/** An empty JPEG file: stands in for the photo until one is ready. */
export function probeFile(): File {
  return new File([], 'castiron-meal.jpg', { type: 'image/jpeg' });
}

/** True only when `canShare` exists, accepts `{ files: [file] }` and returns `true`; a throw counts as `false`. */
export function probeCanShareFiles(file: File): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
  try {
    const result: unknown = navigator.canShare({ files: [file] });
    return result === true;
  } catch {
    return false;
  }
}

export function probeCanWriteImage(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    typeof (window as { ClipboardItem?: unknown }).ClipboardItem === 'function' &&
    typeof (navigator.clipboard as { write?: unknown } | undefined)?.write === 'function'
  );
}

/** Reads the three inputs now; `file` is the real photo when there is one. */
export function probeAskFlow(file: File = probeFile()): AskFlowInputs {
  return {
    coarsePointer: probeCoarsePointer(),
    canShareFiles: probeCanShareFiles(file),
    canWriteImage: probeCanWriteImage(),
  };
}
