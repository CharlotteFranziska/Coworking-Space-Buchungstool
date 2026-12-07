import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { RequireAuth } from './components/RequireAuth'
import { AdminPage } from './pages/admin/AdminPage'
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
