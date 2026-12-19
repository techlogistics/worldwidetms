// TECH LOGISTICS63 — Email approval Edge Function.
// POST /functions/v1/access-approval  { action: "notify" }  (signed-in pending user)
//   -> creates one-time token, emails owner with ALLOW / DO NOT ALLOW links.
// GET  /functions/v1/access-approval?token=...&action=allow|deny  (link clicked in Gmail)
//   -> validates token on the server, updates profiles, shows a confirmation page.
//
// Deploy with --no-verify-jwt so Gmail links can open the GET URL without a login token.
// The POST path verifies the user's Supabase JWT itself. Secrets stay on the server only.

import { createClient } from 'jsr:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

const OWNER_EMAIL = (Deno.env.get('OWNER_EMAIL') || 'dispatcher@techlogistics63.com').toLowerCase()
const APP_NAME = 'TECH LOGISTICS63'
const RESEND_API_KEY = (Deno.env.get('RESEND_API_KEY') || '').trim()
const MAIL_FROM = (Deno.env.get('MAIL_FROM') || 'TECH LOGISTICS63 <onboarding@resend.dev>').trim()
const APP_URL = (Deno.env.get('APP_URL') || '').trim()
const TOKEN_TTL_DAYS = Math.max(1, Number(Deno.env.get('TOKEN_TTL_DAYS') || '7'))

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  company_admin: 'Company Admin',
  dispatcher: 'Dispatcher',
  fleet_manager: 'Fleet Manager',
  accounting: 'Accounting Manager',
  driver: 'Driver',
  carrier_user: 'Carrier User',
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function newToken() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return toHex(bytes)
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return toHex(new Uint8Array(digest))
}

function serviceClient() {
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
}

