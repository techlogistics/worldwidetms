import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Copy, Pencil, Trash2, Download, CalendarDays, List, FileText, ChevronLeft, ChevronRight } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, PageHeader, SearchInput, Select, Tabs, cx } from '../components/ui'
import LoadForm from './LoadForm'
import { exportCSV, fmtDate, loadFinance, money, num } from '../lib/calc'
import { EQUIPMENT, LOAD_STATUSES, type Load } from '../lib/types'

export default function Loads() {
  const { data, profile, remove, save, can } = useStore()
  const [view, setView] = useState('List')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [carrier, setCarrier] = useState('')
  const [equipment, setEquipment] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Partial<Load> | null>(null)
  const [month, setMonth] = useState(() => new Date())

  const myDriver = data.drivers.find((d) => d.profile_id === profile?.id)
  const roleFiltered = useMemo(() => {
    if (profile?.role === 'driver' && myDriver) return data.loads.filter((l) => l.driver_id === myDriver.id)
    if (profile?.role === 'carrier_user' && profile.carrier_ids?.length)
      return data.loads.filter((l) => l.carrier_id && profile.carrier_ids.includes(l.carrier_id))
    return data.loads
  }, [data.loads, profile, myDriver])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return roleFiltered
      .filter((l) => !status || l.status === status)
      .filter((l) => !carrier || l.carrier_id === carrier)
      .filter((l) => !equipment || l.equipment === equipment)
      .filter(
        (l) =>
          !needle ||
          [l.load_number, l.broker_name, l.pickup_city, l.pickup_state, l.delivery_city, l.delivery_state, l.commodity]
            .join(' ')
            .toLowerCase()
            .includes(needle),
      )
      .sort((a, b) => (b.pickup_date || '').localeCompare(a.pickup_date || ''))
  }, [roleFiltered, q, status, carrier, equipment])

  const totals = useMemo(() => {
    const gross = rows.reduce((a, l) => a + num(l.gross_rate), 0)
    const miles = rows.reduce((a, l) => a + loadFinance(l).totalMiles, 0)
    return { gross, miles, rpm: miles ? gross / miles : 0 }
  }, [rows])

  const openNew = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const openEdit = (l: Load) => {
    setEditing(l)
    setFormOpen(true)
  }
  const duplicate = async (l: Load) => {
    const copy: Partial<Load> = {
      ...l,
      id: undefined,
      load_number: '',
      status: 'New',
      truck_id: null,
      driver_id: null,
      created_at: undefined,
    }
    setEditing(copy)
    setFormOpen(true)
  }
  const del = async (l: Load) => {
    if (!window.confirm(`Delete load ${l.load_number}? This cannot be undone.`)) return
    const err = await remove('loads', l.id)
    if (err) window.alert(err)
  }
  const quickStatus = async (l: Load, next: string) => {
    const err = await save('loads', { ...l, status: next as Load['status'] })
    if (err) window.alert(err)
  }

  const truckName = (id: string | null) => data.trucks.find((t) => t.id === id)?.truck_number || '—'
  const driverName = (id: string | null) => data.drivers.find((d) => d.id === id)?.full_name || '—'

  return (
    <div>
      <PageHeader
        title="Load Management"
        subtitle="Every load with broker, lane, rate, RPM, assignment and paperwork status."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('loads', rows as unknown as Record<string, unknown>[])}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            {can('loads') && <Button size="sm" onClick={openNew}><Plus className="h-4 w-4" /> Add load</Button>}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Card className="p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Loads shown</p><p className="font-display text-xl font-semibold text-white">{rows.length}</p></Card>
        <Card className="p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Gross rate</p><p className="font-display text-xl font-semibold text-[#EBD6A9]">{money(totals.gross)}</p></Card>
        <Card className="p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Total miles</p><p className="font-display text-xl font-semibold text-white">{totals.miles.toLocaleString()}</p></Card>
        <Card className="p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">Average RPM</p><p className="font-display text-xl font-semibold text-orange-300">${totals.rpm.toFixed(2)}</p></Card>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search load, broker, city…" className="w-full sm:w-64" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
          <option value="">All statuses</option>
          {LOAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="w-auto">
          <option value="">All carriers</option>
          {data.carriers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </Select>
        <Select value={equipment} onChange={(e) => setEquipment(e.target.value)} className="w-auto">
          <option value="">All equipment</option>
          {EQUIPMENT.map((e) => <option key={e} value={e}>{e}</option>)}
        </Select>
        <div className="ml-auto"><Tabs tabs={['List', 'Calendar']} active={view} onChange={setView} /></div>
      </div>

      {view === 'List' ? (
        <DataTable
          rows={rows}
          keyOf={(r) => r.id}
          empty="No loads match these filters."
          columns={[
            {
              key: 'load_number',
              label: 'Load ID',
              render: (l) => (
                <div>
                  <p className="font-medium text-white">{l.load_number}</p>
                  <p className="text-[11px] text-slate-500">{l.broker_name || 'No broker'}</p>
                </div>
              ),
            },
            {
              key: 'lane',
              label: 'Lane',
              render: (l) => (
                <div className="text-xs">
                  <p className="text-slate-200">{l.pickup_city}, {l.pickup_state} → {l.delivery_city}, {l.delivery_state}</p>
                  <p className="text-slate-500">{fmtDate(l.pickup_date)} — {fmtDate(l.delivery_date)}</p>
                </div>
              ),
            },
            { key: 'equipment', label: 'Equipment' },
            {
              key: 'miles',
              label: 'Miles / RPM',
              render: (l) => {
                const f = loadFinance(l)
                return (
                  <div className="text-xs">
                    <p>{f.totalMiles.toLocaleString()} mi</p>
                    <p className="text-orange-300">${f.rpm.toFixed(2)}/mi</p>
                  </div>
                )
              },
            },
            { key: 'gross_rate', label: 'Rate', render: (l) => <span className="font-medium text-white">{money(num(l.gross_rate))}</span> },
            {
              key: 'status',
              label: 'Status',
              render: (l) =>
                can('loads') ? (
                  <select
                    value={l.status}
                    onChange={(e) => void quickStatus(l, e.target.value)}
                    className="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-xs text-slate-200"
                  >
                    {LOAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                ) : (
                  <Badge label={l.status} />
                ),
            },
            {
              key: 'assign',
              label: 'Truck / Driver',
              render: (l) => (
                <div className="text-xs">
                  <p>{truckName(l.truck_id)}</p>
                  <p className="text-slate-500">{driverName(l.driver_id)}</p>
                </div>
              ),
            },
          ]}
          actions={(l) => (
            <div className="flex justify-end gap-1">
              <Link to={`/documents?load=${l.id}`} title="Documents">
                <Button size="sm" variant="ghost"><FileText className="h-3.5 w-3.5" /></Button>
              </Link>
              {can('loads') && (
                <>
                  <Button size="sm" variant="ghost" title="Edit" onClick={() => openEdit(l)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" title="Duplicate" onClick={() => void duplicate(l)}><Copy className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="danger" title="Delete" onClick={() => void del(l)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </>
              )}
            </div>
          )}
        />
      ) : (
        <LoadCalendar month={month} setMonth={setMonth} loads={rows} onPick={openEdit} />
      )}

      <LoadForm open={formOpen} initial={editing} onClose={() => setFormOpen(false)} />
    </div>
  )
}

function LoadCalendar({
  month,
  setMonth,
  loads,
  onPick,
}: {
  month: Date
  setMonth: (d: Date) => void
  loads: Load[]
  onPick: (l: Load) => void
}) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const startDay = (first.getDay() + 6) % 7
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(startDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const iso = (day: number) =>
    `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
          <CalendarDays className="h-4 w-4 text-orange-400" />
          {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </h2>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft className="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" onClick={() => setMonth(new Date())}>Today</Button>
          <Button size="sm" variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] uppercase tracking-[0.14em] text-slate-500">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          const dayLoads = day ? loads.filter((l) => (l.pickup_date || '').slice(0, 10) === iso(day)) : []
          return (
            <div
              key={i}
              className={cx(
                'min-h-[86px] rounded-lg border p-1.5 text-left',
                day ? 'border-white/10 bg-white/[0.025]' : 'border-transparent',
              )}
            >
              {day && (
                <>
                  <p className="text-[11px] text-slate-400">{day}</p>
                  <div className="mt-1 space-y-1">
                    {dayLoads.slice(0, 3).map((l) => (
                      <button
                        key={l.id}
                        onClick={() => onPick(l)}
                        className="block w-full truncate rounded bg-orange-500/15 px-1.5 py-0.5 text-left text-[10px] text-orange-200 hover:bg-orange-500/25"
                        title={`${l.load_number} ${l.pickup_city} → ${l.delivery_city}`}
                      >
                        {l.load_number}
                      </button>
                    ))}
                    {dayLoads.length > 3 && <p className="text-[10px] text-slate-500">+{dayLoads.length - 3} more</p>}
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Loads are placed on their pickup date. Click a load to open it.</p>
    </Card>
  )
}
