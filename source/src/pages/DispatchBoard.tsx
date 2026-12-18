import { useMemo, useState } from 'react'
import { AlertTriangle, MapPin, Plus, RefreshCw, Truck as TruckIcon, UserCheck } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Field, Modal, PageHeader, SearchInput, Select, Stat, cx } from '../components/ui'
import LoadForm from './LoadForm'
import { activeLoadForTruck, fmtDate, loadFinance, money, num, truckConflicts } from '../lib/calc'
import { ACTIVE_LOAD_STATUSES, EQUIPMENT, TRUCK_STATUSES, type Load, type Truck } from '../lib/types'

export default function DispatchBoard() {
  const { data, save, can } = useStore()
  const [q, setQ] = useState('')
  const [dispatcher, setDispatcher] = useState('')
  const [carrier, setCarrier] = useState('')
  const [state, setState] = useState('')
  const [equipment, setEquipment] = useState('')
  const [assignLoad, setAssignLoad] = useState<Load | null>(null)
  const [assignTruck, setAssignTruck] = useState('')
  const [assignDriver, setAssignDriver] = useState('')
  const [locTruck, setLocTruck] = useState<Truck | null>(null)
  const [locCity, setLocCity] = useState('')
  const [locState, setLocState] = useState('')
  const [locStatus, setLocStatus] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Partial<Load> | null>(null)

  const conflicts = useMemo(() => truckConflicts(data.loads, data.trucks), [data.loads, data.trucks])
  const unassigned = data.loads.filter((l) => !l.truck_id && ACTIVE_LOAD_STATUSES.includes(l.status))
  const availableTrucks = data.trucks.filter((t) => ['Available', 'Empty'].includes(t.status))

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.trucks
      .filter((t) => !carrier || t.carrier_id === carrier)
      .filter((t) => !state || t.current_state === state)
      .filter((t) => !equipment || t.equipment_type === equipment)
      .map((truck) => {
        const load = activeLoadForTruck(truck.id, data.loads)
        const carrierName = data.carriers.find((c) => c.id === truck.carrier_id)?.company_name || '—'
        const driver = data.drivers.find((d) => d.id === truck.driver_id)
        const dispatcherProfile = data.profiles.find((p) => p.id === load?.dispatcher_id)
        return { truck, load, carrierName, driver, dispatcherName: dispatcherProfile?.full_name || '—' }
      })
      .filter((r) => !dispatcher || r.load?.dispatcher_id === dispatcher)
      .filter(
        (r) =>
          !needle ||
          [r.truck.truck_number, r.carrierName, r.driver?.full_name, r.truck.current_city, r.load?.load_number]
            .join(' ')
            .toLowerCase()
            .includes(needle),
      )
  }, [data.trucks, data.loads, data.carriers, data.drivers, data.profiles, q, dispatcher, carrier, state, equipment])

  const openAssign = (load: Load) => {
    setAssignLoad(load)
    setAssignTruck(load.truck_id || '')
    setAssignDriver(load.driver_id || '')
  }

  const doAssign = async () => {
    if (!assignLoad) return
    const truck = data.trucks.find((t) => t.id === assignTruck)
    const conflict = truck
      ? data.loads.find(
          (l) => l.id !== assignLoad.id && l.truck_id === truck.id && ACTIVE_LOAD_STATUSES.includes(l.status),
        )
      : null
    if (conflict) {
      const ok = window.confirm(
        `Conflict: truck ${truck?.truck_number} already has open load ${conflict.load_number}. Assign anyway?`,
      )
      if (!ok) return
    }
    const err = await save('loads', {
      ...assignLoad,
      truck_id: assignTruck || null,
      driver_id: assignDriver || null,
      carrier_id: truck?.carrier_id || assignLoad.carrier_id,
      status: assignLoad.status === 'New' || assignLoad.status === 'Available' ? 'Booked' : assignLoad.status,
    })
    if (err) return window.alert(err)
    if (truck && ['Available', 'Empty'].includes(truck.status)) {
      await save('trucks', { ...truck, status: 'Booked' })
    }
    setAssignLoad(null)
  }

  const saveLocation = async () => {
    if (!locTruck) return
    const err = await save('trucks', {
      ...locTruck,
      current_city: locCity,
      current_state: locState.toUpperCase(),
      status: (locStatus || locTruck.status) as Truck['status'],
    })
    if (err) return window.alert(err)
    setLocTruck(null)
  }

  return (
    <div>
      <PageHeader
        title="Dispatch Board"
        subtitle="Trucks, drivers, loads and locations on one screen. Conflicts are checked before every assignment."
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => window.location.reload()}><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
            {can('loads') && <Button size="sm" onClick={() => { setEditing(null); setFormOpen(true) }}><Plus className="h-4 w-4" /> New load</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Available trucks" value={availableTrucks.length} icon={<TruckIcon className="h-4 w-4" />} tone="good" />
        <Stat label="Open loads" value={data.loads.filter((l) => ACTIVE_LOAD_STATUSES.includes(l.status)).length} />
        <Stat label="Unassigned loads" value={unassigned.length} tone={unassigned.length ? 'bad' : 'default'} />
        <Stat label="Conflicts" value={conflicts.length} tone={conflicts.length ? 'bad' : 'good'} />
      </div>

      {conflicts.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Load conflict alert</p>
          <ul className="mt-1 list-inside list-disc">{conflicts.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Truck, driver, load, city…" className="w-full sm:w-60" />
        <Select value={dispatcher} onChange={(e) => setDispatcher(e.target.value)} className="w-auto">
          <option value="">All dispatchers</option>
          {data.profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </Select>
        <Select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="w-auto">
          <option value="">All carriers</option>
          {data.carriers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </Select>
        <Select value={state} onChange={(e) => setState(e.target.value)} className="w-auto">
          <option value="">All states</option>
          {[...new Set(data.trucks.map((t) => t.current_state).filter(Boolean))].sort().map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={equipment} onChange={(e) => setEquipment(e.target.value)} className="w-auto">
          <option value="">All equipment</option>
          {EQUIPMENT.map((e) => <option key={e} value={e}>{e}</option>)}
        </Select>
      </div>

      <div className="mt-3">
        <DataTable
          rows={rows}
          keyOf={(r) => r.truck.id}
          empty="No trucks match these filters."
          columns={[
            {
              key: 'truck',
              label: 'Truck / Carrier',
              render: (r) => (
                <div>
                  <p className="font-medium text-white">{r.truck.truck_number}</p>
                  <p className="text-[11px] text-slate-500">{r.carrierName}</p>
                </div>
              ),
            },
            { key: 'driver', label: 'Driver', render: (r) => r.driver?.full_name || <span className="text-slate-500">No driver</span> },
            {
              key: 'location',
              label: 'Location',
              render: (r) => (
                <span className="text-xs">{r.truck.current_city || '—'}, {r.truck.current_state || '—'}</span>
              ),
            },
            { key: 'equipment', label: 'Equipment', render: (r) => <span className="text-xs">{r.truck.equipment_type}</span> },
            { key: 'status', label: 'Truck status', render: (r) => <Badge label={r.truck.status} /> },
            {
              key: 'load',
              label: 'Assigned load',
              render: (r) =>
                r.load ? (
                  <div className="text-xs">
                    <p className="font-medium text-white">{r.load.load_number}</p>
                    <p className="text-slate-400">{r.load.pickup_city}, {r.load.pickup_state} → {r.load.delivery_city}, {r.load.delivery_state}</p>
                    <p className="text-slate-500">{fmtDate(r.load.pickup_date)} · {money(num(r.load.gross_rate))} · ${loadFinance(r.load).rpm.toFixed(2)}/mi</p>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">No open load</span>
                ),
            },
            { key: 'loadStatus', label: 'Load status', render: (r) => (r.load ? <Badge label={r.load.status} /> : '—') },
            { key: 'dispatcher', label: 'Dispatcher', render: (r) => <span className="text-xs">{r.dispatcherName}</span> },
          ]}
          actions={(r) => (
            <div className="flex justify-end gap-1">
              {r.load && can('loads') && (
                <Button size="sm" variant="ghost" title="Open load" onClick={() => { setEditing(r.load!); setFormOpen(true) }}>
                  Edit
                </Button>
              )}
              {can('trucks') && (
                <Button
                  size="sm"
                  variant="ghost"
                  title="Update location"
                  onClick={() => {
                    setLocTruck(r.truck)
                    setLocCity(r.truck.current_city)
                    setLocState(r.truck.current_state)
                    setLocStatus(r.truck.status)
                  }}
                >
                  <MapPin className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Unassigned loads</h2>
          <p className="mb-3 text-xs text-slate-400">Booked or open loads with no truck yet. Assign a truck and driver to dispatch.</p>
          <div className="space-y-2">
            {unassigned.length === 0 && <p className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-4 text-xs text-slate-500">Every open load has a truck.</p>}
            {unassigned.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">{l.load_number} <Badge label={l.status} className="ml-1" /></p>
                  <p className="truncate text-[11px] text-slate-400">
                    {l.pickup_city}, {l.pickup_state} → {l.delivery_city}, {l.delivery_state} · {l.equipment} · {money(num(l.gross_rate))}
                  </p>
                </div>
                {can('loads') && (
                  <Button size="sm" variant="soft" onClick={() => openAssign(l)}><UserCheck className="h-3.5 w-3.5" /> Assign</Button>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Next load planning</h2>
          <p className="mb-3 text-xs text-slate-400">
            Trucks that deliver soon, with the city they end in. Search that area for a reload to cut deadhead miles.
          </p>
          <div className="space-y-2">
            {data.loads
              .filter((l) => ['In Transit', 'At Delivery', 'Loaded'].includes(l.status))
              .sort((a, b) => (a.delivery_date || '').localeCompare(b.delivery_date || ''))
              .slice(0, 6)
              .map((l) => {
                const truck = data.trucks.find((t) => t.id === l.truck_id)
                return (
                  <div key={l.id} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                    <p className="text-sm text-white">{truck?.truck_number || 'No truck'} → {l.delivery_city}, {l.delivery_state}</p>
                    <p className="text-slate-400">Delivers {fmtDate(l.delivery_date)} · {l.equipment} · {l.load_number}</p>
                  </div>
                )
              })}
            {!data.loads.some((l) => ['In Transit', 'At Delivery', 'Loaded'].includes(l.status)) && (
              <p className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-4 text-xs text-slate-500">No truck is rolling right now.</p>
            )}
          </div>
        </Card>
      </div>

      <Modal
        open={!!assignLoad}
        title={`Assign load ${assignLoad?.load_number || ''}`}
        onClose={() => setAssignLoad(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignLoad(null)}>Cancel</Button>
            <Button onClick={doAssign}>Assign</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Truck">
            <Select
              value={assignTruck}
              onChange={(e) => {
                setAssignTruck(e.target.value)
                const t = data.trucks.find((x) => x.id === e.target.value)
                if (t?.driver_id) setAssignDriver(t.driver_id)
              }}
            >
              <option value="">— choose truck —</option>
              {data.trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.truck_number} — {t.equipment_type} — {t.current_city}, {t.current_state} ({t.status})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Driver">
            <Select value={assignDriver} onChange={(e) => setAssignDriver(e.target.value)}>
              <option value="">— choose driver —</option>
              {data.drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name} ({d.availability})</option>)}
            </Select>
          </Field>
        </div>
        <p className={cx('mt-3 text-[11px]', 'text-slate-500')}>
          The load moves to Booked if it was New or Available. Truck status changes to Booked when it was free.
        </p>
      </Modal>

      <Modal
        open={!!locTruck}
        title={`Update location — ${locTruck?.truck_number || ''}`}
        onClose={() => setLocTruck(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLocTruck(null)}>Cancel</Button>
            <Button onClick={saveLocation}>Save</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="City"><input value={locCity} onChange={(e) => setLocCity(e.target.value)} className="w-full rounded-xl border border-white/12 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-100" /></Field>
          <Field label="State"><input value={locState} maxLength={2} onChange={(e) => setLocState(e.target.value.toUpperCase())} className="w-full rounded-xl border border-white/12 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-100" /></Field>
          <Field label="Status">
            <Select value={locStatus} onChange={(e) => setLocStatus(e.target.value)}>
              {TRUCK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Manual update. No GPS data is shown unless an ELD provider is connected.</p>
      </Modal>

      <LoadForm open={formOpen} initial={editing} onClose={() => setFormOpen(false)} />
    </div>
  )
}
