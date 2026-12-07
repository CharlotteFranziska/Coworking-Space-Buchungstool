import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export function Layout({ demoMode = false }: { demoMode?: boolean }) {
  const { user, signOut } = useAuth()

  return (
    <div className="app">
      <header className="header">
        <NavLink to="/" className="brand">
          Coworking Space
        </NavLink>
        <nav className="nav" aria-label="Hauptnavigation">
          <NavLink to="/" end>
            Plätze
          </NavLink>
          {user && <NavLink to="/meine-buchungen">Meine Buchungen</NavLink>}
          {user?.role === 'ADMIN' && <NavLink to="/admin">Admin</NavLink>}
          {user ? (
            <button type="button" className="link-button" onClick={() => void signOut()}>
              Abmelden
            </button>
          ) : (
            <NavLink to="/login">Anmelden</NavLink>
          )}
        </nav>
      </header>
      {demoMode && (
        <p className="demo-banner" role="note">
          Demo-Modus: Es ist noch keine Supabase-Verbindung konfiguriert. Daten werden nur im Browser gehalten.
        </p>
      )}
      <main className="main">
        <Outlet />
      </main>
    </div>
  )
}
