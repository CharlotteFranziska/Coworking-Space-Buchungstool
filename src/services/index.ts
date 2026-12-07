import { supabase } from '../lib/supabase'
import type { BookingApi } from './api'
import { createMockApi } from './mockApi'
import { createSupabaseApi } from './supabaseApi'

export const isDemoMode = supabase === null

/** Standard-API der App: Supabase, falls konfiguriert – sonst Demo-Daten im Browser. */
export const defaultApi: BookingApi = supabase ? createSupabaseApi(supabase) : createMockApi()
