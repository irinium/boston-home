import { renderHook } from '@testing-library/react-native';
import { Directory, File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { clearExportFiles, deliverExport, useExportCleanup } from './deliver';

jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-file-system', () => {
  const files: { uri: string; create: jest.Mock; write: jest.Mock; delete: jest.Mock }[] = [];
  const dirs: { uri: string; exists: boolean; create: jest.Mock; delete: jest.Mock }[] = [];
  const state = { exists: false, failDelete: false };
  const Directory = jest.fn((parent: { uri: string }, name: string) => {
    const d = {
      uri: `${parent.uri}${name}/`,
      get exists() {
        return state.exists;
      },
      create: jest.fn(() => {
        state.exists = true;
      }),
      delete: jest.fn(() => {
        if (state.failDelete) throw new Error('locked');
        state.exists = false;
      }),
    };
    dirs.push(d);
    return d;
  });
  const File = jest.fn((dir: { uri: string }, name: string) => {
    const f = { uri: `${dir.uri}${name}`, create: jest.fn(), write: jest.fn(async () => {}), delete: jest.fn() };
    files.push(f);
    return f;
  });
  return { File, Directory, Paths: { cache: { uri: 'file:///cache/' } }, __files: files, __dirs: dirs, __state: state };
});

const FILE = { name: 'boston-home-data-2026-11-28.json', mimeType: 'application/json' as const, content: '{"a":1}' };
const fs = () => require('expo-file-system');
const created = () => (fs().__files as { create: jest.Mock; write: jest.Mock; delete: jest.Mock }[]).at(-1)!;
const dirDeletes = () => (fs().__dirs as { delete: jest.Mock }[]).reduce((n, d) => n + d.delete.mock.calls.length, 0);
const available = Sharing.isAvailableAsync as jest.Mock;
const share = Sharing.shareAsync as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  fs().__dirs.length = 0;
  Object.assign(fs().__state, { exists: false, failDelete: false });
  available.mockResolvedValue(true);
  share.mockResolvedValue(undefined);
});

afterEach(() => {
  Platform.OS = 'ios';
});

it('shares a real .json file from its own cache folder and keeps it for a late reader', async () => {
  await expect(deliverExport(FILE)).resolves.toBe(true);
  expect(Directory).toHaveBeenCalledWith({ uri: 'file:///cache/' }, 'data-export');
  const tmp = created();
  expect(tmp.create).toHaveBeenCalledWith({ overwrite: true });
  expect(tmp.write).toHaveBeenCalledWith('{"a":1}');
  expect(share).toHaveBeenCalledWith(`file:///cache/data-export/${FILE.name}`, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: FILE.name,
  });
  // Android's target app may read the content URI after the sheet returned.
  expect(tmp.delete).not.toHaveBeenCalled();
  expect(fs().__state.exists).toBe(true);
});

it('removes the previous export before writing a new one', async () => {
  await deliverExport(FILE);
  expect(dirDeletes()).toBe(0);
  await deliverExport(FILE);
  expect(dirDeletes()).toBe(1);
});

it('passes a sharing failure on', async () => {
  share.mockRejectedValue(new Error('boom'));
  await expect(deliverExport(FILE)).rejects.toThrow('boom');
});

it('clears the export folder and never throws', () => {
  clearExportFiles();
  expect(dirDeletes()).toBe(0);
  fs().__state.exists = true;
  clearExportFiles();
  expect(fs().__state.exists).toBe(false);
  fs().__state.exists = true;
  fs().__state.failDelete = true;
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  expect(() => clearExportFiles()).not.toThrow();
  expect(warn).toHaveBeenCalledWith('export cleanup failed', 'Error: locked');
  warn.mockRestore();
});

it('has nothing to clear on web', () => {
  Platform.OS = 'web';
  clearExportFiles();
  expect(Directory).not.toHaveBeenCalled();
});

it('clears on app start and when she signs in or out', async () => {
  fs().__state.exists = true;
  const { rerender } = await renderHook(({ signedIn }: { signedIn: boolean }) => useExportCleanup(signedIn), { initialProps: { signedIn: true } });
  expect(fs().__state.exists).toBe(false);
  fs().__state.exists = true;
  await rerender({ signedIn: false });
  expect(fs().__state.exists).toBe(false);
});

it('fails without writing anything when sharing is unavailable', async () => {
  available.mockResolvedValue(false);
  await expect(deliverExport(FILE)).rejects.toThrow('sharing_unavailable');
  expect(File).not.toHaveBeenCalled();
});

it('downloads the file on web', async () => {
  Platform.OS = 'web';
  const link = { href: '', download: '', click: jest.fn() };
  const g = globalThis as Record<string, unknown>;
  const saved = { document: g.document, URL: g.URL, Blob: g.Blob };
  g.document = { createElement: jest.fn(() => link) };
  g.URL = { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() };
  g.Blob = jest.fn();
  try {
    await expect(deliverExport(FILE)).resolves.toBe(true);
    expect(link).toMatchObject({ href: 'blob:x', download: FILE.name });
    expect(link.click).toHaveBeenCalled();
    expect((g.URL as { revokeObjectURL: jest.Mock }).revokeObjectURL).toHaveBeenCalledWith('blob:x');
    expect(share).not.toHaveBeenCalled();
  } finally {
    Object.assign(g, saved);
  }
});