// ------------------------------------------------------------------ email
function buildEmail(opts: {
  name: string
  email: string
  role: string
  createdAt: string
  allowUrl: string
  denyUrl: string
  expiresAt: string
}) {
  const name = escapeHtml(opts.name || '(no name)')
  const email = escapeHtml(opts.email)
  const roleLabel = escapeHtml(ROLE_LABELS[opts.role] || opts.role)
  const when = new Date(opts.createdAt).toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const subject = 'New User Access Request – TECH LOGISTICS'

  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#0b1220;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
  <div style="background:#0b1220;padding:18px 24px;color:#ffffff;">
    <div style="font-size:12px;letter-spacing:2px;color:#f59e0b;font-weight:700;">${APP_NAME} — TMS</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px;">New User Access Request</div>
  </div>
  <div style="padding:22px 24px;">
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tr><td style="padding:8px 0;color:#64748b;width:150px;">User Name</td><td style="padding:8px 0;font-weight:600;">${name}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;">User Gmail</td><td style="padding:8px 0;font-weight:600;">${email}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;">Signup Date &amp; Time</td><td style="padding:8px 0;">${escapeHtml(when)} (CT)</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;">Requested Role</td><td style="padding:8px 0;">${roleLabel}</td></tr>
    </table>
    <p style="margin:18px 0 6px;font-size:15px;font-weight:600;">Should this person be allowed to access TECH LOGISTICS?</p>
    <p style="margin:0 0 20px;font-size:12px;color:#64748b;">Click one button below. No login or admin panel is needed. Each link works only once.</p>
    <table role="presentation" style="width:100%;border-collapse:separate;border-spacing:8px 0;"><tr>
      <td style="width:50%;padding:0 4px 0 0;">
        <a href="${opts.allowUrl}" style="display:block;text-align:center;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 10px;border-radius:10px;">ALLOW</a>
      </td>
      <td style="width:50%;padding:0 0 0 4px;">
        <a href="${opts.denyUrl}" style="display:block;text-align:center;background:#dc2626;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 10px;border-radius:10px;">DO NOT ALLOW</a>
      </td>
    </tr></table>
    <p style="margin:20px 0 0;font-size:11px;color:#94a3b8;line-height:1.6;">
      Links expire on ${escapeHtml(opts.expiresAt)}. If a button does not open, copy the link:<br>
      ALLOW: ${escapeHtml(opts.allowUrl)}<br>
      DO NOT ALLOW: ${escapeHtml(opts.denyUrl)}
    </p>
  </div>
</div>
</body></html>`

  const text = [
    'New User Access Request – TECH LOGISTICS',
    '',
    `User Name: ${opts.name}`,
    `User Gmail: ${opts.email}`,
    `Signup Date & Time: ${when} (CT)`,
    `Requested Role: ${ROLE_LABELS[opts.role] || opts.role}`,
    '',
    'Should this person be allowed to access TECH LOGISTICS?',
    '',
    `ALLOW: ${opts.allowUrl}`,
    `DO NOT ALLOW: ${opts.denyUrl}`,
    '',
    `Each link works once and expires on ${opts.expiresAt}.`,
  ].join('\n')

  return { subject, html, text }
}

async function sendEmail(to: string, mail: { subject: string; html: string; text: string }, replyTo?: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: MAIL_FROM,
      to: [to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  })
  if (!res.ok) {
    console.error('Resend error', res.status, await res.text().catch(() => ''))
    return false
  }
  return true
}

// ------------------------------------------------------------------ POST notify
async function handleNotify(req: Request) {
  const authHeader = req.headers.get('Authorization') || ''
  const jwt = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
  if (!jwt) return json({ ok: false, error: 'not_signed_in' }, 401)

  // Verify the caller is a real signed-in Supabase user.
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser(jwt)
  const user = userData?.user
  if (userError || !user) return json({ ok: false, error: 'not_signed_in' }, 401)
  if (user.email?.toLowerCase() === OWNER_EMAIL) return json({ ok: true, sent: false, reason: 'owner' })

  const admin = serviceClient()

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, email, full_name, role, status, created_at')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.error('profile read error', profileError.message)
    return json({ ok: false, error: 'profile_read_failed' }, 500)
  }
  if (!profile) return json({ ok: false, error: 'profile_missing' }, 404)
  if (profile.status !== 'pending') return json({ ok: true, sent: false, reason: 'not_pending' })
  if (String(profile.email).toLowerCase() !== String(user.email || '').toLowerCase()) {
    return json({ ok: false, error: 'email_mismatch' }, 403)
  }

  if (!RESEND_API_KEY) {
    console.error('RESEND_API_KEY is not set in Edge Function secrets')
    return json({ ok: false, error: 'email_not_configured' }, 500)
  }

  // Old expired unused tokens are useless: remove them so a fresh one can be issued.
  await admin
    .from('access_approval_tokens')
    .delete()
    .eq('profile_id', profile.id)
    .is('used_at', null)
    .lt('expires_at', new Date().toISOString())

  // One active token per user: no duplicate emails for the same pending request.
  const { data: existing } = await admin
    .from('access_approval_tokens')
    .select('id, expires_at')
    .eq('profile_id', profile.id)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  if (existing) return json({ ok: true, sent: false, reason: 'already_sent' })

  const rawToken = newToken()
  const tokenHash = await sha256Hex(rawToken)
  const expiresAt = new Date(Date.now() + TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000)

  const { error: insertError } = await admin.from('access_approval_tokens').insert({
    profile_id: profile.id,
    token_hash: tokenHash,
    expires_at: expiresAt.toISOString(),
  })
  if (insertError) {
    // Unique index hit: another tab already created the token and sent the email.
    if ((insertError as { code?: string }).code === '23505') {
      return json({ ok: true, sent: false, reason: 'already_sent' })
    }
    console.error('token insert error', insertError.message)
    return json({ ok: false, error: 'token_create_failed' }, 500)
  }

  const fnUrl = `${SUPABASE_URL}/functions/v1/access-approval`
  const allowUrl = `${fnUrl}?token=${rawToken}&action=allow`
  const denyUrl = `${fnUrl}?token=${rawToken}&action=deny`

  const mail = buildEmail({
    name: profile.full_name || '',
    email: profile.email,
    role: profile.role || 'dispatcher',
    createdAt: profile.created_at || new Date().toISOString(),
    allowUrl,
    denyUrl,
    expiresAt: expiresAt.toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }) + ' (CT)',
  })

  const sent = await sendEmail(OWNER_EMAIL, mail, profile.email)
  if (!sent) {
    // Email failed: remove the token so the user can try again.
    await admin.from('access_approval_tokens').delete().eq('token_hash', tokenHash)
    return json({ ok: false, error: 'email_failed' }, 502)
  }

  return json({ ok: true, sent: true })
}

// ------------------------------------------------------------------ GET decide
function page(title: string, message: string, color: string) {
  const back = APP_URL
    ? `<p style="margin-top:18px;"><a href="${escapeHtml(APP_URL)}" style="color:#f59e0b;font-weight:600;">Open ${APP_NAME}</a></p>`
    : ''
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} – ${APP_NAME}</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070b13;color:#e2e8f0;font-family:Arial,Helvetica,sans-serif;padding:24px;">
<div style="max-width:460px;width:100%;background:#0b1220;border:1px solid #1e293b;border-radius:16px;padding:28px;text-align:center;">
  <div style="display:inline-block;width:54px;height:54px;line-height:54px;border-radius:50%;background:${color}22;color:${color};font-size:26px;font-weight:700;">&#10003;</div>
  <h1 style="font-size:20px;margin:16px 0 8px;color:#ffffff;">${escapeHtml(title)}</h1>
  <p style="font-size:14px;line-height:1.6;color:#94a3b8;margin:0;">${message}</p>
  ${back}
  <p style="margin-top:22px;font-size:11px;color:#475569;">${APP_NAME} — access approval</p>
</div>
</body></html>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}

async function handleDecision(url: URL) {
  const token = url.searchParams.get('token') || ''
  const action = (url.searchParams.get('action') || '').toLowerCase()

  if (!/^[a-f0-9]{64}$/.test(token) || !['allow', 'deny'].includes(action)) {
    return page('Invalid link', 'This approval link is not valid. Please use the buttons in the latest email.', '#ef4444')
  }

  const admin = serviceClient()
  const tokenHash = await sha256Hex(token)
  const { data, error } = await admin.rpc('decide_access_request', {
    p_token_hash: tokenHash,
    p_action: action,
  })

  if (error) {
    console.error('decide_access_request error', error.message)
    return page('Something went wrong', 'The request could not be processed. Open Admin &amp; Users in the app to Allow or Deny.', '#ef4444')
  }

  const result = (data || {}) as Record<string, unknown>
  if (result.ok === true) {
    const name = escapeHtml(String(result.name || 'The user'))
    const email = escapeHtml(String(result.email || ''))
    if (result.action === 'allow') {
      const role = escapeHtml(ROLE_LABELS[String(result.role || '')] || String(result.role || 'Dispatcher'))
      return page(
        'Access approved',
        `<strong style="color:#e2e8f0;">${name}</strong> (${email}) is now approved as <strong style="color:#e2e8f0;">${role}</strong>. Their waiting screen opens automatically on the app.`,
        '#16a34a',
      )
    }
    return page(
      'Access rejected',
      `<strong style="color:#e2e8f0;">${name}</strong> (${email}) has been blocked and cannot use ${APP_NAME}.`,
      '#ef4444',
    )
  }

  const reason = String(result.error || 'invalid')
  if (reason === 'used') {
    return page('Link already used', 'This approval link was already used. Each link works only once.', '#f59e0b')
  }
  if (reason === 'expired') {
    return page('Link expired', 'This approval link has expired. Open Admin &amp; Users in the app to Allow or Deny the user.', '#f59e0b')
  }
  if (reason === 'already_decided') {
    const name = escapeHtml(String(result.name || 'This user'))
    const state = String(result.status) === 'active' ? 'already approved' : 'already blocked'
    return page('Already decided', `${name} was ${state} earlier. No change was made.`, '#f59e0b')
  }
  if (reason === 'protected') {
    return page('Not allowed', 'The owner account is protected and cannot be changed from an email link.', '#ef4444')
  }
  return page('Invalid link', 'This approval link is not valid. Please use the buttons in the latest email.', '#ef4444')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    if (req.method === 'GET') return await handleDecision(new URL(req.url))
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}))
      if ((body as { action?: string }).action === 'notify') return await handleNotify(req)
      return json({ ok: false, error: 'unknown_action' }, 400)
    }
    return json({ ok: false, error: 'method_not_allowed' }, 405)
  } catch (err) {
    console.error('access-approval error', err)
    return json({ ok: false, error: 'server_error' }, 500)
  }
})
