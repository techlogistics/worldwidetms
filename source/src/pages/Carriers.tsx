import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Trash2, Download, Eye, ShieldAlert, CheckCircle2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Modal, PageHeader, RecordModal, SearchInput, Select, Stat, type FormField } from '../components/ui'
import { daysUntil, exportCSV, fmtDate, loadFinance, money, num } from '../lib/calc'
import { AUTHORITY_STATUSES, EQUIPMENT, type Carrier } from '../lib/types'

const blank = {
  company_name: '',
  mc_number: '',
  usdot_number: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  zip: '',
  equipment_types: [] as string[],
  trucks_count: 0,
  authority_status: 'Pending',
  insurance_expiry: '',
  dispatcher_id: '',
  notes: '',
  commission_pct: 6,
  onboarded: false,
}

export default function Carriers() {
  const { data, save, remove, can, profile } = useStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Carrier | null>(null)
  const [detail, setDetail] = useState<Carrier | null>(null)

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.carriers
      .filter((c) => !status || c.authority_status === status)
      .filter(
        (c) =>
          !needle ||
          [c.company_name, c.mc_number, c.usdot_number, c.contact_person, c.email, c.city, c.state]
            .join(' ')
            .toLowerCase()
            .includes(needle),
      )
  }, [data.carriers, q, status])

  const fields: FormField[] = [
    { name: 'company_name', label: 'Company name', required: true, span: 2 },
    { name: 'mc_number', label: 'MC number' },
    { name: 'usdot_number', label: 'USDOT number' },
    { name: 'contact_person', label: 'Contact person' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'address', label: 'Address', span: 2 },
    { name: 'city', label: 'City' },
    { name: 'state', label: 'State' },
    { name: 'zip', label: 'ZIP' },
    {
      name: 'equipment_types',
      label: 'Equipment (comma separated)',
      span: 2,
      hint: `Example: ${EQUIPMENT.slice(0, 3).join(', ')}`,
    },
    { name: 'trucks_count', label: 'Number of trucks', type: 'number' },
    { name: 'authority_status', label: 'Authority status', type: 'select', options: AUTHORITY_STATUSES.map((s) => ({ value: s, label: s })) },
    { name: 'insurance_expiry', label: 'Insurance expiry', type: 'date' },
    { name: 'commission_pct', label: 'Dispatch commission %', type: 'number' },
    {
      name: 'dispatcher_id',
      label: 'Assigned dispatcher',
      type: 'select',
      options: data.profiles
        .filter((p) => ['dispatcher', 'company_admin', 'super_admin', 'fleet_manager'].includes(p.role))
        .map((p) => ({ value: p.id, label: p.full_name })),
    },
    { name: 'onboarded', label: 'Onboarding complete', type: 'select', options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
  ]

  const initial = editing
    ? { ...editing, equipment_types: (editing.equipment_types || []).join(', '), onboarded: String(editing.onboarded), dispatcher_id: editing.dispatcher_id || '' }
    : { ...blank, dispatcher_id: profile?.role === 'dispatcher' ? profile.id : '' }

  const submit = async (values: Record<string, unknown>) => {
    const payload = {
      ...(editing || {}),
      ...values,
      equipment_types: String(values.equipment_types || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      trucks_count: num(values.trucks_count),
      commission_pct: num(values.commission_pct),
      onboarded: values.onboarded === 'true',
      dispatcher_id: (values.dispatcher_id as string) || null,
      insurance_expiry: (values.insurance_expiry as string) || null,
    } as Carrier
    return save('carriers', payload)
  }

  const del = async (c: Carrier) => {
    if (!window.confirm(`Delete carrier ${c.company_name}? Loads stay, but lose the carrier link.`)) return
    const err = await remove('carriers', c.id)
    if (err) window.alert(err)
  }

  const detailLoads = detail ? data.loads.filter((l) => l.carrier_id === detail.id) : []
  const detailRevenue = detailLoads.reduce((a, l) => a + num(l.gross_rate), 0)
  const detailProfit = detailLoads.reduce((a, l) => a + loadFinance(l).netProfit, 0)
  const detailDocs = detail ? data.documents.filter((d) => d.carrier_id === detail.id) : []
  const checklist = detail
    ? [
        { label: 'MC / USDOT recorded', done: !!(detail.mc_number && detail.usdot_number) },
        { label: 'Authority active', done: detail.authority_status === 'Active' },
        { label: 'Insurance on file and valid', done: !!detail.insurance_expiry && (daysUntil(detail.insurance_expiry) ?? -1) > 0 },
        { label: 'W-9 uploaded', done: detailDocs.some((d) => d.doc_type === 'W-9') },
        { label: 'Certificate of Insurance uploaded', done: detailDocs.some((d) => d.doc_type === 'Certificate of Insurance') },
        { label: 'Dispatch agreement uploaded', done: detailDocs.some((d) => d.doc_type === 'Dispatch Agreement') },
        { label: 'Dispatcher assigned', done: !!detail.dispatcher_id },
      ]
    : []

  return (
    <div>
      <PageHeader
        title="Carrier Management"
        subtitle="Independent carriers, authority, insurance and revenue in one directory."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('carriers', rows as unknown as Record<string, unknown>[])}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            {can('carriers') && <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="h-4 w-4" /> Add carrier</Button>}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Carriers" value={data.carriers.length} />
        <Stat label="Active authority" value={data.carriers.filter((c) => c.authority_status === 'Active').length} tone="good" />
        <Stat label="Insurance expiring ≤30d" value={data.carriers.filter((c) => { const d = daysUntil(c.insurance_expiry); return d !== null && d <= 30 }).length} tone="bad" />
        <Stat label="Trucks on file" value={data.trucks.length} />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, MC, USDOT…" className="w-full sm:w-72" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
          <option value="">All authority</option>
          {AUTHORITY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>

      <DataTable
        rows={rows}
        keyOf={(r) => r.id}
        empty="No carriers yet. Add your first carrier."
        columns={[
          {
            key: 'company_name',
            label: 'Carrier',
            render: (c) => (
              <div>
                <p className="font-medium text-white">{c.company_name}</p>
                <p className="text-[11px] text-slate-500">{c.contact_person || '—'} · {c.email || 'no email'}</p>
              </div>
            ),
          },
          { key: 'mc', label: 'MC / USDOT', render: (c) => <span className="text-xs">{c.mc_number || '—'}<br />{c.usdot_number || '—'}</span> },
          { key: 'equipment', label: 'Equipment', render: (c) => <span className="text-xs">{(c.equipment_types || []).join(', ') || '—'}</span> },
          { key: 'authority', label: 'Authority', render: (c) => <Badge label={c.authority_status} /> },
          {
            key: 'insurance',
            label: 'Insurance',
            render: (c) => {
              const d = daysUntil(c.insurance_expiry)
              return (
                <span className={d !== null && d <= 30 ? 'text-xs text-rose-300' : 'text-xs text-slate-300'}>
                  {fmtDate(c.insurance_expiry)}
                  {d !== null && d <= 30 && <ShieldAlert className="ml-1 inline h-3 w-3" />}
                </span>
              )
            },
          },
          { key: 'onboarded', label: 'Onboarding', render: (c) => (c.onboarded ? <Badge label="Complete" /> : <Badge label="Pending" />) },
        ]}
        actions={(c) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" title="View" onClick={() => setDetail(c)}><Eye className="h-3.5 w-3.5" /></Button>
            {can('carriers') && (
              <>
                <Button size="sm" variant="ghost" title="Edit" onClick={() => { setEditing(c); setOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="danger" title="Delete" onClick={() => void del(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </>
            )}
          </div>
        )}
      />

      <RecordModal
        open={open}
        wide
        title={editing ? `Edit ${editing.company_name}` : 'Add carrier'}
        fields={fields}
        initial={initial}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      />

      <Modal open={!!detail} wide title={detail?.company_name || ''} onClose={() => setDetail(null)}>
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Loads" value={detailLoads.length} />
              <Stat label="Revenue" value={money(detailRevenue)} tone="gold" />
              <Stat label="Net profit" value={money(detailProfit)} tone={detailProfit >= 0 ? 'good' : 'bad'} />
              <Stat label="Commission" value={`${detail.commission_pct}%`} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Card>
                <p className="mb-2 text-[10px] uppercase tracking-[0.16em] text-orange-300">Onboarding checklist</p>
                <ul className="space-y-1.5 text-xs">
                  {checklist.map((c) => (
                    <li key={c.label} className="flex items-center gap-2">
                      {c.done ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <span className="h-3.5 w-3.5 rounded-full border border-slate-600" />}
                      <span className={c.done ? 'text-slate-300' : 'text-slate-500'}>{c.label}</span>
                    </li>
                  ))}
                </ul>
                <Link to={`/documents?carrier=${detail.id}`} className="mt-3 inline-block text-[11px] text-orange-300">Upload carrier documents →</Link>
              </Card>
              <Card>
                <p className="mb-2 text-[10px] uppercase tracking-[0.16em] text-orange-300">Contact</p>
                <p className="text-sm text-white">{detail.contact_person || '—'}</p>
                <p className="text-xs text-slate-400">{detail.phone || '—'}</p>
                <p className="text-xs text-slate-400">{detail.email || '—'}</p>
                <p className="mt-2 text-xs text-slate-400">{detail.address}, {detail.city}, {detail.state} {detail.zip}</p>
                <p className="mt-2 text-xs text-slate-500">{detail.notes || 'No notes.'}</p>
              </Card>
            </div>
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-[0.16em] text-orange-300">Load history</p>
              <DataTable
                rows={detailLoads}
                keyOf={(l) => l.id}
                empty="No loads for this carrier yet."
                columns={[
                  { key: 'load_number', label: 'Load' },
                  { key: 'lane', label: 'Lane', render: (l) => `${l.pickup_city}, ${l.pickup_state} → ${l.delivery_city}, ${l.delivery_state}` },
                  { key: 'status', label: 'Status', render: (l) => <Badge label={l.status} /> },
                  { key: 'gross_rate', label: 'Rate', render: (l) => money(num(l.gross_rate)) },
                ]}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
