import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Only the project URL and the anon/publishable key belong in the frontend.
 * Never put a service-role key in a VITE_ variable: Vite ships those to the browser.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url!, anonKey!)
  : null

export function db(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}
