import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { ApiProvider } from '../context/ApiContext'
import { AuthProvider } from '../context/AuthContext'
import type { BookingApi } from '../services/api'
import { createMockApi } from '../services/mockApi'

export const TODAY = '2027-03-01'

export function renderApp(route = '/', api: BookingApi = createMockApi({ today: () => TODAY })) {
  const result = render(
    <ApiProvider api={api}>
      <AuthProvider>
        <MemoryRouter initialEntries={[route]}>
          <App today={TODAY} />
        </MemoryRouter>
      </AuthProvider>
    </ApiProvider>,
  )
  return { ...result, api }
}
