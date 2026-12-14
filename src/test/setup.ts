import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// jsdom kann kein WebGL: Die 3D-Szene wird in allen Tests durch Knöpfe ersetzt.
vi.mock('../components/floorplan/FloorPlanScene', () => import('./FloorPlanSceneMock'))

afterEach(() => cleanup())
