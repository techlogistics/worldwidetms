import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isDemo, ownerEmail, supabase } from './supabase'
import type { DataShape, Profile, Role, TableName } from './types'
import { clearUserFiles } from './fileStore'
import { fetchAccessRequest, isFirebaseApprovalEnabled, listAccessRequests, saveAccessRequest, updateAccessRequest, fetchOtpRecord, saveOtpRecord, deleteOtpRecord, type OtpRecord } from './requests'
import { sendOtpEmail, isEmailOtpEnabled } from './email'

const TABLES: TableName[] = [
  'companies',
  'profiles',
  'carriers',
  'trucks',
  'drivers',
  'loads',
  'brokers',
  'documents',
  'invoices',
  'expenses',
  'leads',
  'activity',
  'notifications',
]

const DEMO_DB_PREFIX = 'tl63_user_db_v2:'
const ACCOUNTS_KEY = 'tl63_accounts_v1'
const SESSION_KEY = 'tl63_session_v1'
const DEMO_COMPANY = 'demo-company'
const OWNER = ownerEmail

/** The session is kept per browser tab, so two people can sign in on one computer without kicking each other out. */
function readSession(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function writeSession(email: string) {
  try {
    sessionStorage.setItem(SESSION_KEY, email)
    localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

/** One local account record, kept in this browser only. */
export interface DemoAccount {
  email: string
  name: string
  pass_hash: string
  role: Role
  status: 'pending' | 'active' | 'blocked'
  carrier_ids: string[]
  created_at: string
}

async function hashPasswordLegacy(email: string, password: string): Promise<string> {
  const text = email + '::' + password
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
    }
  } catch {
    /* fall through to the simple hash */
  }
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
  return 'local-' + h.toString(16)
}

async function hashPassword(email: string, password: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const salt = crypto.getRandomValues(new Uint8Array(16))
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        key,
        256,
      )
      const hash = btoa(String.fromCharCode(...new Uint8Array(bits)))
      const saltB64 = btoa(String.fromCharCode(...salt))
      return `pbkdf2$100000$${saltB64}$${hash}`
    }
  } catch {
    /* fall through to legacy hash */
  }
  return hashPasswordLegacy(email, password)
}

async function verifyPassword(email: string, password: string, stored: string): Promise<boolean> {
  if (stored.startsWith('pbkdf2$')) {
    try {
      const parts = stored.split('$')
      const iterations = Number(parts[1])
      const salt = Uint8Array.from(atob(parts[2]), (c) => c.charCodeAt(0))
      const expected = parts[3]
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        key,
        256,
      )
      const hash = btoa(String.fromCharCode(...new Uint8Array(bits)))
      return hash === expected
    } catch {
      return false
    }
  }
  const legacy = await hashPasswordLegacy(email, password)
  return legacy === stored
}

function generateOtpCode(): string {
  const arr = new Uint32Array(1)
  crypto.getRandomValues(arr)
  return String(arr[0] % 1000000).padStart(6, '0')
}

const OTP_HASH_ITERATIONS = 200000

function otpBytesToB64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function otpB64ToBytes(b64: string) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

/** Slow, salted hash so a copied OTP record does not give the 6-digit code. */
async function hashOtpCode(email: string, code: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(email + '::' + code.trim()), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: OTP_HASH_ITERATIONS, hash: 'SHA-256' }, key, 256)
  return `pbkdf2$${OTP_HASH_ITERATIONS}$${otpBytesToB64(salt)}$${otpBytesToB64(new Uint8Array(bits))}`
}

async function verifyOtpHash(email: string, code: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length === 4 && parts[0] === 'pbkdf2') {
    try {
      const iterations = Number(parts[1])
      const salt = otpB64ToBytes(parts[2])
      const expected = parts[3]
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(email + '::' + code.trim()), 'PBKDF2', false, ['deriveBits'])
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256)
      return otpBytesToB64(new Uint8Array(bits)) === expected
    } catch {
      return false
    }
  }
  // Older records used a plain SHA-256 hash.
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email + '::' + code.trim()))
  const legacy = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
  return legacy === stored
}

const OTP_MAX_WRONG = 3
const OTP_LOCK_MS = 30 * 60 * 1000
const OTP_TTL_MS = 10 * 60 * 1000
const OTP_PREV_SUFFIX = '.prev'

/** A resent code used to overwrite the old one, so the earlier email stopped working. */
function prevOtpKey(mail: string) {
  return mail + OTP_PREV_SUFFIX
}

/** Remove spaces and hidden characters people copy with an email code. */
function normalizeOtpCode(code: string): string {
  return String(code || '').replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, '').trim()
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

async function loadOtpRecord(mail: string): Promise<OtpRecord | null> {
  if (isFirebaseApprovalEnabled()) return fetchOtpRecord(mail)
  try {
    const raw = localStorage.getItem('tl63_otp_' + mail)
    return raw ? (JSON.parse(raw) as OtpRecord) : null
  } catch {
    return null
  }
}

async function storeOtpRecord(rec: OtpRecord): Promise<boolean> {
  if (isFirebaseApprovalEnabled()) {
    return saveOtpRecord(rec)
  }
  try {
    localStorage.setItem('tl63_otp_' + rec.email, JSON.stringify(rec))
    return true
  } catch {
    return false
  }
}

