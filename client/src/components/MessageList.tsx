import { useEffect, useRef } from 'react'

import type { UiMessage } from '../hooks/useChat'

interface MessageListProps {
  messages: UiMessage[]
  onNewChat: () => void
}

export default function MessageList({ messages, onNewChat }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null)

  // Keep the newest text in view while it streams in.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  const last = messages.at(-1)
  const finished = last?.role === 'assistant' && last.status !== 'streaming'

  return (
    <div className="messages">
      {messages.map((message) =>
        message.role === 'user' ? (
          <div key={message.id} className="user-message">
            {message.content}
          </div>
        ) : (
          <Reply key={message.id} message={message} />
        ),
      )}

      {finished && (
        <div className="reply-actions">
          <button type="button" className="secondary" onClick={onNewChat}>
            New chat
          </button>
        </div>
      )}
      <div ref={endRef} />
    </div>
  )
}

/** A reply: a status line, then the text. Replies are plain text, not bubbles. */
function Reply({ message }: { message: UiMessage }) {
  const generating = message.status === 'streaming'

  let status = message.model ?? ''
  if (generating) status = 'Generating'
  if (message.status === 'stopped') status = 'Stopped. The partial reply is kept.'

  return (
    <div className="reply" aria-live="polite">
      <div className={`reply-status${generating ? ' generating' : ''}`}>
        <svg className="spinner" width="22" height="22" viewBox="-11 -11 22 22" fill="none" stroke="currentColor" aria-hidden="true">
          <circle r="8" opacity=".4" strokeWidth="1.4" />
          <path d="M-6.9 -4 A8 8 0 1 0 5.7 5.7" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
        <span>{status}</span>
        {message.status === 'done' && message.stats?.tokens_per_second && (
          <span className="muted">· {message.stats.tokens_per_second} tok/s</span>
        )}
      </div>

      {message.content && <div className="reply-text">{message.content}</div>}

      {message.status === 'error' && (
        <div className="reply-error">
          <p className="card-title">The model stopped responding</p>
          <p className="muted">
            {message.content ? 'The text so far is kept.' : 'No reply came back.'} ({message.error})
          </p>
        </div>
      )}
    </div>
  )
}
