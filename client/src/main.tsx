import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Fonts are bundled with the app (no Google Fonts request), so it works offline.
import '@fontsource-variable/geologica'
import '@fontsource-variable/onest'
import '@fontsource-variable/jetbrains-mono'
import './index.css'

import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
