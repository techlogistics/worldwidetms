// TECH LOGISTICS63 — Access request sync through Firebase Firestore REST API.
// Used ONLY to carry sign-up access requests between devices (user -> owner).
// No loads, trucks, invoices or other TMS data go to Firebase.
// Config comes from VITE_FIREBASE_PROJECT_ID + VITE_FIREBASE_API_KEY, or from the
// owner's "Firebase connection" card in Admin & Users (saved in this browser).

const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() || ''
const envApiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() || ''

const CONFIG_KEY = 'tl63_firebase_config'

export interface FirebaseConfig {
  projectId: string
  apiKey: string
}

export function getFirebaseConfig(): FirebaseConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FirebaseConfig>
      if (parsed.projectId && parsed.apiKey) {
        return { projectId: String(parsed.projectId).trim(), apiKey: String(parsed.apiKey).trim() }
      }
    }
  } catch {
    /* ignore bad local value */
  }
  return { projectId: envProjectId, apiKey: envApiKey }
}

/** True when Firebase is configured. Only access_requests and otp_codes are used. */
export function isFirebaseApprovalEnabled(): boolean {
  const c = getFirebaseConfig()
  return !!(c.projectId && c.apiKey)
}

export function setFirebaseConfig(projectId: string, apiKey: string) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ projectId: projectId.trim(), apiKey: apiKey.trim() }))
}

export function clearFirebaseConfig() {
  localStorage.removeItem(CONFIG_KEY)
}

// Every Firestore request now needs a signed-in Firebase user. The app signs in
// anonymously (free, no user action) and sends the short-lived ID token.
const AUTH_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:signUp'

type AuthCache = { key: string; token: string; expiresAt: number }
let authCache: AuthCache | null = null
let authPending: { key: string; promise: Promise<{ token: string | null; error: string | null }> } | null = null

