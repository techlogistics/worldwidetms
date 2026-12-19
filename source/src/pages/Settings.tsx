import { useState } from 'react'
import { Save, KeyRound, Database, Trash2, Download } from 'lucide-react'
import { useStore } from '../lib/store'
import { Button, Card, Field, Input, PageHeader, Stat } from '../components/ui'
import InstallApp from '../components/InstallApp'
import { ownerEmail } from '../lib/supabase'
import { ROLE_LABELS } from '../lib/types'
import { fmtDate, today } from '../lib/calc'

export default function Settings() {
  const { profile, save, demo, data, resetDemo, clearSample } = useStore()
  const [name, setName] = useState(profile?.full_name || '')
  const [phone, setPhone] = useState(profile?.phone || '')
  const [msg, setMsg] = useState<string | null>(null)

  const saveProfile = async () => {
    if (!profile) return
    const err = await save('profiles', { ...profile, full_name: name, phone })
    setMsg(err || 'Profile saved.')
  }

  const reset = async () => {
    setMsg('Sign out and use "Forgot password?" on the sign-in page. A 6-digit code goes to your Gmail.')
  }

  const clearMyData = () => {
    if (!window.confirm('Clear all your data on this device? This cannot be undone.')) return
    resetDemo()
  }

  const startClean = () => {
    if (!window.confirm('Remove all records and uploaded files from this account? Your account and login stay.')) return
    clearSample()
    setMsg('Records removed. Your workspace is empty and ready for real work.')
  }

  const exportAll = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `tech-logistics63-backup-${today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Your profile, security, data storage and access rules." />

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-display text-sm font-semibold text-white">My profile</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Phone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Email"><Input value={profile?.email || ''} readOnly /></Field>
            <Field label="Role"><Input value={profile ? ROLE_LABELS[profile.role] : ''} readOnly /></Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={saveProfile}><Save className="h-3.5 w-3.5" /> Save profile</Button>
            <Button size="sm" variant="ghost" onClick={reset}><KeyRound className="h-3.5 w-3.5" /> Reset password</Button>
          </div>
          {msg && <p className="mt-2 text-xs text-emerald-300">{msg}</p>}
          <p className="mt-2 text-[11px] text-slate-500">Sessions are handled by Supabase Auth. Sign out from the sidebar to end this session.</p>
        </Card>

        <Card>
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white"><Database className="h-4 w-4 text-orange-400" /> Data storage</h2>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Storage" value={demo ? 'This browser' : 'Supabase'} sub={demo ? 'Your account only' : 'Postgres'} />
            <Stat label="Records" value={data.loads.length + data.carriers.length + data.trucks.length + data.drivers.length} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            {demo
              ? 'Records are kept in this browser, under your own account only. Uploaded files use your own file space on this device. No sample data is added.'
              : 'Data is stored in your Supabase project with row level security. The service role key is never used in this app.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={exportAll}><Download className="h-3.5 w-3.5" /> Backup JSON</Button>
            {demo && <Button size="sm" variant="soft" onClick={startClean}><Trash2 className="h-3.5 w-3.5" /> Clear all records</Button>}
            {demo && <Button size="sm" variant="danger" onClick={clearMyData}><Trash2 className="h-3.5 w-3.5" /> Reset my data</Button>}
          </div>
        </Card>

        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Access and approval</h2>
          <p className="text-xs leading-relaxed text-slate-400">
            New users sign up, then wait. The owner ({ownerEmail}) approves them in Admin &amp; Users. Only active users can
            open the TMS.
          </p>
        </Card>

        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Install app</h2>
          <InstallApp />
        </Card>

        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Integrations</h2>
          <ul className="space-y-2 text-xs text-slate-400">
            <li><span className="text-slate-200">ELD (Motive, Samsara):</span> interface prepared, not connected. No paid key is used.</li>
            <li><span className="text-slate-200">QuickBooks:</span> export invoices as CSV and import there. Live sync needs a server-side connector.</li>
            <li><span className="text-slate-200">Email:</span> document and broker emails open your own mail app. No email service is charged.</li>
            <li><span className="text-slate-200">AI:</span> load reading and answers run on this device, free.</li>
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">Today is {fmtDate(today())}.</p>
        </Card>
      </div>
    </div>
  )
}
