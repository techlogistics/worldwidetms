import { useMemo, useState } from 'react'
import { ShieldCheck, Check, X, Download, UserCog, Lock } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, PageHeader, Select, Stat } from '../components/ui'
import { exportCSV, fmtDateTime } from '../lib/calc'
import { ROLE_ACCESS, ROLE_LABELS, type Profile, type Role } from '../lib/types'
import { ownerEmail } from '../lib/supabase'
import { getFirebaseConfig, isFirebaseApprovalEnabled, setFirebaseConfig, testFirebaseConnection } from '../lib/requests'
import { getEmailJsConfig, isEmailOtpEnabled, setEmailJsConfig, testEmailJsConnection } from '../lib/email'

/** Roles the owner can give. Admin roles are reserved for the owner account only. */
const ASSIGNABLE_ROLES: Role[] = [
  'dispatcher',
  'fleet_manager',
  'accounting',
  'driver',
  'carrier_user',
]

export default function Admin() {
  const { data, profile, save, isAdmin } = useStore()
  const [wanted, setWanted] = useState<Record<string, Role>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const fb = getFirebaseConfig()
  const [fbProject, setFbProject] = useState(fb.projectId)
  const [fbKey, setFbKey] = useState(fb.apiKey)
  const [fbBusy, setFbBusy] = useState(false)
  const [fbMsg, setFbMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const ej = getEmailJsConfig()
  const [ejService, setEjService] = useState(ej.serviceId)
  const [ejTemplate, setEjTemplate] = useState(ej.templateId)
  const [ejPublic, setEjPublic] = useState(ej.publicKey)
  const [ejBusy, setEjBusy] = useState(false)
  const [ejMsg, setEjMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const connectFirebase = async () => {
    setFbBusy(true)
    setFbMsg(null)
    const result = await testFirebaseConnection(fbProject, fbKey)
    setFbBusy(false)
    if (!result.ok) {
      setFbMsg({ ok: false, text: result.message })
      return
    }
    setFirebaseConfig(fbProject, fbKey)
    setFbMsg({ ok: true, text: 'Saved. Reloading the app to turn on online requests...' })
    window.setTimeout(() => window.location.reload(), 900)
  }

  const connectEmailJs = async () => {
    setEjBusy(true)
    setEjMsg(null)
    const result = await testEmailJsConnection(ejService, ejTemplate, ejPublic)
    setEjBusy(false)
    if (!result.ok) {
      setEjMsg({ ok: false, text: result.message })
      return
    }
    setEmailJsConfig(ejService, ejTemplate, ejPublic)
    setEjMsg({ ok: true, text: 'Saved. Login codes will now be emailed.' })
  }

  const isOwner = (p: Profile) => p.email.toLowerCase() === ownerEmail
  const pending = useMemo(
    () => data.profiles.filter((p) => p.status === 'pending' && p.email.toLowerCase() !== ownerEmail),
    [data.profiles],
  )

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Admin & Users" />
        <Card>
          <p className="text-sm text-slate-300">Only an Admin can open user approval and activity logs.</p>
        </Card>
      </div>
    )
  }

  /** Give access: set the chosen role and make the account active. */
  const approve = async (p: Profile) => {
    const picked = wanted[p.email] || (p.role === 'super_admin' ? 'dispatcher' : p.role)
    const role: Role = ASSIGNABLE_ROLES.includes(picked) ? picked : 'dispatcher'
    setBusy(p.email)
    const err = await save('profiles', { ...p, role, status: 'active' })
    setBusy(null)
    if (err) return window.alert(err)
    setNotice(`${p.full_name} (${p.email}) allowed as ${ROLE_LABELS[role]}.`)
  }

  const setStatus = async (p: Profile, status: Profile['status']) => {
    if (isOwner(p) && status !== 'active') {
      window.alert('The owner account is protected. It cannot be blocked or deleted.')
      return
    }
    setNotice(null)
    const err = await save('profiles', { ...p, status })
    if (err) return window.alert(err)
    setNotice(
      status === 'blocked'
        ? `${p.full_name} (${p.email}) access removed. This person cannot enter the app now.`
        : `${p.full_name} (${p.email}) can enter the app.`,
    )
  }

  const setRole = async (p: Profile, role: Role) => {
    if (isOwner(p) && role !== 'super_admin') {
      window.alert('The owner account is protected. Its role stays Super Admin.')
      return
    }
    if (!isOwner(p) && !ASSIGNABLE_ROLES.includes(role)) {
      window.alert('Admin roles belong to the owner account only.')
      return
    }
    setNotice(null)
    const err = await save('profiles', { ...p, role })
    if (err) window.alert(err)
  }

  const toggleCarrier = async (p: Profile, carrierId: string) => {
    const list = p.carrier_ids?.includes(carrierId)
      ? p.carrier_ids.filter((c) => c !== carrierId)
      : [...(p.carrier_ids || []), carrierId]
    const err = await save('profiles', { ...p, carrier_ids: list })
    if (err) window.alert(err)
  }

  return (
    <div>
      <PageHeader
        title="Admin & Users"
        subtitle="Approve access requests, choose the access for each person, set roles, assign carriers to dispatchers and read the audit log."
        actions={<Button size="sm" variant="ghost" onClick={() => exportCSV('activity-log', data.activity as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> Activity CSV</Button>}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Users" value={data.profiles.length} />
        <Stat label="Pending approvals" value={pending.length} tone={pending.length ? 'bad' : 'good'} icon={<ShieldCheck className="h-4 w-4" />} />
        <Stat label="Active" value={data.profiles.filter((p) => p.status === 'active').length} tone="good" />
        <Stat label="Blocked" value={data.profiles.filter((p) => p.status === 'blocked').length} />
      </div>

      {notice && (
        <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      <Card className="mt-3">
        <h2 className="mb-1 font-display text-sm font-semibold text-white">Firebase connection (access requests only)</h2>
        <p className="mb-3 text-[11px] leading-relaxed text-slate-400">
          {isFirebaseApprovalEnabled()
            ? 'Online requests are ON. New users from any device appear below in Access requests. Only access requests and login codes go to Firebase; TMS data stays in this browser. Firebase Authentication must have Anonymous sign-in enabled.'
            : 'Paste the Project ID and API key from Firebase (Project settings -> Your apps -> Web app). Enable Anonymous sign-in in Firebase Authentication and publish the Firestore Rules first. Only access requests and login codes go to Firebase; TMS data stays in this browser.'}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-400">
            Project ID
            <input
              value={fbProject}
              onChange={(e) => setFbProject(e.target.value)}
              placeholder="tech-logistics63"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
            />
          </label>
          <label className="text-xs text-slate-400">
            API key
            <input
              value={fbKey}
              onChange={(e) => setFbKey(e.target.value)}
              placeholder="AIza..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => void connectFirebase()} disabled={fbBusy}>
            {fbBusy ? 'Checking...' : 'Connect & Test'}
          </Button>
          {fbMsg && (
            <span className={`text-xs ${fbMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{fbMsg.text}</span>
          )}
        </div>
      </Card>

      <Card className="mt-3">
        <h2 className="mb-1 font-display text-sm font-semibold text-white">Email (OTP) connection (login codes)</h2>
        <p className="mb-3 text-[11px] leading-relaxed text-slate-400">
          {isEmailOtpEnabled()
            ? 'Email OTP is ON. Login and signup need a 6-digit code sent to the user\'s Gmail. Only the person with access to that inbox can enter.'
            : 'Paste EmailJS Service ID, Template ID and Public Key. Free plan at emailjs.com. Template variables: {{to_email}}, {{otp_code}}, {{app_name}}.'}
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-slate-400">
            Service ID
            <input value={ejService} onChange={(e) => setEjService(e.target.value)} placeholder="service_xxx" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-orange-500" />
          </label>
          <label className="text-xs text-slate-400">
            Template ID
            <input value={ejTemplate} onChange={(e) => setEjTemplate(e.target.value)} placeholder="template_jnbk0ap" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-orange-500" />
          </label>
          <label className="text-xs text-slate-400">
            Public Key
            <input value={ejPublic} onChange={(e) => setEjPublic(e.target.value)} placeholder="xxxxxxxx" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-orange-500" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => void connectEmailJs()} disabled={ejBusy}>
            {ejBusy ? 'Saving...' : 'Save'}
          </Button>
          {ejMsg && (
            <span className={`text-xs ${ejMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{ejMsg.text}</span>
          )}
        </div>
      </Card>

      {pending.length > 0 && (
        <Card className="mt-3">
          <h2 className="mb-1 font-display text-sm font-semibold text-white">Access requests</h2>
          <p className="mb-3 text-[11px] leading-relaxed text-slate-400">
            Pick the access for this person, then tap <span className="text-orange-300">Allow</span>. Deny blocks the
            account. The owner account ({ownerEmail}) is protected.
          </p>
          <div className="space-y-2">
            {pending.map((p) => {
              const asked = wanted[p.email] || (p.role === 'super_admin' ? 'dispatcher' : p.role)
              const role: Role = ASSIGNABLE_ROLES.includes(asked) ? asked : 'dispatcher'
              return (
                <div key={p.id} className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm text-white">{p.full_name}</p>
                      <p className="text-[11px] text-slate-400">{p.email} · requested {fmtDateTime(p.created_at)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Select
                        value={role}
                        onChange={(e) => setWanted((w) => ({ ...w, [p.email]: e.target.value as Role }))}
                        className="min-w-[170px] py-1.5 text-xs"
                        aria-label={`Access for ${p.email}`}
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </Select>
                      <Button size="sm" disabled={busy === p.email} onClick={() => void approve(p)}>
                        <Check className="h-3.5 w-3.5" /> {busy === p.email ? 'Allowing…' : 'Allow'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void setStatus(p, 'blocked')}>
                        <X className="h-3.5 w-3.5" /> Deny
                      </Button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                    <span className="text-orange-300">{ROLE_LABELS[role]}:</span> {ROLE_ACCESS[role]}
                  </p>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <Card className="mt-3">
        <h2 className="mb-2 font-display text-sm font-semibold text-white">Users and roles</h2>
        <DataTable
          rows={data.profiles}
          keyOf={(p) => p.id}
          empty="No users yet."
          columns={[
            {
              key: 'full_name',
              label: 'User',
              render: (p) => (
                <div>
                  <p className="font-medium text-white">{p.full_name} {p.id === profile?.id && <span className="text-[10px] text-orange-300">(you)</span>}</p>
                  <p className="text-[11px] text-slate-500">{p.email}</p>
                  {isOwner(p) && (
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] text-amber-300">
                      <Lock className="h-3 w-3" /> Owner account · protected
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: 'role',
              label: 'Role',
              render: (p) =>
                isOwner(p) ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200">
                    <Lock className="h-3 w-3" /> Super Admin
                  </span>
                ) : (
                  <Select value={p.role} onChange={(e) => void setRole(p, e.target.value as Role)} className="min-w-[150px] text-xs" disabled={p.id === profile?.id}>
                    {!ASSIGNABLE_ROLES.includes(p.role) && (
                      <option value={p.role}>{ROLE_LABELS[p.role]} (change to a normal role)</option>
                    )}
                    {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </Select>
                ),
            },
            { key: 'status', label: 'Status', render: (p) => <Badge label={p.status} /> },
            {
              key: 'carriers',
              label: 'Carrier access',
              render: (p) => (
                <div className="flex max-w-[260px] flex-wrap gap-1">
                  {data.carriers.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => void toggleCarrier(p, c.id)}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] ${
                        p.carrier_ids?.includes(c.id)
                          ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                          : 'border-white/10 bg-white/[0.03] text-slate-400'
                      }`}
                    >
                      {c.company_name}
                    </button>
                  ))}
                  {!data.carriers.length && <span className="text-[11px] text-slate-500">No carriers</span>}
                </div>
              ),
            },
          ]}
          actions={(p) => (
            <div className="flex justify-end gap-1">
              {isOwner(p) ? (
                <span className="text-[11px] text-slate-500">Locked</span>
              ) : (
                <>
                  {p.status !== 'active' && <Button size="sm" variant="ghost" title="Allow access" onClick={() => void setStatus(p, 'active')}><Check className="h-3.5 w-3.5" /> Allow</Button>}
                  {p.status !== 'blocked' && p.id !== profile?.id && (
                    <Button size="sm" variant="danger" title="Block and remove access" onClick={() => void setStatus(p, 'blocked')}><X className="h-3.5 w-3.5" /> Remove access</Button>
                  )}
                </>
              )}
            </div>
          )}
        />
        <p className="mt-2 text-[11px] text-slate-500">
          Click a carrier chip to give or remove that carrier for the user. Dispatchers see only their ticked carriers.
          The owner email ({ownerEmail}) cannot be blocked, demoted or deleted by anyone.
        </p>
      </Card>

      <Card className="mt-3">
        <h2 className="mb-2 flex items-center gap-2 font-display text-sm font-semibold text-white"><UserCog className="h-4 w-4 text-orange-400" /> Activity log</h2>
        <DataTable
          rows={data.activity.slice(0, 100)}
          keyOf={(a) => a.id}
          empty="No activity yet."
          columns={[
            { key: 'created_at', label: 'When', render: (a) => <span className="text-xs">{fmtDateTime(a.created_at)}</span> },
            { key: 'actor_email', label: 'User', render: (a) => <span className="text-xs">{a.actor_email}</span> },
            { key: 'action', label: 'Action', render: (a) => <Badge label={a.action} /> },
            { key: 'entity', label: 'Module' },
            { key: 'detail', label: 'Detail', render: (a) => <span className="text-xs text-slate-400">{a.detail}</span> },
          ]}
        />
      </Card>

      <Card className="mt-3">
        <h2 className="mb-2 font-display text-sm font-semibold text-white">Role permissions</h2>
        <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {(['super_admin', ...ASSIGNABLE_ROLES] as Role[]).map((r) => (
            <div key={r} className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
              <p className="font-medium text-white">{ROLE_LABELS[r]}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{ROLE_ACCESS[r]}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">These rules are also enforced by Supabase row level security (see supabase/schema.sql).</p>
      </Card>
    </div>
  )
}