async function requestAnonymousToken(cfg: FirebaseConfig): Promise<{ token: string | null; error: string | null; expiresIn: number }> {
  try {
    const res = await fetch(`${AUTH_URL}?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true }),
    })
    const body = (await res.json().catch(() => ({}))) as {
      idToken?: string
      expiresIn?: string
      error?: { message?: string }
    }
    if (res.ok && body.idToken) {
      return { token: body.idToken, error: null, expiresIn: Number(body.expiresIn || '3600') || 3600 }
    }
    const code = body.error?.message || ''
    if (code.includes('OPERATION_NOT_ALLOWED') || code.includes('CONFIGURATION_NOT_FOUND') || code.includes('SIGNUP_METHOD_NOT_ALLOWED')) {
      return {
        token: null,
        error: 'Firebase sign-in is not on. In Firebase Console open Authentication, click Get started, open Sign-in method, enable Anonymous, then try again.',
        expiresIn: 0,
      }
    }
    return { token: null, error: `Firebase sign-in failed (${res.status}). ${code.slice(0, 90)}`, expiresIn: 0 }
  } catch {
    return { token: null, error: 'No internet connection, or this browser blocked Firebase sign-in.', expiresIn: 0 }
  }
}

/** Get (and cache) a short-lived token for the anonymous Firebase user. */
export async function getFirebaseAuthToken(
  cfg: FirebaseConfig = getFirebaseConfig(),
  force = false,
): Promise<{ token: string | null; error: string | null }> {
  if (!cfg.projectId || !cfg.apiKey) return { token: null, error: 'Firebase is not configured.' }
  const key = `${cfg.projectId}:${cfg.apiKey}`
  if (!force && authCache && authCache.key === key && authCache.expiresAt > Date.now() + 60000) {
    return { token: authCache.token, error: null }
  }
  if (!force && authPending && authPending.key === key) return authPending.promise
  if (force) authCache = null
  const promise = requestAnonymousToken(cfg).then((r) => {
    if (r.token) authCache = { key, token: r.token, expiresAt: Date.now() + r.expiresIn * 1000 }
    return { token: r.token, error: r.error }
  })
  authPending = { key, promise }
  const result = await promise
  if (authPending && authPending.promise === promise) authPending = null
  return result
}

/** Send a Firestore REST request with the Anonymous Auth token. Retries once on 401. */
async function authedFetch(url: string, init: RequestInit, cfg: FirebaseConfig): Promise<Response | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { token } = await getFirebaseAuthToken(cfg, attempt > 0)
    if (!token) return null
    const baseHeaders = (init.headers || {}) as Record<string, string>
    const res = await fetch(url, { ...init, headers: { ...baseHeaders, Authorization: `Bearer ${token}` } })
    if (res.status !== 401) return res
  }
  return null
}

export type RequestStatus = 'pending' | 'active' | 'blocked'

export interface AccessRequest {
  email: string
  name: string
  role: string
  status: RequestStatus
  created_at: string
}

type FsValue = { stringValue?: string }
type FsDoc = {
  name?: string
  fields?: Record<string, FsValue>
}

function baseUrl(cfg: FirebaseConfig) {
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/access_requests`
}

function docId(email: string) {
  return email.trim().toLowerCase()
}

function toDoc(r: AccessRequest): { fields: Record<string, FsValue> } {
  return {
    fields: {
      email: { stringValue: r.email },
      name: { stringValue: r.name },
      role: { stringValue: r.role },
      status: { stringValue: r.status },
      created_at: { stringValue: r.created_at },
    },
  }
}

function fromDoc(doc: FsDoc): AccessRequest | null {
  const f = doc.fields || {}
  const email = f.email?.stringValue || ''
  if (!email) return null
  const status = f.status?.stringValue
  return {
    email,
    name: f.name?.stringValue || email.split('@')[0],
    role: f.role?.stringValue || 'dispatcher',
    status: status === 'active' || status === 'blocked' ? status : 'pending',
    created_at: f.created_at?.stringValue || new Date().toISOString(),
  }
}

/** Read one request by email. Returns null when Firebase is off or the request does not exist. */
export async function fetchAccessRequest(email: string): Promise<AccessRequest | null> {
  if (!isFirebaseApprovalEnabled()) return null
  const cfg = getFirebaseConfig()
  try {
    const res = await authedFetch(`${baseUrl(cfg)}/${encodeURIComponent(docId(email))}?key=${cfg.apiKey}`, {}, cfg)
    if (!res || res.status === 404) return null
    if (!res.ok) return null
    return fromDoc((await res.json()) as FsDoc)
  } catch {
    return null
  }
}

/** Create or replace a request document. */
export async function saveAccessRequest(r: AccessRequest): Promise<boolean> {
  if (!isFirebaseApprovalEnabled()) return false
  const cfg = getFirebaseConfig()
  try {
    const res = await authedFetch(`${baseUrl(cfg)}/${encodeURIComponent(docId(r.email))}?key=${cfg.apiKey}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toDoc(r)),
    }, cfg)
    return !!res && res.ok
  } catch {
    return false
  }
}

/** Change only status and/or role on an existing request. */
export async function updateAccessRequest(
  email: string,
  patch: { status?: RequestStatus; role?: string },
): Promise<boolean> {
  if (!isFirebaseApprovalEnabled()) return false
  const cfg = getFirebaseConfig()
  const mask: string[] = []
  const fields: Record<string, FsValue> = {}
  if (patch.status) {
    mask.push('status')
    fields.status = { stringValue: patch.status }
  }
  if (patch.role) {
    mask.push('role')
    fields.role = { stringValue: patch.role }
  }
  if (!mask.length) return false
  const query = mask.map((m) => `updateMask.fieldPaths=${m}`).join('&')
  try {
    const res = await authedFetch(
      `${baseUrl(cfg)}/${encodeURIComponent(docId(email))}?key=${cfg.apiKey}&${query}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      },
      cfg,
    )
    return !!res && res.ok
  } catch {
    return false
  }
}

/** List all access requests. Used by the owner screen to see waiting users from any device. */
export async function listAccessRequests(): Promise<AccessRequest[]> {
  if (!isFirebaseApprovalEnabled()) return []
  const cfg = getFirebaseConfig()
  try {
    const res = await authedFetch(`${baseUrl(cfg)}?key=${cfg.apiKey}&pageSize=300`, {}, cfg)
    if (!res || !res.ok) return []
    const body = (await res.json()) as { documents?: FsDoc[] }
    const list: AccessRequest[] = []
    for (const d of body.documents || []) {
      const r = fromDoc(d)
      if (r) list.push(r)
    }
    return list
  } catch {
    return []
  }
}

export type OtpRecord = {
  email: string
  code_hash: string
  expires_at: string
  created_at: string
  attempts: number
  locked_until?: string
  verified?: boolean
}

function otpBaseUrl(cfg: FirebaseConfig) {
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/otp_codes`
}

function toOtpDoc(r: OtpRecord): { fields: Record<string, FsValue> } {
  return {
    fields: {
      email: { stringValue: r.email },
      code_hash: { stringValue: r.code_hash },
      expires_at: { stringValue: r.expires_at },
      created_at: { stringValue: r.created_at },
      attempts: { stringValue: String(r.attempts) },
      locked_until: { stringValue: r.locked_until || '' },
      verified: { stringValue: r.verified ? 'true' : 'false' },
    },
  }
}

function fromOtpDoc(doc: FsDoc): OtpRecord | null {
  const f = doc.fields || {}
  const email = f.email?.stringValue || ''
  if (!email) return null
  return {
    email,
    code_hash: f.code_hash?.stringValue || '',
    expires_at: f.expires_at?.stringValue || '',
    created_at: f.created_at?.stringValue || new Date().toISOString(),
    attempts: Number(f.attempts?.stringValue || '0'),
    locked_until: f.locked_until?.stringValue || '',
    verified: f.verified?.stringValue === 'true',
  }
}

export async function fetchOtpRecord(email: string): Promise<OtpRecord | null> {
  if (!isFirebaseApprovalEnabled()) return null
  const cfg = getFirebaseConfig()
  try {
    const res = await authedFetch(
      `${otpBaseUrl(cfg)}/${encodeURIComponent(docId(email))}?key=${cfg.apiKey}&t=${Date.now()}`,
      { cache: 'no-store' },
      cfg,
    )
    if (!res || res.status === 404) return null
    if (!res.ok) return null
    return fromOtpDoc((await res.json()) as FsDoc)
  } catch {
    return null
  }
}

export async function saveOtpRecord(r: OtpRecord): Promise<boolean> {
  if (!isFirebaseApprovalEnabled()) return false
  const cfg = getFirebaseConfig()
  try {
    const res = await authedFetch(`${otpBaseUrl(cfg)}/${encodeURIComponent(docId(r.email))}?key=${cfg.apiKey}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toOtpDoc(r)),
    }, cfg)
    return !!res && res.ok
  } catch {
    return false
  }
}