async function removeStoredOtp(key: string): Promise<void> {
  if (isFirebaseApprovalEnabled()) {
    await deleteOtpRecord(key)
    return
  }
  try {
    localStorage.removeItem('tl63_otp_' + key)
  } catch {
    /* ignore */
  }
}

/** Remove the current code and the previous code for this email. */
async function removeOtpRecord(mail: string): Promise<void> {
  await Promise.all([removeStoredOtp(mail), removeStoredOtp(prevOtpKey(mail))])
}

/** Keep the last unexpired code valid while a new code is sent. */
async function keepPreviousOtp(mail: string, rec: OtpRecord | null): Promise<void> {
  const key = prevOtpKey(mail)
  if (
    !rec ||
    !rec.code_hash ||
    rec.verified ||
    rec.locked_until ||
    new Date(rec.expires_at).getTime() <= Date.now() ||
    key.length > 254
  ) {
    await removeStoredOtp(key)
    return
  }
  await storeOtpRecord({ ...rec, email: key, attempts: 0, locked_until: '', verified: false })
}

function lockMinutesLeft(rec: OtpRecord): number {
  if (!rec.locked_until) return 0
  const left = new Date(rec.locked_until).getTime() - Date.now()
  return left > 0 ? Math.ceil(left / 60000) : 0
}

async function makeOtpRecord(mail: string): Promise<{ rec: OtpRecord; code: string }> {
  const code = generateOtpCode()
  const now = new Date()
  const rec: OtpRecord = {
    email: mail,
    code_hash: await hashOtpCode(mail, code),
    expires_at: new Date(now.getTime() + OTP_TTL_MS).toISOString(),
    created_at: now.toISOString(),
    attempts: 0,
    locked_until: '',
    verified: false,
  }
  return { rec, code }
}

/** Save the code and send it with EmailJS. A send failure removes the code. */
async function sendOrFail(mail: string, rec: OtpRecord, code: string): Promise<string | null> {
  if (!isEmailOtpEnabled()) {
    return 'Email OTP is not set up. The owner must add EmailJS keys (Service ID, Template ID, Public Key) in Admin & Users or .env, then reload.'
  }
  const saved = await storeOtpRecord(rec)
  if (!saved) {
    return 'Could not save the code in Firebase. Check that the new Firestore Rules are published and Anonymous sign-in is enabled in Firebase Authentication.'
  }
  // Read the record back first. Never email a code that is not the saved one.
  const check = await loadOtpRecord(mail)
  if (!check || check.code_hash !== rec.code_hash) {
    return 'Could not confirm the code in Firebase. Check your internet connection and try again.'
  }
  const sendRes = await sendOtpEmail(mail, code)
  if (!sendRes.ok) {
    await removeOtpRecord(mail)
    return sendRes.message
  }
  return null
}

/** Check a code. Three wrong codes lock that email for 30 minutes. */
async function verifyOtpCode(mail: string, rawCode: string): Promise<{ error: string | null; rec: OtpRecord | null }> {
  const code = normalizeOtpCode(rawCode)
  if (!/^\d{6}$/.test(code)) {
    return { error: 'Enter the 6-digit code from your email.', rec: null }
  }
  const rec = await loadOtpRecord(mail)
  if (!rec) return { error: 'No code was sent. Request a new code.', rec: null }
  const left = lockMinutesLeft(rec)
  if (left > 0) {
    return { error: `Too many wrong codes. Try again in ${left} minute${left === 1 ? '' : 's'}.`, rec: null }
  }
  if (rec.locked_until) {
    rec.attempts = 0
    rec.locked_until = ''
  }
  if (new Date(rec.expires_at).getTime() < Date.now()) {
    return { error: 'Code expired. Request a new code.', rec: null }
  }
  let ok = await verifyOtpHash(mail, code, rec.code_hash)
  // A resent code keeps the old code valid until the old code's own expiry.
  if (!ok) {
    const prev = await loadOtpRecord(prevOtpKey(mail))
    if (
      prev &&
      prev.code_hash &&
      new Date(prev.expires_at).getTime() >= Date.now() &&
      lockMinutesLeft(prev) === 0 &&
      (await verifyOtpHash(mail, code, prev.code_hash))
    ) {
      ok = true
    }
  }
  if (!ok) {
    rec.attempts = (rec.attempts || 0) + 1
    if (rec.attempts >= OTP_MAX_WRONG) {
      rec.locked_until = new Date(Date.now() + OTP_LOCK_MS).toISOString()
      await storeOtpRecord(rec)
      return { error: 'Too many wrong codes. Verification is locked for 30 minutes for this email.', rec: null }
    }
    await storeOtpRecord(rec)
    const remaining = OTP_MAX_WRONG - rec.attempts
    return { error: `Wrong code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`, rec: null }
  }
  return { error: null, rec }
}

function readAccounts(): DemoAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as DemoAccount[]
    }
  } catch {
    /* ignore a broken store */
  }
  return []
}

function writeAccounts(list: DemoAccount[]) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list))
  } catch {
    /* ignore quota */
  }
}

