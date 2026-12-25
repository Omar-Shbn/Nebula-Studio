import type { ReactNode } from 'react'

interface StatusCardProps {
  title: string
  children?: ReactNode // the explanation
  actions?: ReactNode // buttons
}

/** A card from the "Errors and empty states" design: a title, a line, actions. */
export default function StatusCard({ title, children, actions }: StatusCardProps) {
  return (
    <section className="card" role="status">
      <p className="card-title">{title}</p>
      {children}
      {actions && <div className="card-actions">{actions}</div>}
    </section>
  )
}
