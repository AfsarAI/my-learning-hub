import type { LearningHubData } from '../types';
import { validateImportedData, type ValidationResult } from './validation';

export function exportDataAsJson(data: LearningHubData): void {
  const payload = {
    ...data,
    exportedAt: new Date().toISOString(),
    app: 'My Learning Hub',
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `my-learning-hub-backup-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function parseImportFile(file: File): Promise<ValidationResult> {
  if (!file.name.toLowerCase().endsWith('.json')) {
    return { valid: false, error: 'Please select a valid .json backup file.' };
  }

  try {
    const text = await file.text();
    const parsed: unknown = JSON.parse(text);
    return validateImportedData(parsed);
  } catch {
    return { valid: false, error: 'Invalid JSON file. Could not parse backup contents.' };
  }
}
