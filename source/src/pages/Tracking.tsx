import { useMemo, useState } from 'react'
import { MapPin, Clock, AlertTriangle, Link2, Copy, Radio } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Stat } from '../components/ui'
import { fmtDate, fmtDateTime, num } from '../lib/calc'
import { ACTIVE_LOAD_STATUSES, type Load, type Truck } from '../lib/types'

export default function Tracking() {
  const { data, save, can } = useStore()
  const [update, setUpdate] = useState<Load | null>(null)
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [status, setStatus] = useState('')
  const [share, setShare] = useState<Load | null>(null)
  const [provider, setProvider] = useState('')

  const active = useMemo(
    () => data.loads.filter((l) => ACTIVE_LOAD_STATUSES.includes(l.status)),
    [data.loads],
  )

  const late = useMemo(() => {
    const now = new Date()
    return active.filter((l) => {
      if (!l.delivery_date) return false
      const due = new Date(`${l.delivery_date}T${l.delivery_time || '23:59'}`)
      return due.getTime() < now.getTime()
    })
  }, [active])

  const openUpdate = (l: Load) => {
    const truck = data.trucks.find((t) => t.id === l.truck_id)
    setUpdate(l)
    setCity(truck?.current_city || l.pickup_city)
    setState(truck?.current_state || l.pickup_state)
    setStatus(l.status)
  }

  const saveUpdate = async () => {
    if (!update) return
    const truck = data.trucks.find((t) => t.id === update.truck_id)
    if (truck) {
      const err = await save('trucks', {
        ...truck,
        current_city: city,
        current_state: state.toUpperCase(),
        status: status === 'In Transit' ? 'In Transit' : status === 'At Delivery' ? 'Loaded' : truck.status,
      })
      if (err) return window.alert(err)
    }
    const err = await save('loads', { ...update, status: status as Load['status'] })
    if (err) return window.alert(err)
    setUpdate(null)
  }

  const trackingLink = share
    ? `${window.location.href.split('#')[0]}#/tracking?load=${share.id}`
    : ''

  return (
    <div>
      <PageHeader
        title="Tracking & Route"
        subtitle="Manual location updates by default. ELD and GPS links are optional and must be connected first."
        actions={
          <Select value={provider} onChange={(e) => setProvider(e.target.value)} className="w-auto">
            <option value="">ELD provider (optional)</option>
            <option value="Motive">Motive</option>
            <option value="Samsara">Samsara</option>
            <option value="Other">Other</option>
          </Select>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Rolling loads" value={active.length} icon={<Radio className="h-4 w-4" />} />
        <Stat label="Late deliveries" value={late.length} tone={late.length ? 'bad' : 'good'} icon={<AlertTriangle className="h-4 w-4" />} />
        <Stat label="Trucks with ELD" value={data.trucks.filter((t) => t.eld_provider).length} />
        <Stat label="Tracking mode" value="Manual" sub="No live GPS shown" />
      </div>

      {provider && (
        <Card className="mt-3">
          <p className="text-sm text-white">{provider} integration is prepared, not connected.</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            This build does not call a paid ELD API. To connect {provider}, add a server-side function that holds the
            provider key and writes truck location and load status into Supabase. Never put an ELD key in the browser.
            Until then, use manual updates below.
          </p>
        </Card>
      )}

      {late.length > 0 && (
        <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Delay alert</p>
          <ul className="mt-1 list-inside list-disc">
            {late.map((l) => (
              <li key={l.id}>
                {l.load_number} was due {fmtDate(l.delivery_date)} {l.delivery_time} at {l.delivery_city}, {l.delivery_state}.
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-3">
        <DataTable
          rows={active}
          keyOf={(l) => l.id}
          empty="No rolling loads. Book a load to start tracking."
          columns={[
            { key: 'load_number', label: 'Load', render: (l) => <span className="font-medium text-white">{l.load_number}</span> },
            {
              key: 'truck',
              label: 'Truck / driver',
              render: (l) => {
                const t = data.trucks.find((x) => x.id === l.truck_id)
                const d = data.drivers.find((x) => x.id === l.driver_id)
                return <span className="text-xs">{t?.truck_number || '—'}<br /><span className="text-slate-500">{d?.full_name || '—'}</span></span>
              },
            },
            {
              key: 'location',
              label: 'Last known location',
              render: (l) => {
                const t = data.trucks.find((x) => x.id === l.truck_id)
                return (
                  <span className="flex items-center gap-1 text-xs">
                    <MapPin className="h-3 w-3 text-orange-400" />
                    {t?.current_city || '—'}, {t?.current_state || '—'}
                  </span>
                )
              },
            },
            { key: 'lane', label: 'Route', render: (l) => <span className="text-xs">{l.pickup_city}, {l.pickup_state} → {l.delivery_city}, {l.delivery_state}</span> },
            {
              key: 'eta',
              label: 'ETA',
              render: (l) => (
                <span className="flex items-center gap-1 text-xs">
                  <Clock className="h-3 w-3 text-slate-400" />
                  {fmtDate(l.delivery_date)} {l.delivery_time || ''}
                </span>
              ),
            },
            { key: 'status', label: 'Status', render: (l) => <Badge label={l.status} /> },
            {
              key: 'progress',
              label: 'Progress',
              render: (l) => {
                const order = ['Booked', 'Dispatched', 'At Pickup', 'Loaded', 'In Transit', 'At Delivery', 'Delivered']
                const idx = Math.max(0, order.indexOf(l.status))
                const pct = Math.round((idx / (order.length - 1)) * 100)
                return (
                  <div className="w-28">
                    <div className="h-1.5 rounded-full bg-white/10">
                      <div className="h-1.5 rounded-full bg-orange-500" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">{pct}%</p>
                  </div>
                )
              },
            },
          ]}
          actions={(l) => (
            <div className="flex justify-end gap-1">
              {can('loads') && <Button size="sm" variant="ghost" onClick={() => openUpdate(l)}>Update</Button>}
              <Button size="sm" variant="ghost" title="Tracking link" onClick={() => setShare(l)}><Link2 className="h-3.5 w-3.5" /></Button>
            </div>
          )}
        />
      </div>

      <Card className="mt-3">
        <h2 className="mb-2 font-display text-sm font-semibold text-white">Tracking history</h2>
        <div className="space-y-1.5">
          {data.activity
            .filter((a) => a.entity === 'loads')
            .slice(0, 10)
            .map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-1.5 text-xs">
                <span className="text-slate-300">{a.action} — {a.detail}</span>
                <span className="text-slate-500">{fmtDateTime(a.created_at)} · {a.actor_email}</span>
              </div>
            ))}
          {!data.activity.length && <p className="text-xs text-slate-500">No history yet.</p>}
        </div>
      </Card>

      <Modal
        open={!!update}
        title={`Update location — ${update?.load_number || ''}`}
        onClose={() => setUpdate(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUpdate(null)}>Cancel</Button>
            <Button onClick={saveUpdate}>Save update</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="City"><Input value={city} onChange={(e) => setCity(e.target.value)} /></Field>
          <Field label="State"><Input value={state} maxLength={2} onChange={(e) => setState(e.target.value.toUpperCase())} /></Field>
          <Field label="Load status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              {['Booked', 'Dispatched', 'At Pickup', 'Loaded', 'In Transit', 'At Delivery', 'Delivered'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">This is a manual check call. The truck location and load status update together.</p>
      </Modal>

      <Modal
        open={!!share}
        title="Driver / broker tracking link"
        onClose={() => setShare(null)}
        footer={<Button variant="ghost" onClick={() => setShare(null)}>Close</Button>}
      >
        <p className="text-sm text-slate-300">Share this link with the driver or broker for load {share?.load_number}.</p>
        <div className="mt-2 flex gap-2">
          <Input readOnly value={trackingLink} />
          <Button
            variant="ghost"
            onClick={() => {
              void navigator.clipboard?.writeText(trackingLink)
            }}
          >
            <Copy className="h-4 w-4" /> Copy
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          The link opens this app. A public tracking page needs a read-only share token; that is not enabled in this build.
        </p>
      </Modal>
    </div>
  )
}
