import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

export const ownerEmail = (
  (import.meta.env.VITE_OWNER_EMAIL as string | undefined) || 'dispatcher@techlogistics63.com'
).toLowerCase()


/** True when no Supabase project is configured: data lives in this browser only. */
export const isDemo = !url || !anon

export const supabase: SupabaseClient | null = isDemo
  ? null
  : createClient(url as string, anon as string, { auth: { persistSession: true, autoRefreshToken: true } })

export function requireClient(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  return supabase
}
