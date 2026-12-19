import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Calculator, CheckCircle2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { Button, Field, Input, Modal, Select, Textarea, cx } from '../components/ui'
import { emptyLoad, loadFinance, money, newId, nextLoadNumber, num } from '../lib/calc'
import { ACTIVE_LOAD_STATUSES, EQUIPMENT, LOAD_STATUSES, type Load } from '../lib/types'

export default function LoadForm({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean
  initial: Partial<Load> | null
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const { data, save, profile, can } = useStore()
  const [form, setForm] = useState<Partial<Load>>(emptyLoad())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    const base = { ...emptyLoad(), ...(initial || {}) }
    if (!base.load_number) base.load_number = nextLoadNumber(data.loads.map((l) => l.load_number))
    if (!base.dispatcher_id) base.dispatcher_id = profile?.id ?? null
    setForm(base)
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial])

  const set = <K extends keyof Load>(key: K, value: Load[K]) => setForm((f) => ({ ...f, [key]: value }))
  const fin = useMemo(() => loadFinance(form), [form])

  const truckOptions = data.trucks
    .filter((t) => !form.carrier_id || t.carrier_id === form.carrier_id)
    .map((t) => ({ value: t.id, label: `${t.truck_number} — ${t.equipment_type} (${t.current_city}, ${t.current_state})` }))
  const driverOptions = data.drivers
    .filter((d) => !form.carrier_id || d.carrier_id === form.carrier_id)
    .map((d) => ({ value: d.id, label: d.full_name }))

  const conflict = useMemo(() => {
    if (!form.truck_id) return null
    const other = data.loads.find(
      (l) =>
        l.id !== form.id &&
        l.truck_id === form.truck_id &&
        ACTIVE_LOAD_STATUSES.includes(l.status) &&
        ACTIVE_LOAD_STATUSES.includes((form.status || 'New') as never),
    )
    return other || null
  }, [form.truck_id, form.status, form.id, data.loads])

  const submit = async () => {
    if (!form.pickup_city || !form.pickup_state) return setError('Pickup city and state are required.')
    if (!form.delivery_city || !form.delivery_state) return setError('Delivery city and state are required.')
    if (conflict) {
      const ok = window.confirm(
        `Load conflict: truck already has open load ${conflict.load_number} (${conflict.pickup_city} → ${conflict.delivery_city}). Save anyway?`,
      )
      if (!ok) return
    }
    setBusy(true)
    const payload: Partial<Load> = {
      ...form,
      id: form.id || newId(),
      load_number: form.load_number || nextLoadNumber(data.loads.map((l) => l.load_number)),
      weight: num(form.weight),
      pieces: num(form.pieces),
      loaded_miles: num(form.loaded_miles),
      deadhead_miles: num(form.deadhead_miles),
      gross_rate: num(form.gross_rate),
      driver_pay: num(form.driver_pay),
      dispatch_fee_pct: num(form.dispatch_fee_pct),
      other_expenses: num(form.other_expenses),
    }
    const err = await save('loads', payload as Load)
    setBusy(false)
    if (err) return setError(err)
    if (payload.truck_id && ['Booked', 'Dispatched'].includes(payload.status || '')) {
      const truck = data.trucks.find((t) => t.id === payload.truck_id)
      if (truck && ['Available', 'Empty'].includes(truck.status)) {
        await save('trucks', { ...truck, status: 'Booked' })
      }
    }
    onSaved?.(payload.id || '')
    onClose()
  }

  const brokerOptions = data.brokers.map((b) => ({ value: b.id, label: b.company_name }))
  const carrierOptions = data.carriers.map((c) => ({ value: c.id, label: c.company_name }))
  const dispatcherOptions = data.profiles
    .filter((p) => ['dispatcher', 'company_admin', 'super_admin', 'fleet_manager'].includes(p.role))
    .map((p) => ({ value: p.id, label: p.full_name }))

  const readOnly = !can('loads')

  return (
    <Modal
      open={open}
      wide
      title={initial?.id ? `Edit load ${form.load_number}` : 'Add load'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy || readOnly}>
            {busy ? 'Saving…' : initial?.id ? 'Save changes' : 'Create load'}
          </Button>
        </>
      }
    >
      {readOnly && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Your role can view loads but not change them.
        </div>
      )}
      {error && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          <AlertTriangle className="h-4 w-4" /> {error}
        </div>
      )}

      <div className="space-y-4">
        <Section title="Load identity">
          <Field label="Load ID">
            <Input value={form.load_number || ''} onChange={(e) => set('load_number', e.target.value)} />
          </Field>
          <Field label="Status">
            <Select value={form.status || 'New'} onChange={(e) => set('status', e.target.value as Load['status'])}>
              {LOAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          <Field label="Equipment">
            <Select value={form.equipment || ''} onChange={(e) => set('equipment', e.target.value)}>
              {EQUIPMENT.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
        </Section>

        <Section title="Broker">
          <Field label="Broker company">
            <Select
              value={form.broker_id || ''}
              onChange={(e) => {
                const b = data.brokers.find((x) => x.id === e.target.value)
                setForm((f) => ({
                  ...f,
                  broker_id: e.target.value || null,
                  broker_name: b?.company_name || f.broker_name,
                  broker_mc: b?.mc_number || f.broker_mc,
                  broker_contact: b?.contact_person || f.broker_contact,
                }))
              }}
            >
              <option value="">— not in database —</option>
              {brokerOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Broker name (as on RC)">
            <Input value={form.broker_name || ''} onChange={(e) => set('broker_name', e.target.value)} />
          </Field>
          <Field label="Broker MC">
            <Input value={form.broker_mc || ''} onChange={(e) => set('broker_mc', e.target.value)} />
          </Field>
          <Field label="Broker contact">
            <Input value={form.broker_contact || ''} onChange={(e) => set('broker_contact', e.target.value)} />
          </Field>
        </Section>

        <Section title="Pickup">
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.pickup_address || ''} onChange={(e) => set('pickup_address', e.target.value)} />
          </Field>
          <Field label="City">
            <Input value={form.pickup_city || ''} onChange={(e) => set('pickup_city', e.target.value)} />
          </Field>
          <Field label="State">
            <Input value={form.pickup_state || ''} onChange={(e) => set('pickup_state', e.target.value.toUpperCase())} maxLength={2} />
          </Field>
          <Field label="ZIP">
            <Input value={form.pickup_zip || ''} onChange={(e) => set('pickup_zip', e.target.value)} />
          </Field>
          <Field label="Date">
            <Input type="date" value={form.pickup_date || ''} onChange={(e) => set('pickup_date', e.target.value)} />
          </Field>
          <Field label="Appointment time">
            <Input type="time" value={form.pickup_time || ''} onChange={(e) => set('pickup_time', e.target.value)} />
          </Field>
        </Section>

        <Section title="Delivery">
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.delivery_address || ''} onChange={(e) => set('delivery_address', e.target.value)} />
          </Field>
          <Field label="City">
            <Input value={form.delivery_city || ''} onChange={(e) => set('delivery_city', e.target.value)} />
          </Field>
          <Field label="State">
            <Input value={form.delivery_state || ''} onChange={(e) => set('delivery_state', e.target.value.toUpperCase())} maxLength={2} />
          </Field>
          <Field label="ZIP">
            <Input value={form.delivery_zip || ''} onChange={(e) => set('delivery_zip', e.target.value)} />
          </Field>
          <Field label="Date">
            <Input type="date" value={form.delivery_date || ''} onChange={(e) => set('delivery_date', e.target.value)} />
          </Field>
          <Field label="Appointment time">
            <Input type="time" value={form.delivery_time || ''} onChange={(e) => set('delivery_time', e.target.value)} />
          </Field>
        </Section>

        <Section title="Freight">
          <Field label="Commodity">
            <Input value={form.commodity || ''} onChange={(e) => set('commodity', e.target.value)} />
          </Field>
          <Field label="Weight (lb)">
            <Input type="number" value={form.weight ?? ''} onChange={(e) => set('weight', num(e.target.value))} />
          </Field>
          <Field label="Pieces">
            <Input type="number" value={form.pieces ?? ''} onChange={(e) => set('pieces', num(e.target.value))} />
          </Field>
          <Field label="Loaded miles">
            <Input type="number" value={form.loaded_miles ?? ''} onChange={(e) => set('loaded_miles', num(e.target.value))} />
          </Field>
          <Field label="Deadhead miles">
            <Input type="number" value={form.deadhead_miles ?? ''} onChange={(e) => set('deadhead_miles', num(e.target.value))} />
          </Field>
        </Section>

        <Section title="Rate and profit">
          <Field label="Gross load rate ($)">
            <Input type="number" value={form.gross_rate ?? ''} onChange={(e) => set('gross_rate', num(e.target.value))} />
          </Field>
          <Field label="Driver pay ($)">
            <Input type="number" value={form.driver_pay ?? ''} onChange={(e) => set('driver_pay', num(e.target.value))} />
          </Field>
          <Field label="Dispatch fee %">
            <Input type="number" value={form.dispatch_fee_pct ?? ''} onChange={(e) => set('dispatch_fee_pct', num(e.target.value))} />
          </Field>
          <Field label="Other expenses ($)" hint="Tolls, lumper, parking for this load.">
            <Input type="number" value={form.other_expenses ?? ''} onChange={(e) => set('other_expenses', num(e.target.value))} />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-orange-500/25 bg-orange-500/[0.07] p-3 text-xs sm:grid-cols-4 lg:grid-cols-7">
              <Calc label="Total miles" value={fin.totalMiles.toLocaleString()} />
              <Calc label="RPM" value={'$' + fin.rpm.toFixed(2)} highlight />
              <Calc label="Dispatch fee" value={money(fin.dispatchFee)} />
              <Calc label="Carrier net" value={money(fin.carrierNet)} />
              <Calc label="Driver + exp" value={money(fin.carrierExpenses)} />
              <Calc label="Net profit" value={money(fin.netProfit)} good={fin.netProfit >= 0} />
              <Calc label="Margin" value={fin.margin.toFixed(1) + '%'} />
            </div>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
              <Calculator className="h-3 w-3" /> RPM = gross rate ÷ total miles (deadhead + loaded). Profit updates as you type.
            </p>
          </div>
        </Section>

        <Section title="Assignment">
          <Field label="Carrier">
            <Select
              value={form.carrier_id || ''}
              onChange={(e) => setForm((f) => ({ ...f, carrier_id: e.target.value || null, truck_id: null, driver_id: null }))}
            >
              <option value="">— unassigned —</option>
              {carrierOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Truck">
            <Select value={form.truck_id || ''} onChange={(e) => set('truck_id', e.target.value || null)}>
              <option value="">— unassigned —</option>
              {truckOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Driver">
            <Select value={form.driver_id || ''} onChange={(e) => set('driver_id', e.target.value || null)}>
              <option value="">— unassigned —</option>
              {driverOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Dispatcher">
            <Select value={form.dispatcher_id || ''} onChange={(e) => set('dispatcher_id', e.target.value || null)}>
              <option value="">— unassigned —</option>
              {dispatcherOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Load notes" className="sm:col-span-2 lg:col-span-3">
            <Textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} />
          </Field>
        </Section>

        {conflict && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Truck conflict: this truck already has open load {conflict.load_number}. Pick another truck or save with a
            clear reason.
          </div>
        )}
        {!conflict && form.truck_id && (
          <p className="flex items-center gap-1 text-[11px] text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> No truck conflict found for the selected truck.
          </p>
        )}
      </div>
    </Modal>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-orange-300">{title}</p>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  )
}

function Calc({ label, value, highlight, good }: { label: string; value: string; highlight?: boolean; good?: boolean }) {
  return (
    <div>
      <p className="text-[9.5px] uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <p className={cx('mt-0.5 font-display text-sm font-semibold', highlight ? 'text-orange-300' : good === false ? 'text-rose-300' : good ? 'text-emerald-300' : 'text-white')}>
        {value}
      </p>
    </div>
  )
}
