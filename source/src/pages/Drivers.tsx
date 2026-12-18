import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Download, ShieldAlert, Wallet } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Modal, PageHeader, RecordModal, SearchInput, Select, Stat, type FormField } from '../components/ui'
import { daysUntil, exportCSV, fmtDate, money, num } from '../lib/calc'
import { DRIVER_STATUSES, type Driver } from '../lib/types'

const blank = {
  full_name: '',
  phone: '',
  email: '',
  cdl_number: '',
  cdl_state: '',
  cdl_expiry: '',
  medical_card_expiry: '',
  carrier_id: '',
  truck_id: '',
  pay_type: 'Percentage',
  pay_rate: 25,
  availability: 'Available',
  notes: '',
}

export default function Drivers() {
  const { data, save, remove, can } = useStore()
  const [q, setQ] = useState('')
  const [availability, setAvailability] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Driver | null>(null)
  const [settle, setSettle] = useState<Driver | null>(null)

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.drivers
      .filter((d) => !availability || d.availability === availability)
      .filter((d) => !needle || [d.full_name, d.phone, d.email, d.cdl_number, d.cdl_state].join(' ').toLowerCase().includes(needle))
  }, [data.drivers, q, availability])

  const fields: FormField[] = [
    { name: 'full_name', label: 'Driver name', required: true, span: 2 },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'cdl_number', label: 'CDL number' },
    { name: 'cdl_state', label: 'CDL state' },
    { name: 'cdl_expiry', label: 'CDL expiry', type: 'date' },
    { name: 'medical_card_expiry', label: 'Medical card expiry', type: 'date' },
    { name: 'carrier_id', label: 'Carrier', type: 'select', options: data.carriers.map((c) => ({ value: c.id, label: c.company_name })) },
    { name: 'truck_id', label: 'Assigned truck', type: 'select', options: data.trucks.map((t) => ({ value: t.id, label: `${t.truck_number} (${t.equipment_type})` })) },
    { name: 'pay_type', label: 'Pay type', type: 'select', options: ['Percentage', 'Per Mile', 'Flat'].map((p) => ({ value: p, label: p })) },
    { name: 'pay_rate', label: 'Pay rate', type: 'number', hint: 'Percent, dollars per mile or flat dollars.' },
    { name: 'availability', label: 'Availability', type: 'select', options: DRIVER_STATUSES.map((s) => ({ value: s, label: s })) },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
  ]

  const initial = editing
    ? { ...editing, carrier_id: editing.carrier_id || '', truck_id: editing.truck_id || '', cdl_expiry: editing.cdl_expiry || '', medical_card_expiry: editing.medical_card_expiry || '' }
    : blank

  const submit = async (values: Record<string, unknown>) => {
    const payload = {
      ...(editing || {}),
      ...values,
      pay_rate: num(values.pay_rate),
      carrier_id: (values.carrier_id as string) || null,
      truck_id: (values.truck_id as string) || null,
      cdl_expiry: (values.cdl_expiry as string) || null,
      medical_card_expiry: (values.medical_card_expiry as string) || null,
    } as Driver
    return save('drivers', payload)
  }

  const del = async (d: Driver) => {
    if (!window.confirm(`Delete driver ${d.full_name}?`)) return
    const err = await remove('drivers', d.id)
    if (err) window.alert(err)
  }

  const driverLoads = settle ? data.loads.filter((l) => l.driver_id === settle.id) : []
  const driverPay = driverLoads.reduce((a, l) => a + num(l.driver_pay), 0)
  const paidLoads = driverLoads.filter((l) => l.status === 'Paid')
  const pendingPay = driverLoads.filter((l) => l.status !== 'Paid').reduce((a, l) => a + num(l.driver_pay), 0)

  return (
    <div>
      <PageHeader
        title="Driver Management"
        subtitle="Profiles, CDL and medical records, availability, pay and settlements."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('drivers', rows as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> CSV</Button>
            {can('drivers') && <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="h-4 w-4" /> Add driver</Button>}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Drivers" value={data.drivers.length} />
        <Stat label="Available" value={data.drivers.filter((d) => d.availability === 'Available').length} tone="good" />
        <Stat label="CDL expiring ≤30d" value={data.drivers.filter((d) => { const x = daysUntil(d.cdl_expiry); return x !== null && x <= 30 }).length} tone="bad" />
        <Stat label="Medical expiring ≤30d" value={data.drivers.filter((d) => { const x = daysUntil(d.medical_card_expiry); return x !== null && x <= 30 }).length} tone="bad" />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Name, phone, CDL…" className="w-full sm:w-64" />
        <Select value={availability} onChange={(e) => setAvailability(e.target.value)} className="w-auto">
          <option value="">All availability</option>
          {DRIVER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>

      <DataTable
        rows={rows}
        keyOf={(r) => r.id}
        empty="No drivers yet."
        columns={[
          {
            key: 'full_name',
            label: 'Driver',
            render: (d) => (
              <div>
                <p className="font-medium text-white">{d.full_name}</p>
                <p className="text-[11px] text-slate-500">{d.phone || '—'} · {d.email || '—'}</p>
              </div>
            ),
          },
          { key: 'carrier', label: 'Carrier', render: (d) => <span className="text-xs">{data.carriers.find((c) => c.id === d.carrier_id)?.company_name || '—'}</span> },
          { key: 'truck', label: 'Truck', render: (d) => <span className="text-xs">{data.trucks.find((t) => t.id === d.truck_id)?.truck_number || '—'}</span> },
          {
            key: 'cdl',
            label: 'CDL',
            render: (d) => {
              const x = daysUntil(d.cdl_expiry)
              return (
                <span className={x !== null && x <= 30 ? 'text-xs text-rose-300' : 'text-xs'}>
                  {d.cdl_number || '—'} ({d.cdl_state || '—'})<br />{fmtDate(d.cdl_expiry)}
                  {x !== null && x <= 30 && <ShieldAlert className="ml-1 inline h-3 w-3" />}
                </span>
              )
            },
          },
          {
            key: 'medical',
            label: 'Medical card',
            render: (d) => {
              const x = daysUntil(d.medical_card_expiry)
              return <span className={x !== null && x <= 30 ? 'text-xs text-rose-300' : 'text-xs'}>{fmtDate(d.medical_card_expiry)}</span>
            },
          },
          { key: 'pay', label: 'Pay', render: (d) => <span className="text-xs">{d.pay_type}<br />{d.pay_type === 'Percentage' ? `${d.pay_rate}%` : d.pay_type === 'Per Mile' ? `$${d.pay_rate}/mi` : money(d.pay_rate)}</span> },
          { key: 'availability', label: 'Availability', render: (d) => <Badge label={d.availability} /> },
        ]}
        actions={(d) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" title="Settlement" onClick={() => setSettle(d)}><Wallet className="h-3.5 w-3.5" /></Button>
            {can('drivers') && (
              <>
                <Button size="sm" variant="ghost" onClick={() => { setEditing(d); setOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="danger" onClick={() => void del(d)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </>
            )}
          </div>
        )}
      />

      <RecordModal open={open} wide title={editing ? `Edit ${editing.full_name}` : 'Add driver'} fields={fields} initial={initial} onClose={() => setOpen(false)} onSubmit={submit} />

      <Modal open={!!settle} wide title={`Settlement — ${settle?.full_name || ''}`} onClose={() => setSettle(null)}>
        {settle && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Loads" value={driverLoads.length} />
              <Stat label="Total driver pay" value={money(driverPay)} tone="gold" />
              <Stat label="Paid loads" value={paidLoads.length} tone="good" />
              <Stat label="Pending pay" value={money(pendingPay)} tone={pendingPay ? 'bad' : 'good'} />
            </div>
            <DataTable
              rows={driverLoads}
              keyOf={(l) => l.id}
              empty="No loads assigned to this driver."
              columns={[
                { key: 'load_number', label: 'Load' },
                { key: 'lane', label: 'Lane', render: (l) => `${l.pickup_city} → ${l.delivery_city}` },
                { key: 'status', label: 'Status', render: (l) => <Badge label={l.status} /> },
                { key: 'driver_pay', label: 'Driver pay', render: (l) => money(num(l.driver_pay)) },
              ]}
            />
            <Card>
              <p className="text-xs text-slate-400">
                Driver pay is taken from each load record. Change it on the load. Pay history updates automatically.
              </p>
            </Card>
          </div>
        )}
      </Modal>
    </div>
  )
}
