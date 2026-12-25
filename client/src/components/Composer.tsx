import { useState, type KeyboardEvent, type ReactNode } from 'react'

interface ComposerProps {
  /** Resolves false if the send failed before the reply started. */
  onSend: (text: string) => Promise<boolean>
  onStop: () => void
  isStreaming: boolean
  disabled: boolean
  picker: ReactNode // the model picker, shown inside the box
}

export default function Composer({ onSend, onStop, isStreaming, disabled, picker }: ComposerProps) {
  // Controlled input: the text lives in state, and the textarea shows it.
  const [text, setText] = useState('')

  const canSend = !disabled && !isStreaming && text.trim().length > 0

  async function submit() {
    if (!canSend) return
    const sent = text
    setText('')
    const ok = await onSend(sent)
    // It failed before the reply started: put the message back, unless
    // something new was typed meanwhile.
    if (!ok) setText((current) => current || sent)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a new line. isComposing: don't send while
    // an input method (e.g. for Arabic or Japanese) is still building a word.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void submit()
    }
  }

  return (
    <div className={`composer${isStreaming ? ' generating' : ''}`}>
      <label htmlFor="message" className="visually-hidden">
        Message
      </label>
      <textarea
        id="message"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={disabled ? 'No model available' : 'Write a message'}
        rows={2}
        disabled={disabled}
        autoFocus
      />
      <div className="composer-bar">
        {picker}
        <span className="spacer" />
        {isStreaming ? (
          <button type="button" className="stop" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button type="button" className="primary" onClick={() => void submit()} disabled={!canSend}>
            Send
          </button>
        )}
      </div>
    </div>
  )
}