function accountToProfile(a: DemoAccount): Profile {
  // The owner account is always active Super Admin. No stored value can demote or block it.
  const isOwnerAcc = a.email.toLowerCase() === OWNER
  return {
    id: a.email,
    email: a.email,
    full_name: a.name,
    role: isOwnerAcc ? 'super_admin' : a.role,
    company_id: DEMO_COMPANY,
    status: isOwnerAcc ? 'active' : a.status,
    carrier_ids: a.carrier_ids || [],
    created_at: a.created_at,
  }
}

/** Each user has a separate storage key: one user's data never mixes with another's. */
export function demoUserKey(email: string) {
  return DEMO_DB_PREFIX + email.toLowerCase()
}

const emptyData = (): DataShape =>
  TABLES.reduce((acc, t) => ({ ...acc, [t]: [] }), {} as DataShape)

const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now()

function loadDemoData(email: string | null): DataShape {
  if (!email) return emptyData()
  const key = demoUserKey(email)
  let d: DataShape | null = null
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw) as DataShape
      if (parsed && parsed.loads) d = { ...emptyData(), ...parsed }
    }
  } catch {
    /* ignore a broken store */
  }
  if (!d) d = emptyData()
  // Without a server the profiles list is the local accounts list, so the owner can approve users.
  d.profiles = readAccounts().map(accountToProfile)
  try {
    localStorage.setItem(key, JSON.stringify(d))
  } catch {
    /* ignore quota */
  }
  return d
}

function bootDemo(): { profile: Profile | null; data: DataShape } {
  const email = readSession()
  const a = email ? readAccounts().find((x) => x.email === email) : undefined
  if (!a) return { profile: null, data: emptyData() }
  return { profile: accountToProfile(a), data: loadDemoData(a.email) }
}

interface StoreValue {
  demo: boolean
  session: Session | null
  profile: Profile | null
  authReady: boolean
  loading: boolean
  error: string | null
  data: DataShape
  isAdmin: boolean
  resetDemo: () => void
  clearSample: () => void
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (name: string, email: string, password: string, requestedRole?: Role) => Promise<string | null>
  requestLoginOtp: (email: string) => Promise<string | null>
  completeLoginWithOtp: (email: string, code: string) => Promise<string | null>
  requestSignupOtp: (name: string, email: string, requestedRole?: Role) => Promise<string | null>
  verifySignupOtp: (email: string, code: string) => Promise<string | null>
  completeSignupWithOtp: (email: string, name: string, password: string, requestedRole?: Role) => Promise<string | null>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<string | null>
  requestResetOtp: (email: string) => Promise<string | null>
  completeResetWithOtp: (email: string, code: string, newPassword: string) => Promise<string | null>
  refresh: (silent?: boolean) => Promise<void>
  save: <T extends TableName>(table: T, row: Partial<DataShape[T][number]> & { id?: string }) => Promise<string | null>
  remove: (table: TableName, id: string) => Promise<string | null>
  log: (action: string, entity: string, entityId: string | null, detail: string) => void
  can: (area: string) => boolean
}

const Ctx = createContext<StoreValue | null>(null)

