// The only file that talks to the backend. Components and hooks call these
// functions and never use fetch directly.

import type { ChatRequest, ErrorResponse, ModelsResponse, StreamEvent } from './types'

/** A failed request, with the backend's {"error": "..."} message. */
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** GET /api/models: every model plus each provider's status. */
export async function listModels(): Promise<ModelsResponse> {
  const response = await fetch('/api/models')
  if (!response.ok) {
    throw await toApiError(response)
  }
  return (await response.json()) as ModelsResponse
}

/**
 * POST /api/chat: yields the reply's events as they arrive.
 *
 * Two steps, like the backend's open_chat:
 * 1. Until the first event, problems are thrown as ApiError (404 model not
 *    found, 400 unknown provider, 422 bad request, 502 provider down).
 * 2. After that, problems arrive as `error` events in the stream.
 *
 * Aborting `signal` (the Stop button) ends the request: the backend sees the
 * disconnect and stops the model. The loop then throws an AbortError.
 */
export async function* streamChat(
  request: ChatRequest,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent, void, undefined> {
  // --- Step 1: send the request and check the status --------------------------
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
  if (!response.ok) {
    throw await toApiError(response)
  }
  if (!response.body) {
    throw new ApiError('The server sent no reply.', response.status)
  }

  // --- Step 2: read the body as lines of JSON ---------------------------------
  const reader = response.body.getReader()
  // stream: true below keeps multi-byte characters (Arabic, emoji) intact when
  // their bytes are split across two chunks.
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? '' // the last piece may be an incomplete line

      for (const line of lines) {
        const event = parseLine(line)
        if (event) yield event
      }
    }

    // Whatever is left once the stream ends (normally nothing, since the
    // backend ends every line with "\n").
    buffer += decoder.decode()
    const event = parseLine(buffer)
    if (event) yield event
    finished = true
  } finally {
    // If the caller stopped looping early (break, or an error in their code),
    // cancel the body so the connection closes and the model stops.
    if (!finished) {
      await reader.cancel().catch(() => {})
    }
  }
}

// --- Helpers -----------------------------------------------------------------

function parseLine(line: string): StreamEvent | null {
  if (!line.trim()) return null // skip blank lines
  try {
    return JSON.parse(line) as StreamEvent
  } catch {
    throw new Error('The server sent a line that is not valid JSON.')
  }
}

/** Build an ApiError from an error response, using its {"error": "..."} body. */
async function toApiError(response: Response): Promise<ApiError> {
  let message = `Request failed with status ${response.status}.`
  try {
    const data = (await response.json()) as Partial<ErrorResponse>
    if (typeof data.error === 'string' && data.error) {
      message = data.error
    }
  } catch {
    // Not JSON (e.g. a proxy error page): keep the generic message.
  }
  return new ApiError(message, response.status)
}
