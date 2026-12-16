import type { EngineAdapter, EngineType } from './types';
import { AmisAdapter } from './AmisAdapter';
import { FluxAdapter } from './FluxAdapter';

let cachedEngine: EngineAdapter | null = null;

export function getEngineType(): EngineType {
  // flux-test in-page specs have no Node process — default to flux there.
  const raw = (globalThis as any).process?.env?.E2E_ENGINE;
  if (raw === 'flux') return 'flux';
  if (raw === 'amis') return 'amis';
  return 'flux';
}

export function createEngine(type?: EngineType): EngineAdapter {
  const resolvedType = type ?? getEngineType();
  switch (resolvedType) {
    case 'flux':
      return new FluxAdapter();
    case 'amis':
    default:
      return new AmisAdapter();
  }
}

export function getEngine(): EngineAdapter {
  if (!cachedEngine) {
    cachedEngine = createEngine();
  }
  return cachedEngine;
}

export function resetEngine(): void {
  cachedEngine = null;
}
