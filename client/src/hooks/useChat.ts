// All chat logic in one place: the messages, sending, streaming and stopping.
// Components only call send/stop/clear and render `messages`.
// Phase 3 swaps the in-memory list for the database without changing callers.

import { useCallback, useEffect, useRef, useState } from 'react'

import { streamChat } from '../api'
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
    async (model: ModelInfo, text: string) => {
      const content = text.trim()
      if (!content || controllerRef.current) return // nothing to send, or already streaming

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

      update((list) => [
        ...list,
        userMessage,
        { id: assistantId, role: 'assistant', content: '', status: 'streaming', model: model.name },
      ])

      const controller = new AbortController()
      controllerRef.current = controller

      try {
        const stream = streamChat(
          { provider: model.provider, model: model.name, messages: history },
          controller.signal,
        )
        for await (const event of stream) {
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
      } catch (err) {
        if (isAbortError(err)) {
          patch(assistantId, { status: 'stopped' }) // Stop was pressed: keep the partial reply
        } else {
          const message = err instanceof Error ? err.message : 'Something went wrong.'
          patch(assistantId, { status: 'error', error: message })
        }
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
