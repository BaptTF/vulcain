import React from 'react'
import { createRoot } from 'react-dom/client'
import Studio from './studio/Studio'

const Notes = React.lazy(() => import('./App'))

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {location.pathname === '/notes'
      ? <React.Suspense fallback={null}><Notes /></React.Suspense>
      : <Studio />}
  </React.StrictMode>
)
