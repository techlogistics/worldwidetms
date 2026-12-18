import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Download, Phone, Mail, CalendarClock, MessageSquare } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Field, Modal, PageHeader, RecordModal, SearchInput, Select, Stat, Textarea, type FormField } from '../components/ui'
import { daysUntil, exportCSV, fmtDate, fmtDateTime, today } from '../lib/calc'
import { LEAD_STATUSES, type Lead } from '../lib/types'

const blank = {
  company_name: '',
  contact_person: '',
  phone: '',
  email: '',
  mc_number: '',
  usdot_number: '',
  status: 'New',
  owner_id: '',
  next_follow_up: '',
  notes: '',
}

export default function CRM() {
  const { data, save, remove, can, profile, log } = useStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Lead | null>(null)
  const [dialog, setDialog] = useState<{ lead: Lead; kind: 'call' | 'email' | 'note' } | null>(null)
  const [note, setNote] = useState('')

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.leads
      .filter((l) => !status || l.status === status)
      .filter((l) => !needle || [l.company_name, l.contact_person, l.email, l.phone, l.mc_number].join(' ').toLowerCase().includes(needle))
  }, [data.leads, q, status])

  const fields: FormField[] = [
    { name: 'company_name', label: 'Company', required: true, span: 2 },
    { name: 'contact_person', label: 'Contact person' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'mc_number', label: 'MC number' },
    { name: 'usdot_number', label: 'USDOT number' },
    { name: 'status', label: 'Lead status', type: 'select', options: LEAD_STATUSES.map((s) => ({ value: s, label: s })) },
    { name: 'next_follow_up', label: 'Next follow-up', type: 'date' },
    { name: 'owner_id', label: 'Assigned agent', type: 'select', options: data.profiles.map((p) => ({ value: p.id, label: p.full_name })) },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
  ]

  const initial = editing
    ? { ...editing, owner_id: editing.owner_id || '', next_follow_up: editing.next_follow_up || '' }
    : { ...blank, owner_id: profile?.id || '', next_follow_up: '' }

  const submit = async (values: Record<string, unknown>) => {
    const payload = {
      ...(editing || {}),
      ...values,
      owner_id: (values.owner_id as string) || null,
      next_follow_up: (values.next_follow_up as string) || null,
    } as Lead
    return save('leads', payload)
  }

  const dueFollowUps = data.leads.filter((l) => {
    const d = daysUntil(l.next_follow_up)
    return d !== null && d <= 3 && l.status !== 'Signed' && l.status !== 'Lost'
  })

  const logContact = async () => {
    if (!dialog) return
    const lead = dialog.lead
    log(dialog.kind, 'leads', lead.id, `${lead.company_name}: ${note || dialog.kind}`)
    const next = new Date()
    next.setDate(next.getDate() + 3)
    await save('leads', {
      ...lead,
      next_follow_up: next.toISOString().slice(0, 10),
      status: lead.status === 'New' ? 'Contacted' : lead.status,
      notes: note ? `${lead.notes}\n${today()} ${dialog.kind}: ${note}` : lead.notes,
    })
    setDialog(null)
    setNote('')
  }

  const history = dialog
    ? data.activity.filter((a) => a.entity === 'leads' && a.entity_id === dialog.lead.id)
    : []

  return (
    <div>
      <PageHeader
        title="CRM & Follow-up"
        subtitle="Carrier leads, contacts, call and email history, follow-up dates and conversion."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('leads', rows as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> CSV</Button>
            {can('leads') && <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="h-4 w-4" /> Add lead</Button>}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Leads" value={data.leads.length} />
        <Stat label="Interested" value={data.leads.filter((l) => l.status === 'Interested').length} />
        <Stat label="Signed" value={data.leads.filter((l) => l.status === 'Signed').length} tone="good" />
        <Stat label="Follow-up due" value={dueFollowUps.length} tone={dueFollowUps.length ? 'bad' : 'good'} />
      </div>

      {dueFollowUps.length > 0 && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <p className="flex items-center gap-2 font-medium"><CalendarClock className="h-4 w-4" /> Follow-up reminders</p>
          <ul className="mt-1 list-inside list-disc">
            {dueFollowUps.map((l) => <li key={l.id}>{l.company_name} — {fmtDate(l.next_follow_up)} ({l.contact_person || 'no contact'})</li>)}
          </ul>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Company, contact, MC…" className="w-full sm:w-64" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
          <option value="">All statuses</option>
          {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>

      <DataTable
        rows={rows}
        keyOf={(l) => l.id}
        empty="No leads yet."
        columns={[
          {
            key: 'company_name',
            label: 'Company',
            render: (l) => (
              <div>
                <p className="font-medium text-white">{l.company_name}</p>
                <p className="text-[11px] text-slate-500">{l.contact_person || '—'} · {l.mc_number || 'no MC'}</p>
              </div>
            ),
          },
          { key: 'phone', label: 'Phone' },
          { key: 'email', label: 'Email' },
          { key: 'status', label: 'Status', render: (l) => <Badge label={l.status} /> },
          { key: 'agent', label: 'Agent', render: (l) => <span className="text-xs">{data.profiles.find((p) => p.id === l.owner_id)?.full_name || '—'}</span> },
          { key: 'follow', label: 'Follow-up', render: (l) => <span className="text-xs">{fmtDate(l.next_follow_up)}</span> },
        ]}
        actions={(l) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" title="Log call" onClick={() => setDialog({ lead: l, kind: 'call' })}><Phone className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant="ghost" title="Log email" onClick={() => setDialog({ lead: l, kind: 'email' })}><Mail className="h-3.5 w-3.5" /></Button>
            {can('leads') && (
              <>
                <Button size="sm" variant="ghost" onClick={() => { setEditing(l); setOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="danger" onClick={() => void remove('leads', l.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </>
            )}
          </div>
        )}
      />

      <Card className="mt-3">
        <h2 className="mb-2 font-display text-sm font-semibold text-white">Lead conversion</h2>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {LEAD_STATUSES.map((s) => {
            const count = data.leads.filter((l) => l.status === s).length
            return (
              <div key={s} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <p className="text-[10px] uppercase tracking-[0.14em] text-slate-500">{s}</p>
                <p className="font-display text-lg font-semibold text-white">{count}</p>
              </div>
            )
          })}
        </div>
      </Card>

      <RecordModal open={open} wide title={editing ? `Edit ${editing.company_name}` : 'Add lead'} fields={fields} initial={initial} onClose={() => setOpen(false)} onSubmit={submit} />

      <Modal
        open={!!dialog}
        title={dialog ? `${dialog.kind === 'call' ? 'Log call' : 'Log email'} — ${dialog.lead.company_name}` : ''}
        onClose={() => setDialog(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button>
            <Button onClick={logContact}><MessageSquare className="h-4 w-4" /> Save history</Button>
          </>
        }
      >
        <Field label="What happened?">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Spoke with owner. Needs reefer loads out of Atlanta." />
        </Field>
        <p className="mt-2 text-[11px] text-slate-500">The follow-up date moves 3 days ahead and the lead becomes Contacted if it was New.</p>
        {history.length > 0 && (
          <div className="mt-3">
            <p className="mb-1 text-[10px] uppercase tracking-[0.16em] text-orange-300">Previous history</p>
            <div className="space-y-1">
              {history.map((h) => (
                <div key={h.id} className="rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5 text-[11px] text-slate-400">
                  {h.action} · {fmtDateTime(h.created_at)} — {h.detail}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