export async function deleteOtpRecord(email: string): Promise<boolean> {
  if (!isFirebaseApprovalEnabled()) return false
  const cfg = getFirebaseConfig()
  try {
    const res = await authedFetch(`${otpBaseUrl(cfg)}/${encodeURIComponent(docId(email))}?key=${cfg.apiKey}`, {
      method: 'DELETE',
    }, cfg)
    return !!res && (res.ok || res.status === 404)
  } catch {
    return false
  }
}

export async function testFirebaseConnection(
  projectId: string,
  apiKey: string,
): Promise<{ ok: boolean; message: string }> {
  const pid = projectId.trim()
  const key = apiKey.trim()
  if (!pid || !key) return { ok: false, message: 'Project ID and API key are both required.' }
  try {
    const cfg = { projectId: pid, apiKey: key }
    const auth = await getFirebaseAuthToken(cfg)
    if (!auth.token) return { ok: false, message: auth.error || 'Firebase sign-in failed.' }
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${pid}/databases/(default)/documents/access_requests?key=${key}&pageSize=1`,
      { headers: { Authorization: `Bearer ${auth.token}` } },
    )
    if (res.ok) return { ok: true, message: 'Connected. Access requests can be shared now.' }
    const text = await res.text()
    if (res.status === 403) {
      return {
        ok: false,
        message: 'Firestore refused the request. Check that Firestore is created, the Rules are published, and Anonymous sign-in is enabled in Authentication.',
      }
    }
    if (res.status === 400 || res.status === 404) {
      return {
        ok: false,
        message: 'Project or database not found. Check the Project ID and that Firestore Database is created.',
      }
    }
    return { ok: false, message: `Connection failed (${res.status}). ${text.slice(0, 120)}` }
  } catch {
    return { ok: false, message: 'No internet connection, or this browser blocked the request.' }
  }
}
