import { useCallback, useEffect, useState } from 'react'

import { listModels } from './api'
import Composer from './components/Composer'
import MessageList from './components/MessageList'
import ModelPicker from './components/ModelPicker'
import StatusCard from './components/StatusCard'
import { useChat } from './hooks/useChat'
import type { ModelInfo, ModelsResponse, ProviderStatus } from './types'
import { modelKey } from './utils'

/** Either the models list or the reason it couldn't be loaded. */
type ModelsResult = { ok: true; data: ModelsResponse } | { ok: false; error: string }

async function fetchModels(): Promise<ModelsResult> {
  try {
    return { ok: true, data: await listModels() }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't load models." }
  }
}

/** A problem shown as a card above the message box. */
type Problem =
  | { kind: 'unreachable'; detail: string } // Ollama (or the backend) can't be reached
  | { kind: 'removed'; model: string } // the chosen model was deleted
  | { kind: 'other'; detail: string }

export default function App() {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [providers, setProviders] = useState<ProviderStatus[]>([])
  const [selected, setSelected] = useState<ModelInfo | null>(null)
  const [loadingModels, setLoadingModels] = useState(true)
  const [problem, setProblem] = useState<Problem | null>(null)

  const { messages, isStreaming, send, stop, clear } = useChat()

  /** Store a finished models request in state. */
  const applyModels = useCallback((result: ModelsResult) => {
    setLoadingModels(false)
    if (!result.ok) {
      setModels([])
      setProviders([])
      setSelected(null)
      setProblem({ kind: 'unreachable', detail: result.error })
      return
    }
    const { models, providers } = result.data
    setProblem((current) => (current?.kind === 'unreachable' ? null : current))
    setModels(models)
    setProviders(providers)
    // Keep the current choice if it still exists, otherwise pick the first model.
    setSelected((current) => {
      const stillThere = current && models.find((m) => modelKey(m) === modelKey(current))
      return stillThere ?? models[0] ?? null
    })
  }, [])

  // Load the models once when the page opens. `ignore` drops the result if the
  // component went away first (React's StrictMode does this once in development).
  useEffect(() => {
    let ignore = false
    void fetchModels().then((result) => {
      if (!ignore) applyModels(result)
    })
    return () => {
      ignore = true
    }
  }, [applyModels])

  // Try again / Refresh: show the loading state, then fetch again.
  function refreshModels() {
    setLoadingModels(true)
    void fetchModels().then(applyModels)
  }

  async function handleSend(text: string): Promise<boolean> {
    if (!selected) return false
    setProblem(null)
    const result = await send(selected, text)
    if (result.ok) return true

    if (result.status === 404) {
      // The model was deleted since the list loaded: refresh, then offer another.
      setProblem({ kind: 'removed', model: selected.name })
      refreshModels()
    } else if (result.status === 502 || result.status === null) {
      setProblem({ kind: 'unreachable', detail: result.error })
    } else {
      setProblem({ kind: 'other', detail: result.error })
    }
    return false
  }

  const empty = messages.length === 0
  const noModels = !loadingModels && !problem && models.length === 0
  const unavailable = providers.filter((p) => !p.available)
  const alternative = models.find((m) => problem?.kind === 'removed' && m.name !== problem.model)

  return (
    <div className="app">
      <main className="chat">
        <div className="scroll">
          {empty ? (
            <div className="empty">
              <h1>Ask anything. It stays on this machine.</h1>
            </div>
          ) : (
            <MessageList messages={messages} onNewChat={clear} />
          )}
        </div>

        <div className="bottom">
          {problem?.kind === 'unreachable' && (
            <StatusCard
              title="Can't reach Ollama"
              actions={
                <button type="button" className="primary" onClick={refreshModels}>
                  Try again
                </button>
              }
            >
              <p className="muted">Start the Ollama container, then try again. Your message is still in the box.</p>
              <pre>docker compose up -d ollama</pre>
            </StatusCard>
          )}

          {problem?.kind === 'removed' && (
            <StatusCard
              title={`${problem.model} is no longer installed`}
              actions={
                alternative && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setSelected(alternative)
                      setProblem(null)
                    }}
                  >
                    Continue with {alternative.name}
                  </button>
                )
              }
            >
              <p className="muted">Pick another model to carry on, or download it again.</p>
            </StatusCard>
          )}

          {problem?.kind === 'other' && <StatusCard title="That didn't work">{problem.detail}</StatusCard>}

          {noModels && (
            <StatusCard
              title="Download a model to start chatting"
              actions={
                <button type="button" className="primary" onClick={refreshModels}>
                  I've downloaded one
                </button>
              }
            >
              <p className="muted">Pull one into the Ollama container, then refresh.</p>
              <pre>docker compose exec ollama ollama pull qwen3:8b</pre>
            </StatusCard>
          )}

          {unavailable.length > 0 && models.length > 0 && (
            <p className="notice">
              {unavailable.map((p) => `${p.name} is unavailable: ${p.error}`).join(' · ')}
            </p>
          )}

          <Composer
            onSend={handleSend}
            onStop={stop}
            isStreaming={isStreaming}
            disabled={!selected}
            picker={
              <ModelPicker
                models={models}
                selected={selected}
                onSelect={setSelected}
                onRefresh={refreshModels}
                loading={loadingModels}
                disabled={isStreaming}
              />
            }
          />
        </div>
      </main>
    </div>
  )
}
