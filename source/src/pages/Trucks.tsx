import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Download } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, DataTable, PageHeader, RecordModal, SearchInput, Select, Stat, type FormField } from '../components/ui'
import { activeLoadForTruck, exportCSV, fmtDate, num } from '../lib/calc'
import { EQUIPMENT, TRUCK_STATUSES, type Truck } from '../lib/types'

const blank = {
  truck_number: '',
  vin: '',
  license_plate: '',
  equipment_type: 'Dry Van',
  trailer_type: '',
  current_city: '',
  current_state: '',
  carrier_id: '',
  driver_id: '',
  status: 'Available',
  eld_provider: '',
  insurance_expiry: '',
  notes: '',
}

export default function Trucks() {
  const { data, save, remove, can } = useStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [carrier, setCarrier] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Truck | null>(null)

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.trucks
      .filter((t) => !status || t.status === status)
      .filter((t) => !carrier || t.carrier_id === carrier)
      .filter((t) => !needle || [t.truck_number, t.vin, t.license_plate, t.current_city, t.current_state].join(' ').toLowerCase().includes(needle))
  }, [data.trucks, q, status, carrier])

  const fields: FormField[] = [
    { name: 'truck_number', label: 'Truck number', required: true },
    { name: 'vin', label: 'VIN' },
    { name: 'license_plate', label: 'License plate' },
    { name: 'equipment_type', label: 'Equipment type', type: 'select', options: EQUIPMENT.map((e) => ({ value: e, label: e })) },
    { name: 'trailer_type', label: 'Trailer type' },
    { name: 'status', label: 'Availability status', type: 'select', options: TRUCK_STATUSES.map((s) => ({ value: s, label: s })) },
    { name: 'current_city', label: 'Current city' },
    { name: 'current_state', label: 'Current state' },
    { name: 'carrier_id', label: 'Carrier', type: 'select', options: data.carriers.map((c) => ({ value: c.id, label: c.company_name })) },
    { name: 'driver_id', label: 'Driver', type: 'select', options: data.drivers.map((d) => ({ value: d.id, label: d.full_name })) },
    { name: 'eld_provider', label: 'ELD provider', hint: 'Motive, Samsara, other. Data link is optional.' },
    { name: 'insurance_expiry', label: 'Insurance expiry', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
  ]

  const initial = editing
    ? { ...editing, carrier_id: editing.carrier_id || '', driver_id: editing.driver_id || '', insurance_expiry: editing.insurance_expiry || '' }
    : blank

  const submit = async (values: Record<string, unknown>) => {
    const payload = {
      ...(editing || {}),
      ...values,
      carrier_id: (values.carrier_id as string) || null,
      driver_id: (values.driver_id as string) || null,
      insurance_expiry: (values.insurance_expiry as string) || null,
    } as Truck
    return save('trucks', payload)
  }

  const del = async (t: Truck) => {
    if (!window.confirm(`Delete truck ${t.truck_number}?`)) return
    const err = await remove('trucks', t.id)
    if (err) window.alert(err)
  }

  return (
    <div>
      <PageHeader
        title="Truck & Equipment"
        subtitle="Every truck with equipment, location, driver, ELD provider and availability."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('trucks', rows as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> CSV</Button>
            {can('trucks') && <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="h-4 w-4" /> Add truck</Button>}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Trucks" value={data.trucks.length} />
        <Stat label="Available / empty" value={data.trucks.filter((t) => ['Available', 'Empty'].includes(t.status)).length} tone="good" />
        <Stat label="In transit / loaded" value={data.trucks.filter((t) => ['In Transit', 'Loaded'].includes(t.status)).length} />
        <Stat label="Out of service" value={data.trucks.filter((t) => ['Out of Service', 'Maintenance'].includes(t.status)).length} tone="bad" />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Truck, VIN, plate, city…" className="w-full sm:w-64" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
          <option value="">All statuses</option>
          {TRUCK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="w-auto">
          <option value="">All carriers</option>
          {data.carriers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </Select>
      </div>

      <DataTable
        rows={rows}
        keyOf={(r) => r.id}
        empty="No trucks yet."
        columns={[
          {
            key: 'truck_number',
            label: 'Truck',
            render: (t) => (
              <div>
                <p className="font-medium text-white">{t.truck_number}</p>
                <p className="text-[11px] text-slate-500">{t.license_plate || 'no plate'} · {t.vin || 'no VIN'}</p>
              </div>
            ),
          },
          { key: 'carrier', label: 'Carrier', render: (t) => <span className="text-xs">{data.carriers.find((c) => c.id === t.carrier_id)?.company_name || '—'}</span> },
          { key: 'equipment_type', label: 'Equipment', render: (t) => <span className="text-xs">{t.equipment_type}<br /><span className="text-slate-500">{t.trailer_type || '—'}</span></span> },
          { key: 'location', label: 'Location', render: (t) => <span className="text-xs">{t.current_city || '—'}, {t.current_state || '—'}</span> },
          { key: 'driver', label: 'Driver', render: (t) => <span className="text-xs">{data.drivers.find((d) => d.id === t.driver_id)?.full_name || '—'}</span> },
          { key: 'status', label: 'Status', render: (t) => <Badge label={t.status} /> },
          {
            key: 'load',
            label: 'Open load',
            render: (t) => {
              const l = activeLoadForTruck(t.id, data.loads)
              return l ? <span className="text-xs text-orange-300">{l.load_number}</span> : <span className="text-xs text-slate-500">—</span>
            },
          },
          { key: 'eld', label: 'ELD', render: (t) => <span className="text-xs">{t.eld_provider || '—'}</span> },
          { key: 'insurance', label: 'Insurance', render: (t) => <span className="text-xs">{fmtDate(t.insurance_expiry)}</span> },
        ]}
        actions={(t) =>
          can('trucks') ? (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" onClick={() => { setEditing(t); setOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button size="sm" variant="danger" onClick={() => void del(t)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          ) : null
        }
      />

      <RecordModal open={open} wide title={editing ? `Edit ${editing.truck_number}` : 'Add truck'} fields={fields} initial={initial} onClose={() => setOpen(false)} onSubmit={submit} />
    </div>
  )
}
