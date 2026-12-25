import { useEffect, useRef, useState } from 'react'

import type { ModelInfo } from '../types'
import { formatSize, modelKey } from '../utils'

interface ModelPickerProps {
  models: ModelInfo[]
  selected: ModelInfo | null
  onSelect: (model: ModelInfo) => void
  onRefresh: () => void
  loading: boolean
  disabled: boolean
}

/** The model button in the message box, with its menu of installed models. */
export default function ModelPicker({
  models,
  selected,
  onSelect,
  onRefresh,
  loading,
  disabled,
}: ModelPickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // While the menu is open: Escape or a click outside closes it.
  useEffect(() => {
    if (!open) return
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    // Move keyboard focus into the menu, onto the current model.
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"], button')?.focus()
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const showProvider = new Set(models.map((m) => m.provider)).size > 1
  const label = loading ? 'Loading models…' : (selected?.name ?? 'No model')

  return (
    <div className="model-picker" ref={rootRef}>
      <button
        type="button"
        className="chip"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        disabled={disabled || loading || models.length === 0}
      >
        {label}
        <span aria-hidden="true" className="chevron">
          ▾
        </span>
      </button>

      {open && (
        <div className="menu" ref={menuRef} role="group" aria-label="Models">
          {models.map((m) => {
            const isCurrent = selected !== null && modelKey(m) === modelKey(selected)
            return (
              <button
                key={modelKey(m)}
                type="button"
                className="menu-item"
                aria-current={isCurrent}
                onClick={() => {
                  onSelect(m)
                  setOpen(false)
                }}
              >
                <span>
                  {m.name}
                  {showProvider && <span className="muted"> · {m.provider}</span>}
                </span>
                <span className="muted">{formatSize(m.size) || m.parameter_size}</span>
              </button>
            )
          })}
          <button
            type="button"
            className="menu-item menu-refresh"
            onClick={() => {
              onRefresh()
              setOpen(false)
            }}
          >
            Refresh the list
          </button>
        </div>
      )}
    </div>
  )
}
