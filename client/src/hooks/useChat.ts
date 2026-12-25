// All chat logic in one place: the messages, sending, streaming and stopping.
// Components only call send/stop/clear and render `messages`.
// Phase 3 swaps the in-memory list for the database without changing callers.

import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError, streamChat } from '../api'
import type { ChatMessage, ChatStats, ModelInfo } from '../types'

export type MessageStatus = 'streaming' | 'done' | 'stopped' | 'error'

/** A message as the UI shows it (more than the backend's ChatMessage). */
export interface UiMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  status: MessageStatus
  model?: string // which model wrote it (assistant messages)
  error?: string // why it failed (status 'error')
  stats?: ChatStats // from the done event
}

/**
 * What happened to a send. `ok: false` means it failed before the reply
 * started: nothing was added to the conversation, so the caller can keep the
 * text in the message box and show what went wrong.
 */
export type SendResult = { ok: true } | { ok: false; error: string; status: number | null }

type Updater = (messages: UiMessage[]) => UiMessage[]
type Changes = Partial<UiMessage> | ((message: UiMessage) => Partial<UiMessage>)

export function useChat() {
  const [messages, setMessages] = useState<UiMessage[]>([])

  // The ref always holds the latest list. Tokens arrive many times a second,
  // and `send` must build the history from the current messages, not from the
  // snapshot of the render it was created in.
  const messagesRef = useRef<UiMessage[]>([])
  // The running request's controller, so Stop can abort it.
  const controllerRef = useRef<AbortController | null>(null)

  /** Change the list: compute it from the latest version, then re-render. */
  const update = useCallback((updater: Updater) => {
    messagesRef.current = updater(messagesRef.current)
    setMessages(messagesRef.current)
  }, [])

  /** Change one message, always returning new objects (never mutating). */
  const patch = useCallback(
    (id: string, changes: Changes) =>
      update((list) =>
        list.map((m) =>
          m.id === id ? { ...m, ...(typeof changes === 'function' ? changes(m) : changes) } : m,
        ),
      ),
    [update],
  )

  const send = useCallback(
    async (model: ModelInfo, text: string): Promise<SendResult> => {
      const content = text.trim()
      if (!content) return { ok: false, error: 'Write a message first.', status: null }
      if (controllerRef.current) return { ok: false, error: 'A reply is still running.', status: null }

      const userMessage: UiMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content,
        status: 'done',
      }
      const assistantId = crypto.randomUUID()

      // What the model sees: everything so far, minus failed or empty replies.
      const history: ChatMessage[] = [...messagesRef.current, userMessage]
        .filter((m) => m.status !== 'error' && m.content)
        .map(({ role, content }) => ({ role, content }))

      // Show both right away, so "Generating" appears at once.
      update((list) => [
        ...list,
        userMessage,
        { id: assistantId, role: 'assistant', content: '', status: 'streaming', model: model.name },
      ])

      const controller = new AbortController()
      controllerRef.current = controller
      let started = false // true once the first event arrives

      try {
        const stream = streamChat(
          { provider: model.provider, model: model.name, messages: history },
          controller.signal,
        )
        for await (const event of stream) {
          started = true
          if (event.type === 'token') {
            patch(assistantId, (m) => ({ content: m.content + event.content }))
          } else if (event.type === 'done') {
            patch(assistantId, { status: 'done', stats: event.stats })
          } else {
            patch(assistantId, { status: 'error', error: event.message })
          }
        }
        // The stream closed without a done or error event.
        if (messagesRef.current.find((m) => m.id === assistantId)?.status === 'streaming') {
          patch(assistantId, { status: 'error', error: 'The reply ended unexpectedly.' })
        }
        return { ok: true }
      } catch (err) {
        if (isAbortError(err)) {
          patch(assistantId, { status: 'stopped' }) // Stop was pressed: keep the partial reply
          return { ok: true }
        }
        const message = err instanceof Error ? err.message : 'Something went wrong.'
        if (!started) {
          // Failed before the reply started (Ollama down, model missing...):
          // take both messages back out, so the text can stay in the box.
          update((list) => list.filter((m) => m.id !== userMessage.id && m.id !== assistantId))
          return { ok: false, error: message, status: err instanceof ApiError ? err.status : null }
        }
        patch(assistantId, { status: 'error', error: message })
        return { ok: true }
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null
      }
    },
    [update, patch],
  )

  const stop = useCallback(() => {
    controllerRef.current?.abort()
  }, [])

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    update(() => [])
  }, [update])

  // If the component using the hook disappears, don't leave a reply running.
  useEffect(() => () => controllerRef.current?.abort(), [])

  // Derived, not stored: streaming means the last message is still streaming.
  const isStreaming = messages.at(-1)?.status === 'streaming'

  return { messages, isStreaming, send, stop, clear }
}

function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError'
}
