import type { ModelInfo } from './types'

/** One string that identifies a model across providers (two providers can share a name). */
export function modelKey(model: ModelInfo): string {
  return `${model.provider}/${model.name}`
}

/** Bytes as a short size, like Ollama shows it: 5200000000 -> "5.2 GB". */
export function formatSize(bytes: number | null): string {
  if (!bytes || bytes < 1e6) return ''
  const gb = bytes / 1e9
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`
}
