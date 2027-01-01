import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { CurrencyProvider } from './context/CurrencyContext'
import { ProfileProvider } from './context/ProfileContext'
import { ToastProvider } from './components/Toast'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <CurrencyProvider>
        <ProfileProvider>
          <App />
        </ProfileProvider>
      </CurrencyProvider>
    </ToastProvider>
  </StrictMode>,
)
