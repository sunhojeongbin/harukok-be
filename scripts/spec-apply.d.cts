export interface SpecEdit {
  old: string;
  new: string;
}
export type SpecEditResult =
  { ok: true; written: string[] } | { ok: false; error: string };
export declare function applySpecEdits(
  specDir: string,
  edits: Record<string, SpecEdit[]>,
  options?: { check?: boolean },
): SpecEditResult;
