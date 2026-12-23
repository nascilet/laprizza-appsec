import { saveBlob } from './save-file';

// Saves a value as a pretty-printed .json file on the user's device.
export function downloadJson(fileName: string, value: unknown): void {
  saveBlob(fileName, new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
}

export type JsonReadResult =
  | { ok: true; value: unknown }
  | { ok: false; reason: 'extension' | 'syntax' };

// Reads a file chosen by the user and parses it as JSON, without sending it
// anywhere: an invalid file is reported before any request is made.
export async function readJsonFile(file: File): Promise<JsonReadResult> {
  if (!file.name.toLowerCase().endsWith('.json')) {
    return { ok: false, reason: 'extension' };
  }

  return parseJson(await file.text());
}

export function parseJson(text: string): JsonReadResult {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, reason: 'syntax' };
  }
}
