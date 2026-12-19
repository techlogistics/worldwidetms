import { ownerEmail, supabase } from './supabase'

/**
 * Live Mode: ask the Supabase Edge Function "access-approval" to email the owner.
 * The function creates a one-time token and sends ALLOW / DO NOT ALLOW links to the owner Gmail.
 * Without a server connection this returns an error and the caller offers "Open mail app instead".
 */
export interface NotifyResult {
  ok: boolean
  sent: boolean
  already?: boolean
  error?: string
}

export async function sendAccessRequestEmail(): Promise<NotifyResult> {
  if (!supabase) return { ok: false, sent: false, error: 'local_mode' }
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData.session?.access_token
    if (!token) return { ok: false, sent: false, error: 'not_signed_in' }

    const { data, error } = await supabase.functions.invoke('access-approval', {
      body: { action: 'notify' },
      headers: { Authorization: `Bearer ${token}` },
    })

    if (error) {
      let detail = error.message
      try {
        const ctx = (error as { context?: Response }).context
        if (ctx) {
          const payload = (await ctx.json()) as { error?: string }
          if (payload?.error) detail = payload.error
        }
      } catch {
        /* keep the original message */
      }
      return { ok: false, sent: false, error: detail }
    }

    const result = (data || {}) as { ok?: boolean; sent?: boolean; reason?: string; error?: string }
    if (result.ok) {
      return { ok: true, sent: !!result.sent, already: result.reason === 'already_sent' || result.reason === 'not_pending' }
    }
    return { ok: false, sent: false, error: result.error || 'notify_failed' }
  } catch (err) {
    return { ok: false, sent: false, error: err instanceof Error ? err.message : 'network_error' }
  }
}

/** Fallback: open the user's own mail app with the request already written to the owner. */
export function openOwnerMail(name: string, email: string, wanted?: string) {
  const subject = encodeURIComponent(`TECH LOGISTICS63 TMS — access request from ${name} (${email})`)
  const body = encodeURIComponent(
    [
      `${name} (${email}) wants access to the TECH LOGISTICS63 TMS app.`,
      '',
      `Access asked: ${wanted || 'Not selected yet'}`,
      '',
      'Open Admin & Users in the app to Allow or Deny this request.',
      'This email is only a notice. Allow or Deny inside Admin & Users in the app.',
    ].join('\n'),
  )
  window.location.href = `mailto:${ownerEmail}?subject=${subject}&body=${body}`
}