const WRITE_ROLES: Record<string, Role[]> = {
  carriers: ['super_admin'],
  trucks: ['super_admin', 'fleet_manager', 'dispatcher'],
  drivers: ['super_admin', 'fleet_manager'],
  loads: ['super_admin', 'dispatcher', 'fleet_manager'],
  brokers: ['super_admin', 'dispatcher'],
  documents: ['super_admin', 'dispatcher', 'fleet_manager', 'accounting'],
  invoices: ['super_admin', 'accounting'],
  expenses: ['super_admin', 'accounting', 'fleet_manager'],
  leads: ['super_admin', 'dispatcher'],
  admin: ['super_admin'],
  profiles: ['super_admin'],
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [boot] = useState(() => (isDemo ? bootDemo() : null))
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(boot ? boot.profile : null)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<DataShape>(() => (boot ? boot.data : emptyData()))
  const errorLogged = useRef(false)
  const emailRef = useRef<string | null>(boot?.profile?.email ?? null)
  const dataRef = useRef<DataShape>(boot ? boot.data : emptyData())
  const otpInFlight = useRef<Set<string>>(new Set())

  /** Local mode: one atomic write. Uses the latest data ref, so back-to-back saves never overwrite each other. */
  const persistDemo = useCallback((next: DataShape): string | null => {
    dataRef.current = next
    setData(next)
    const email = emailRef.current
    if (!email) return null
    try {
      localStorage.setItem(demoUserKey(email), JSON.stringify(next))
      return null
    } catch {
      return 'Device storage is full. Save a backup, then remove old records or files.'
    }
  }, [])

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return
    const { data: p, error: e } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (e) {
      setError(e.message)
      return
    }
    setProfile(p ? ({ ...p, carrier_ids: p.carrier_ids ?? [] } as Profile) : null)
  }, [])

  const refresh = useCallback(async (silent = false) => {
    if (!supabase || !session) return
    if (!silent) setLoading(true)
    const next = emptyData()
    for (const t of TABLES) {
      const { data: rows, error: e } = await supabase.from(t).select('*')
      if (e) {
        if (!errorLogged.current) {
          setError(`Could not read "${t}": ${e.message}. Run supabase/schema.sql in your project.`)
          errorLogged.current = true
        }
        continue
      }
      ;(next as unknown as Record<string, unknown[]>)[t] = (rows ?? []) as unknown[]
    }
    setData(next)
    if (!silent) setLoading(false)
  }, [session])

  useEffect(() => {
    if (isDemo) {
      setAuthReady(true)
      return
    }
    if (!supabase) return
    supabase.auth.getSession().then(({ data: s }) => {
      setSession(s.session)
      if (s.session?.user) loadProfile(s.session.user.id).finally(() => setAuthReady(true))
      else setAuthReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      if (s?.user) void loadProfile(s.user.id)
      else setProfile(null)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  useEffect(() => {
    if (session) void refresh()
  }, [session, refresh])

  // Live Mode: keep the profile and data fresh without a reload.
  // New access requests appear for the owner, and an Allow click unlocks the waiting user by itself.
  useEffect(() => {
    if (isDemo || !supabase || !session) return
    let busy = false
    const tick = async () => {
      if (busy) return
      busy = true
      try {
        await loadProfile(session.user.id)
        await refresh(true)
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(() => void tick(), 5000)
    return () => window.clearInterval(timer)
  }, [session, loadProfile, refresh])

  const signIn = useCallback(async (email: string, password: string) => {
    const mail = email.trim().toLowerCase()
    if (isDemo) {
      const accounts = readAccounts()
      const a = accounts.find((x) => x.email === mail)
      if (!a) {
        const remote = isFirebaseApprovalEnabled() ? await fetchAccessRequest(mail) : null
        if (remote) return 'No password is set on this device. Use "Forgot password" to set one.'
        return 'No account found for this email. Use "Request access" to create one.'
      }
      if (!a.pass_hash) return 'No password is set for this account. Use "Forgot password" to set one.'
      const ok = await verifyPassword(mail, password, a.pass_hash)
      if (!ok) return 'Wrong password.'
      // Upgrade legacy hash to PBKDF2 on successful login.
      if (!a.pass_hash.startsWith('pbkdf2$')) {
        const upgraded = await hashPassword(mail, password)
        const updated = { ...a, pass_hash: upgraded }
        writeAccounts(accounts.map((x) => (x.email === mail ? updated : x)))
      }
      writeSession(a.email)
      emailRef.current = a.email
      setProfile(accountToProfile(a))
      const own = loadDemoData(a.email)
      dataRef.current = own
      setData(own)
      return null
    }
    if (!supabase) return 'Supabase is not configured.'
    const { error: e } = await supabase.auth.signInWithPassword({ email: mail, password })
    return e ? e.message : null
  }, [])

  const signUp = useCallback(async (name: string, email: string, password: string, requestedRole?: Role) => {
    const mail = email.trim().toLowerCase()
    const allowedRequested: Role[] = ['dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user']
    const askedRole: Role = requestedRole && allowedRequested.includes(requestedRole) ? requestedRole : 'dispatcher'
    if (isDemo) {
      const accounts = readAccounts()
      if (accounts.some((x) => x.email === mail)) return 'An account already exists for this email. Sign in instead.'
      if (isFirebaseApprovalEnabled()) {
        const existing = await fetchAccessRequest(mail)
        if (existing) return 'An account already exists for this email. Sign in instead.'
      }
      const isOwner = mail === OWNER
      const fullName = name.trim() || mail.split('@')[0]
      let startStatus: DemoAccount['status'] = isOwner ? 'active' : 'pending'
      let startRole: Role = isOwner ? 'super_admin' : askedRole
      // Firebase carries ONLY the access request between devices. All TMS data stays local.
      if (!isOwner && isFirebaseApprovalEnabled()) {
        const existing = await fetchAccessRequest(mail)
        if (existing) {
          startStatus = existing.status
          if (allowedRequested.includes(existing.role as Role)) startRole = existing.role as Role
          if (existing.status === 'pending') {
            void updateAccessRequest(mail, { status: 'pending', role: startRole })
          }
        } else {
          void saveAccessRequest({
            email: mail,
            name: fullName,
            role: askedRole,
            status: 'pending',
            created_at: new Date().toISOString(),
          })
        }
      }
      const acc: DemoAccount = {
        email: mail,
        name: fullName,
        pass_hash: await hashPassword(mail, password),
        role: startRole,
        status: startStatus,
        carrier_ids: [],
        created_at: new Date().toISOString(),
      }
      writeAccounts([...accounts, acc])
      loadDemoData(mail) // seed this user's own storage
      if (isOwner) {
        writeSession(acc.email)
        emailRef.current = acc.email
        setProfile(accountToProfile(acc))
        const own = loadDemoData(acc.email)
        dataRef.current = own
        setData(own)
      }
      return null
    }
    if (!supabase) return 'Supabase is not configured.'
    const { error: e } = await supabase.auth.signUp({
      email: mail,
      password,
      options: { data: { full_name: name, requested_role: askedRole } },
    })
    return e ? e.message : null
  }, [])

  // ---- Email OTP (one-time code) login / signup ----

  const requestLoginOtp = useCallback(async (email: string) => {
    const mail = email.trim().toLowerCase()
    if (!isValidEmail(mail)) return 'Enter a valid email.'
    if (otpInFlight.current.has(mail)) return 'A code request is already running. Please wait.'
    otpInFlight.current.add(mail)
    try {
      const existingRec = await loadOtpRecord(mail)
      if (existingRec && lockMinutesLeft(existingRec) > 0) {
        return `Too many wrong codes. Try again in ${lockMinutesLeft(existingRec)} minutes.`
      }
      // The account may be local, shared through Firebase, or the owner email.
      const accounts = readAccounts()
      const local = accounts.find((x) => x.email === mail)
      if (!local && mail !== OWNER) {
        const remote = isFirebaseApprovalEnabled() ? await fetchAccessRequest(mail) : null
        if (!remote) return 'No account found for this email. Use "Request access" to create one.'
      }
      await keepPreviousOtp(mail, existingRec)
      const { rec, code } = await makeOtpRecord(mail)
      return await sendOrFail(mail, rec, code)
    } finally {
      otpInFlight.current.delete(mail)
    }
  }, [])

  const completeLoginWithOtp = useCallback(async (email: string, code: string) => {
    const mail = email.trim().toLowerCase()
    const { error, rec } = await verifyOtpCode(mail, code)
    if (error || !rec) return error || 'Wrong code.'
    let accounts = readAccounts()
    let a = accounts.find((x) => x.email === mail)
    if (!a) {
      // First sign-in on this device: build the local account from the shared request.
      if (mail === OWNER) {
        a = {
          email: mail,
          name: 'Owner',
          pass_hash: '',
          role: 'super_admin',
          status: 'active',
          carrier_ids: [],
          created_at: new Date().toISOString(),
        }
        accounts = [...accounts, a]
        writeAccounts(accounts)
      } else {
        const req = isFirebaseApprovalEnabled() ? await fetchAccessRequest(mail) : null
        if (!req) return 'No account found for this email.'
        const allowed: Role[] = ['dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user']
        a = {
          email: mail,
          name: req.name || mail.split('@')[0],
          pass_hash: '',
          role: allowed.includes(req.role as Role) ? (req.role as Role) : 'dispatcher',
          status: req.status,
          carrier_ids: [],
          created_at: req.created_at,
        }
        accounts = [...accounts, a]
        writeAccounts(accounts)
      }
    }
    await removeOtpRecord(mail)
    const acc: DemoAccount = mail === OWNER ? { ...a, role: 'super_admin', status: 'active' } : a
    writeSession(acc.email)
    emailRef.current = acc.email
    setProfile(accountToProfile(acc))
    const own = loadDemoData(acc.email)
    dataRef.current = own
    setData(own)
    return null
  }, [])

  const requestSignupOtp = useCallback(async (name: string, email: string, requestedRole?: Role) => {
    const mail = email.trim().toLowerCase()
    if (!isValidEmail(mail)) return 'Enter a valid email.'
    if (otpInFlight.current.has(mail)) return 'A code request is already running. Please wait.'
    otpInFlight.current.add(mail)
    try {
      const existingRec = await loadOtpRecord(mail)
      if (existingRec && lockMinutesLeft(existingRec) > 0) {
        return `Too many wrong codes. Try again in ${lockMinutesLeft(existingRec)} minutes.`
      }
      const accounts = readAccounts()
      if (accounts.some((x) => x.email === mail)) return 'An account already exists for this email. Sign in instead.'
      if (isFirebaseApprovalEnabled()) {
        const existing = await fetchAccessRequest(mail)
        if (existing) return 'An account already exists for this email. Sign in instead.'
      }
      await keepPreviousOtp(mail, existingRec)
      const { rec, code } = await makeOtpRecord(mail)
      const sendError = await sendOrFail(mail, rec, code)
      if (sendError) return sendError
      // Keep only the name and role. The password is set after the code is verified.
      try {
        localStorage.setItem(
          'tl63_pending_signup_' + mail,
          JSON.stringify({
            name: name.trim() || mail.split('@')[0],
            askedRole: requestedRole || 'dispatcher',
            created_at: new Date().toISOString(),
          }),
        )
      } catch {
        /* ignore */
      }
      return null
    } finally {
      otpInFlight.current.delete(mail)
    }
  }, [])

  const verifySignupOtp = useCallback(async (email: string, code: string) => {
    const mail = email.trim().toLowerCase()
    const { error, rec } = await verifyOtpCode(mail, code)
    if (error || !rec) return error || 'Wrong code.'
    rec.verified = true
    const saved = await storeOtpRecord(rec)
    if (!saved) return 'Could not save the code check in Firebase. Try again.'
    return null
  }, [])

  const completeSignupWithOtp = useCallback(async (email: string, name: string, password: string, requestedRole?: Role) => {
    const mail = email.trim().toLowerCase()
    if (password.length < 6) return 'Password must have at least 6 characters.'
    const rec = await loadOtpRecord(mail)
    if (!rec || !rec.verified) return 'Verify the email code first.'
    if (new Date(rec.expires_at).getTime() < Date.now()) return 'Code expired. Start again.'
    const allowedRequested: Role[] = ['dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user']
    let pendingName = name.trim() || mail.split('@')[0]
    let pendingRole: Role = requestedRole && allowedRequested.includes(requestedRole) ? requestedRole : 'dispatcher'
    try {
      const raw = localStorage.getItem('tl63_pending_signup_' + mail)
      if (raw) {
        const p = JSON.parse(raw) as { name?: string; askedRole?: Role }
        if (!name.trim() && p.name) pendingName = p.name
        if (p.askedRole && allowedRequested.includes(p.askedRole)) pendingRole = p.askedRole
      }
    } catch {
      /* ignore */
    }
    const askedRole = pendingRole
    const isOwner = mail === OWNER
    const fullName = pendingName
    const accounts = readAccounts()
    if (accounts.some((x) => x.email === mail)) return 'An account already exists for this email. Sign in instead.'
    let startStatus: DemoAccount['status'] = isOwner ? 'active' : 'pending'
    let startRole: Role = isOwner ? 'super_admin' : askedRole
    if (!isOwner && isFirebaseApprovalEnabled()) {
      const existing = await fetchAccessRequest(mail)
      if (existing) {
        startStatus = existing.status
        if (allowedRequested.includes(existing.role as Role)) startRole = existing.role as Role
      } else {
        await saveAccessRequest({
          email: mail,
          name: fullName,
          role: askedRole,
          status: 'pending',
          created_at: new Date().toISOString(),
        })
      }
    }
    const acc: DemoAccount = {
      email: mail,
      name: fullName,
      pass_hash: await hashPassword(mail, password),
      role: startRole,
      status: startStatus,
      carrier_ids: [],
      created_at: new Date().toISOString(),
    }
    writeAccounts([...accounts, acc])
    loadDemoData(mail)
    await removeOtpRecord(mail)
    try {
      localStorage.removeItem('tl63_pending_signup_' + mail)
    } catch {
      /* ignore */
    }
    // Sign in so the request waits on the approval screen and opens after Allow.
    writeSession(acc.email)
    emailRef.current = acc.email
    setProfile(accountToProfile(acc))
    const own = loadDemoData(acc.email)
    dataRef.current = own
    setData(own)
    return null
  }, [])

  const requestResetOtp = useCallback(async (email: string) => {
    const mail = email.trim().toLowerCase()
    if (!isValidEmail(mail)) return 'Enter a valid email.'
    if (otpInFlight.current.has(mail)) return 'A code request is already running. Please wait.'
    otpInFlight.current.add(mail)
    try {
      const existingRec = await loadOtpRecord(mail)
      if (existingRec && lockMinutesLeft(existingRec) > 0) {
        return `Too many wrong codes. Try again in ${lockMinutesLeft(existingRec)} minutes.`
      }
      const accounts = readAccounts()
      const local = accounts.find((x) => x.email === mail)
      if (!local && mail !== OWNER) {
        const remote = isFirebaseApprovalEnabled() ? await fetchAccessRequest(mail) : null
        if (!remote) return 'No account found for this email.'
      }
      await keepPreviousOtp(mail, existingRec)
      const { rec, code } = await makeOtpRecord(mail)
      return await sendOrFail(mail, rec, code)
    } finally {
      otpInFlight.current.delete(mail)
    }
  }, [])

  const completeResetWithOtp = useCallback(async (email: string, code: string, newPassword: string) => {
    const mail = email.trim().toLowerCase()
    if (newPassword.length < 6) return 'Password must have at least 6 characters.'
    const { error, rec } = await verifyOtpCode(mail, code)
    if (error || !rec) return error || 'Wrong code.'
    let accounts = readAccounts()
    let idx = accounts.findIndex((x) => x.email === mail)
    if (idx === -1) {
      if (mail === OWNER) {
        accounts = [...accounts, {
          email: mail,
          name: 'Owner',
          pass_hash: '',
          role: 'super_admin',
          status: 'active',
          carrier_ids: [],
          created_at: new Date().toISOString(),
        }]
      } else {
        const req = isFirebaseApprovalEnabled() ? await fetchAccessRequest(mail) : null
        if (!req) return 'No account found for this email.'
        const allowed: Role[] = ['dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user']
        accounts = [...accounts, {
          email: mail,
          name: req.name || mail.split('@')[0],
          pass_hash: '',
          role: allowed.includes(req.role as Role) ? (req.role as Role) : 'dispatcher',
          status: req.status,
          carrier_ids: [],
          created_at: req.created_at,
        }]
      }
      idx = accounts.length - 1
      writeAccounts(accounts)
    }
    accounts[idx] = { ...accounts[idx], pass_hash: await hashPassword(mail, newPassword) }
    writeAccounts(accounts)
    await removeOtpRecord(mail)
    return null
  }, [])

  const signOut = useCallback(async () => {
    if (isDemo) {
      clearSession()
      emailRef.current = null
      setProfile(null)
      dataRef.current = emptyData()
      setData(emptyData())
      return
    }
    await supabase?.auth.signOut()
    setProfile(null)
    setSession(null)
  }, [])

  const resetPassword = useCallback(async (email: string) => {
    if (isDemo) return 'Use Forgot password on the sign-in page. A 6-digit code goes to your email.'
    if (!supabase) return 'Supabase is not configured.'
    const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase())
    return e ? e.message : null
  }, [])

  const makeLog = useCallback(
    (action: string, entity: string, entityId: string | null, detail: string) => ({
      id: uuid(),
      actor_email: profile?.email || 'demo@local',
      action,
      entity,
      entity_id: entityId,
      detail,
      created_at: new Date().toISOString(),
      company_id: profile?.company_id ?? (isDemo ? DEMO_COMPANY : null),
    }),
    [profile],
  )

  const log = useCallback(
    (action: string, entity: string, entityId: string | null, detail: string) => {
      const row = makeLog(action, entity, entityId, detail)
      if (isDemo) {
        const prev = dataRef.current
        void persistDemo({ ...prev, activity: [row as never, ...prev.activity].slice(0, 500) })
      } else if (supabase) {
        void supabase.from('activity').insert(row)
      }
    },
    [makeLog, persistDemo],
  )

  const save = useCallback<StoreValue['save']>(
    async (table, row) => {
      const record = { ...row } as Record<string, unknown>
      const detail = String(record.load_number || record.company_name || record.full_name || record.name || record.id || '')
      // Owner account is protected in every mode.
      if (table === 'profiles' && String(record.email || '').toLowerCase() === OWNER) {
        record.role = 'super_admin'
        record.status = 'active'
      }
      if (isDemo) {
        const prev = dataRef.current
        if (table === 'profiles') {
          const accounts = readAccounts()
          const mail = String(record.email || '').toLowerCase()
          const acc = accounts.find((x) => x.email === mail)
          if (!acc) return 'User not found.'
          const isOwnerAcc = mail === OWNER
          const updated: DemoAccount = {
            ...acc,
            status: isOwnerAcc ? 'active' : (record.status as DemoAccount['status']) || acc.status,
            role: isOwnerAcc ? 'super_admin' : (record.role as Role) || acc.role,
            carrier_ids: (record.carrier_ids as string[]) || acc.carrier_ids,
            name: (record.full_name as string) || acc.name,
          }
          const nextAccounts = accounts.map((x) => (x.email === mail ? updated : x))
          if (isFirebaseApprovalEnabled() && !isOwnerAcc) {
            await updateAccessRequest(mail, { status: updated.status, role: updated.role })
          }
          writeAccounts(nextAccounts)
          if (emailRef.current === mail) setProfile(accountToProfile(updated))
          const entry = makeLog('updated', 'profiles', mail, `${updated.name} → ${updated.status} (${updated.role})`)
          return persistDemo({
            ...prev,
            profiles: nextAccounts.map(accountToProfile),
            activity: [entry as never, ...prev.activity].slice(0, 500),
          })
        }
        const id = (record.id as string) || uuid()
        const full = {
          ...record,
          id,
          created_at: (record.created_at as string) || new Date().toISOString(),
        }
        const list = prev[table] as unknown as Array<Record<string, unknown>>
        const exists = list.some((r) => r.id === id)
        const nextList = exists ? list.map((r) => (r.id === id ? { ...r, ...full } : r)) : [full, ...list]
        const entry = makeLog(exists ? 'updated' : 'created', table, id, detail || id)
        return persistDemo({
          ...prev,
          [table]: nextList,
          activity: [entry as never, ...prev.activity].slice(0, 500),
        } as DataShape)
      }
      if (!supabase) return 'Supabase is not configured.'
      const payload = { ...record }
      if (profile?.company_id && table !== 'companies' && table !== 'profiles') payload.company_id = profile.company_id
      if (!payload.id) delete payload.id
      // Profiles are created by a database trigger. Admins edit them, so use update (not upsert).
      const { data: saved, error: e } =
        table === 'profiles'
          ? await supabase.from(table).update(payload).eq('id', String(record.id)).select()
          : await supabase.from(table).upsert(payload).select()
      if (e) return e.message
      const savedRow = saved?.[0]
      if (savedRow) {
        setData((prev) => {
          const list = prev[table] as unknown as Array<Record<string, unknown>>
          const exists = list.some((r) => r.id === savedRow.id)
          return {
            ...prev,
            [table]: exists ? list.map((r) => (r.id === savedRow.id ? savedRow : r)) : [savedRow, ...list],
          } as DataShape
        })
      }
      log(record.id ? 'updated' : 'created', table, String(savedRow?.id ?? ''), detail)
      return null
    },
    [log, makeLog, persistDemo, profile],
  )

  const remove = useCallback<StoreValue['remove']>(
    async (table, id) => {
      if (table === 'profiles' && String(id).toLowerCase() === OWNER) {
        return 'The owner account is protected and cannot be deleted.'
      }
      if (isDemo) {
        const prev = dataRef.current
        const list = prev[table] as unknown as Array<Record<string, unknown>>
        const entry = makeLog('deleted', table, id, id)
        return persistDemo({
          ...prev,
          [table]: list.filter((r) => r.id !== id),
          activity: [entry as never, ...prev.activity].slice(0, 500),
        } as DataShape)
      }
      if (!supabase) return 'Supabase is not configured.'
      const { error: e } = await supabase.from(table).delete().eq('id', id)
      if (e) return e.message
      setData((prev) => ({
        ...prev,
        [table]: (prev[table] as unknown as Array<Record<string, unknown>>).filter((r) => r.id !== id),
      }) as DataShape)
      log('deleted', table, id, id)
      return null
    },
    [log, makeLog, persistDemo],
  )

  const activeRole: Role | null = profile?.role ?? null

  const can = useCallback(
    (area: string) => {
      if (!activeRole) return false
      const allowed = WRITE_ROLES[area]
      return allowed ? allowed.includes(activeRole) : false
    },
    [activeRole],
  )

  /** Clear only the signed-in user's own local data, files included, and load fresh sample records. */
  const resetDemo = useCallback(() => {
    const email = emailRef.current
    if (!email) return
    void clearUserFiles(email.toLowerCase() + '::')
    try {
      localStorage.removeItem(demoUserKey(email))
    } catch {
      /* ignore */
    }
    const fresh = loadDemoData(email)
    dataRef.current = fresh
    setData(fresh)
  }, [])

  /** Remove sample records, keep the account and the company. Real work starts from an empty board. */
  const clearSample = useCallback(() => {
    const email = emailRef.current
    if (!email || !isDemo) return
    const prev = dataRef.current
    void clearUserFiles(email.toLowerCase() + '::')
    persistDemo({
      ...emptyData(),
      companies: prev.companies,
      profiles: prev.profiles,
    })
  }, [persistDemo])

  // Local mode: keep the accounts list fresh in this browser.
  // A new request shows up in Admin & Users for the owner, and an Allow click unlocks the requester without reload.
  useEffect(() => {
    if (!isDemo) return
    const normalRoles: Role[] = ['dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user']
    const apply = (accounts: DemoAccount[]) => {
      if (!emailRef.current) return
      const profiles = accounts.map(accountToProfile)
      const me = accounts.find((x) => x.email === emailRef.current)
      if (me) {
        setProfile((prev) => {
          if (!prev) return prev
          const next = accountToProfile(me)
          return prev.status === next.status &&
            prev.role === next.role &&
            prev.full_name === next.full_name &&
            JSON.stringify(prev.carrier_ids) === JSON.stringify(next.carrier_ids)
            ? prev
            : next
        })
      }
      setData((prev) => {
        const same =
          prev.profiles.length === profiles.length &&
          prev.profiles.every(
            (p, i) =>
              p.email === profiles[i].email &&
              p.status === profiles[i].status &&
              p.role === profiles[i].role &&
              p.full_name === profiles[i].full_name &&
              JSON.stringify(p.carrier_ids) === JSON.stringify(profiles[i].carrier_ids),
          )
        if (same) return prev
        const next = { ...prev, profiles }
        dataRef.current = next
        return next
      })
    }
    let busy = false
    const sync = async () => {
      if (!emailRef.current) return
      let accounts = readAccounts()
      // Merge online access requests shared through Firebase (owner sees waiting users from any device).
      if (isFirebaseApprovalEnabled() && !busy) {
        busy = true
        try {
          const reqs = await listAccessRequests()
          if (reqs.length) {
            const byEmail = new Map(accounts.map((a) => [a.email, a]))
            let changed = false
            for (const r of reqs) {
              const mail = r.email.toLowerCase()
              if (mail === OWNER) continue
              const status: DemoAccount['status'] = r.status
              const role: Role = normalRoles.includes(r.role as Role) ? (r.role as Role) : 'dispatcher'
              const cur = byEmail.get(mail)
              if (!cur) {
                // Show only waiting requests from other devices. Active and blocked accounts
                // belong to their own device and must not fill the owner's user list.
                if (status !== 'pending') continue
                const acc: DemoAccount = {
                  email: mail,
                  name: r.name || mail.split('@')[0],
                  pass_hash: '',
                  role,
                  status,
                  carrier_ids: [],
                  created_at: r.created_at,
                }
                accounts.push(acc)
                byEmail.set(mail, acc)
                changed = true
              } else if (cur.status !== status || cur.role !== role) {
                // Drop blocked mirror accounts that were only imported from other devices.
                // Real accounts made on this device always have a password hash.
                if (status === 'blocked' && !cur.pass_hash) {
                  accounts = accounts.filter((a) => a.email !== mail)
                  byEmail.delete(mail)
                  changed = true
                  continue
                }
                const updated: DemoAccount = { ...cur, status, role }
                accounts = accounts.map((a) => (a.email === mail ? updated : a))
                byEmail.set(mail, updated)
                changed = true
              }
            }
            if (changed) writeAccounts(accounts)
          }
        } finally {
          busy = false
        }
      }
      apply(accounts)
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === ACCOUNTS_KEY) void sync()
    }
    window.addEventListener('storage', onStorage)
    void sync()
    const timer = window.setInterval(() => void sync(), 3000)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.clearInterval(timer)
    }
  }, [])

  const value = useMemo<StoreValue>(
    () => ({
      demo: isDemo,
      session,
      profile,
      authReady,
      loading,
      error,
      data,
      isAdmin: activeRole === 'super_admin',
      resetDemo,
      clearSample,
      signIn,
      signUp,
      requestLoginOtp,
      completeLoginWithOtp,
      requestSignupOtp,
      verifySignupOtp,
      completeSignupWithOtp,
      requestResetOtp,
      completeResetWithOtp,
      signOut,
      resetPassword,
      refresh,
      save,
      remove,
      log,
      can,
    }),
    [
      session, profile, authReady, loading, error, data, activeRole, resetDemo, clearSample,
      signIn, signUp, requestLoginOtp, completeLoginWithOtp, requestSignupOtp, completeSignupWithOtp, requestResetOtp, completeResetWithOtp, signOut, resetPassword, refresh, save, remove, log, can,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): StoreValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore must be used inside StoreProvider')
  return v
}
