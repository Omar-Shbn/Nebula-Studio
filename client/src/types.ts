// Mirrors backend/app/schemas.py. Keep the two in sync: when a schema changes
// on the backend, change it here too.

// --- Chat request ------------------------------------------------------------

export type Role = 'system' | 'user' | 'assistant' | 'tool'

export interface ChatMessage {
  role: Role
  content: string
}

export interface ChatRequest {
  provider: string
  model: string
  messages: ChatMessage[]
}

// --- Models list -------------------------------------------------------------

export interface ModelInfo {
  name: string
  provider: string
  size: number | null
  family: string | null
  parameter_size: string | null
  quantization: string | null
}

export interface ProviderStatus {
  name: string
  available: boolean
  error: string | null
}

export interface ModelsResponse {
  models: ModelInfo[]
  providers: ProviderStatus[]
}

// --- Errors ------------------------------------------------------------------

/** Every non-2xx response from the backend has this shape. */
export interface ErrorResponse {
  error: string
}

// --- Stream events (one JSON object per line of POST /api/chat) -------------

// Fields the backend leaves out (exclude_none) are optional here.
export interface ChatStats {
  prompt_tokens?: number
  output_tokens?: number
  total_ms?: number
  tokens_per_second?: number
}

export interface TokenEvent {
  type: 'token'
  content: string
}

export interface DoneEvent {
  type: 'done'
  stats: ChatStats
}

export interface ErrorEvent {
  type: 'error'
  message: string
}

/** Discriminated union on `type`, like StreamEvent in schemas.py. */
export type StreamEvent = TokenEvent | DoneEvent | ErrorEvent
