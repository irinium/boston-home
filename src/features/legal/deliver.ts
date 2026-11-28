// Delivery adapter for the export file. On iOS and Android the JSON is written to its own cache
// folder and offered as a real `.json` file through the share sheet (Save to Files, AirDrop,
// mail), never as plain text that could land on the clipboard. On web it is downloaded.
//
// The file is not deleted when the share sheet returns: on Android the target app reads the
// shared content URI later. It is removed on the next export, on app start and on sign-out
// (`useExportCleanup`), so personal data never outlives the session that asked for it.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { ExportFile } from './domain/export';

const exportDir = () => new Directory(Paths.cache, 'data-export');

function download(file: ExportFile): boolean {
  const url = URL.createObjectURL(new Blob([file.content], { type: file.mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

/** Removes every export file left in the cache. Never throws: it runs in the background. */
export function clearExportFiles(): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = exportDir();
    if (dir.exists) dir.delete();
  } catch (e) {
    console.warn('export cleanup failed', String(e));
  }
}

async function shareFile(file: ExportFile): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('sharing_unavailable');
  clearExportFiles();
  const dir = exportDir();
  dir.create({ idempotent: true });
  const out = new File(dir, file.name);
  out.create({ overwrite: true });
  await out.write(file.content);
  await Sharing.shareAsync(out.uri, { mimeType: file.mimeType, UTI: 'public.json', dialogTitle: file.name });
  return true;
}

export async function deliverExport(file: ExportFile): Promise<boolean> {
  return Platform.OS === 'web' ? download(file) : shareFile(file);
}

/** Clears old export files on app start and whenever she signs in or out. */
export function useExportCleanup(signedIn: boolean): void {
  useEffect(() => {
    clearExportFiles();
  }, [signedIn]);
}
