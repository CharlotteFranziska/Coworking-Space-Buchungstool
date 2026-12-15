import type { ReactNode } from 'react'
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context'
import { AdminPage } from './pages/AdminPage'
import { BookingPage } from './pages/BookingPage'
import { LoginPage } from './pages/LoginPage'
import { MyBookingsPage } from './pages/MyBookingsPage'
import { SpacesPage } from './pages/SpacesPage'

interface Props {
  demoMode?: boolean
  /** Heutiges Datum (YYYY-MM-DD); in Tests fest vorgegeben. */
  today: string
}

export default function App({ demoMode = false, today }: Props) {
  return (
    <Routes>
      <Route element={<Layout demoMode={demoMode} />}>
        <Route index element={<SpacesPage today={today} />} />
        <Route path="login" element={<LoginPage />} />
        <Route
          path="buchen/:spaceId"
          element={
            <RequireAuth>
              <BookingPage today={today} />
            </RequireAuth>
          }
        />
        <Route
          path="meine-buchungen"
          element={
            <RequireAuth>
              <MyBookingsPage today={today} />
            </RequireAuth>
          }
        />
        <Route
          path="admin"
          element={
            <RequireAuth admin>
              <AdminPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<p>Seite nicht gefunden.</p>} />
      </Route>
    </Routes>
  )
}

/** Kopfzeile mit Navigation, darunter die jeweilige Seite. */
function Layout({ demoMode = false }: { demoMode?: boolean }) {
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

/** Leitet nicht angemeldete Nutzer zum Login; mit `admin` nur für Admins. */
function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <p>Lädt …</p>
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (admin && user.role !== 'ADMIN') return <p role="alert">Kein Zugriff auf den Admin-Bereich.</p>
  return <>{children}</>
}
