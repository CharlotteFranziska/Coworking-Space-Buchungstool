import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApi } from '../context/ApiContext'
import { useAuth } from '../context/AuthContext'
import { DEMO_ACCOUNTS } from '../lib/demo'

export function LoginPage() {
  const { signIn } = useAuth()
  const api = useApi()
  const navigate = useNavigate()
  const location = useLocation()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/'

  async function signInAs(demoEmail: string, demoPassword: string) {
    setError(null)
    try {
      await signIn(demoEmail, demoPassword)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler bei der Anmeldung.')
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      if (mode === 'login') {
        await signIn(email, password)
        navigate(from, { replace: true })
      } else {
        await api.signUp(email, password, fullName)
        setMessage('Registrierung erfolgreich. Bitte bestätige deine E-Mail-Adresse und melde dich dann an.')
        setMode('login')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler bei der Anmeldung.')
    }
  }

  return (
    <section className="narrow">
      <h1>{mode === 'login' ? 'Anmelden' : 'Registrieren'}</h1>
      {mode === 'login' && (
        <aside className="demo-login" aria-labelledby="demo-login-title">
          <h2 id="demo-login-title">Demo ausprobieren</h2>
          <p>Ohne Registrierung testen: als Kunde buchen oder als Admin den Verwaltungsbereich ansehen.</p>
          <div className="demo-login-buttons">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                className="button button-secondary"
                onClick={() => signInAs(account.email, account.password)}
              >
                Als {account.label} anmelden
              </button>
            ))}
          </div>
          <p className="demo-login-note">Demo-Daten werden jede Nacht zurückgesetzt. Es werden keine Mails verschickt.</p>
        </aside>
      )}
      <form className="form" onSubmit={handleSubmit}>
        {mode === 'register' && (
          <label>
            Name
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
          </label>
        )}
        <label>
          E-Mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Passwort
          <input
            type="password"
            value={password}
            minLength={8}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </label>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="button">
          {mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
        </button>
      </form>
      <button type="button" className="link-button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Noch kein Konto? Jetzt registrieren' : 'Schon registriert? Anmelden'}
      </button>
    </section>
  )
}
