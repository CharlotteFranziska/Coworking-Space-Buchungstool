import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { toIsoDate } from './lib/booking-rules'
import { ApiProvider } from './context/ApiContext'
import { AuthProvider } from './context/AuthContext'
import './index.css'
import { defaultApi, isDemoMode } from './services'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ApiProvider api={defaultApi}>
      <AuthProvider>
        <BrowserRouter>
          <App demoMode={isDemoMode} today={toIsoDate(new Date())} />
        </BrowserRouter>
      </AuthProvider>
    </ApiProvider>
  </StrictMode>,
)
