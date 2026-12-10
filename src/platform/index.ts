import type { PlatformAdapter } from './adapter';
import { TauriPlatformAdapter } from './tauriAdapter';
import { webPlatformAdapter } from './webAdapter';

export * from './adapter';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let cachedAdapter: PlatformAdapter | null = null;

export function createPlatformAdapter(): PlatformAdapter {
  if (cachedAdapter) {
    return cachedAdapter;
  }
  cachedAdapter = isTauriRuntime()
    ? new TauriPlatformAdapter()
    : webPlatformAdapter;
  return cachedAdapter;
}

export const platformAdapter: PlatformAdapter = createPlatformAdapter();
