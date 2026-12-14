import React from 'react'
import { createRoot } from 'react-dom/client'
import { AccountGate } from './Account'
import Studio from './studio/Studio'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AccountGate><Studio /></AccountGate>
  </React.StrictMode>
)
