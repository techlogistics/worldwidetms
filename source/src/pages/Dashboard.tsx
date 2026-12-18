import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2, Truck, Users, Package, Wallet, TrendingUp, AlertTriangle, ArrowUpRight,
} from 'lucide-react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts'
import { useStore } from '../lib/store'
import { Card, PageHeader, Stat, Badge, Button, DataTable, cx } from '../components/ui'
import { fmtDate, loadFinance, money, num, rangeFor, inRange, truckConflicts } from '../lib/calc'
import { ACTIVE_LOAD_STATUSES } from '../lib/types'

const PRESETS = ['Today', 'Yesterday', 'This Week', 'This Month', 'Custom'] as const

export default function Dashboard() {
  const { data, profile } = useStore()
  const [preset, setPreset] = useState<(typeof PRESETS)[number]>('This Month')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')

  const range = useMemo(() => {
    if (preset === 'Custom') return { from: customFrom, to: customTo }
    const key = preset === 'Today' ? 'today' : preset === 'Yesterday' ? 'yesterday' : preset === 'This Week' ? 'week' : 'month'
    return rangeFor(key)
  }, [preset, customFrom, customTo])

  const loads = useMemo(
    () => data.loads.filter((l) => inRange(l.pickup_date || l.created_at, range.from, range.to)),
    [data.loads, range],
  )

  const stats = useMemo(() => {
    const delivered = loads.filter((l) => ['Delivered', 'Invoiced', 'Paid'].includes(l.status))
    const revenue = delivered.reduce((a, l) => a + num(l.gross_rate), 0)
    const expenses = data.expenses
      .filter((e) => inRange(e.expense_date, range.from, range.to))
      .reduce((a, e) => a + num(e.amount), 0)
    const driverPay = delivered.reduce((a, l) => a + num(l.driver_pay), 0)
    const dispatchFees = delivered.reduce((a, l) => a + loadFinance(l).dispatchFee, 0)
    const pendingInvoices = data.invoices.filter((i) => i.status !== 'Paid')
    const paidInvoices = data.invoices.filter((i) => i.status === 'Paid')
    return {
      revenue,
      expenses: expenses + driverPay,
      net: revenue - expenses - driverPay,
      dispatchFees,
      pendingInvoices,
      paidInvoices,
      delivered,
    }
  }, [loads, data.expenses, data.invoices, range])

  const activeTrucks = data.trucks.filter((t) => ['Available', 'Empty'].includes(t.status))
  const conflicts = useMemo(() => truckConflicts(data.loads, data.trucks), [data.loads, data.trucks])

  const chart = useMemo(() => {
    const days: { day: string; revenue: number; loads: number }[] = []
    const start = new Date(range.from || new Date().toISOString().slice(0, 10))
    const end = new Date(range.to || new Date().toISOString().slice(0, 10))
    const span = Math.min(31, Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1))
    for (let i = 0; i < span; i++) {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      const key = d.toISOString().slice(0, 10)
      const dayLoads = loads.filter((l) => (l.pickup_date || '').slice(0, 10) === key)
      days.push({
        day: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        revenue: dayLoads.reduce((a, l) => a + num(l.gross_rate), 0),
        loads: dayLoads.length,
      })
    }
    return days
  }, [loads, range])

  const dispatcherPerf = useMemo(() => {
    const map = new Map<string, { name: string; loads: number; revenue: number; profit: number }>()
    for (const l of loads) {
      const p = data.profiles.find((x) => x.id === l.dispatcher_id)
      const key = l.dispatcher_id || 'unassigned'
      const name = p?.full_name || (key === 'unassigned' ? 'Unassigned' : 'Dispatcher')
      const cur = map.get(key) || { name, loads: 0, revenue: 0, profit: 0 }
      cur.loads += 1
      cur.revenue += num(l.gross_rate)
      cur.profit += loadFinance(l).netProfit
      map.set(key, cur)
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6)
  }, [loads, data.profiles])

  const carrierPerf = useMemo(() => {
    return data.carriers
      .map((c) => {
        const cl = loads.filter((l) => l.carrier_id === c.id)
        return {
          id: c.id,
          name: c.company_name,
          loads: cl.length,
          revenue: cl.reduce((a, l) => a + num(l.gross_rate), 0),
          trucks: data.trucks.filter((t) => t.carrier_id === c.id).length,
        }
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6)
  }, [data.carriers, data.trucks, loads])

  const recent = [...data.loads]
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
    .slice(0, 6)

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${profile?.full_name?.split(' ')[0] || 'Dispatcher'}`}
        subtitle="Live picture of loads, trucks, money and paperwork for this account."
        actions={
          <>
            <Link to="/loads"><Button size="sm">New load</Button></Link>
            <Link to="/dispatch"><Button size="sm" variant="ghost">Dispatch board</Button></Link>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p}
            onClick={() => setPreset(p)}
            className={cx(
              'rounded-lg border px-3 py-1.5 text-xs font-medium transition',
              preset === p
                ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white',
            )}
          >
            {p}
          </button>
        ))}
        {preset === 'Custom' && (
          <div className="flex items-center gap-2">
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-lg border border-white/10 bg-slate-950/60 px-2 py-1.5 text-xs text-slate-200" />
            <span className="text-xs text-slate-500">to</span>
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="rounded-lg border border-white/10 bg-slate-950/60 px-2 py-1.5 text-xs text-slate-200" />
          </div>
        )}
        <span className="ml-auto text-[11px] text-slate-500">
          {fmtDate(range.from)} — {fmtDate(range.to)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
        <Stat label="Total Carriers" value={data.carriers.length} icon={<Building2 className="h-4 w-4" />} />
        <Stat label="Total Trucks" value={data.trucks.length} sub={`${activeTrucks.length} available`} icon={<Truck className="h-4 w-4" />} />
        <Stat label="Active Drivers" value={data.drivers.filter((d) => d.availability !== 'Unavailable').length} icon={<Users className="h-4 w-4" />} />
        <Stat label="Total Loads" value={loads.length} sub="in selected dates" icon={<Package className="h-4 w-4" />} />
        <Stat label="Booked Loads" value={loads.filter((l) => l.status === 'Booked').length} />
        <Stat label="In Transit" value={loads.filter((l) => l.status === 'In Transit').length} />
        <Stat label="Delivered" value={stats.delivered.length} tone="good" />
        <Stat label="Pending Invoices" value={stats.pendingInvoices.length} sub={money(stats.pendingInvoices.reduce((a, i) => a + num(i.amount), 0))} tone="bad" />
        <Stat label="Paid Invoices" value={stats.paidInvoices.length} sub={money(stats.paidInvoices.reduce((a, i) => a + num(i.amount), 0))} tone="good" />
        <Stat label="Total Revenue" value={money(stats.revenue)} sub="delivered loads" icon={<Wallet className="h-4 w-4" />} tone="gold" />
        <Stat label="Total Expenses" value={money(stats.expenses)} sub="fuel, tolls, driver pay" tone="bad" />
        <Stat label="Net Profit" value={money(stats.net)} sub={`Dispatch fees ${money(stats.dispatchFees)}`} icon={<TrendingUp className="h-4 w-4" />} tone={stats.net >= 0 ? 'good' : 'bad'} />
      </div>

      {conflicts.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Load conflict alert</p>
          <ul className="mt-1 list-inside list-disc text-xs">
            {conflicts.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Revenue and load volume</h2>
            <span className="text-[11px] text-slate-500">Selected dates</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart}>
                <defs>
                  <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F97316" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="#F97316" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ background: '#0B1220', border: '1px solid rgba(255,255,255,.12)', borderRadius: 12, fontSize: 12 }}
                  labelStyle={{ color: '#e2e8f0' }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#F97316" strokeWidth={2} fill="url(#rev)" name="Revenue ($)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Dispatcher performance</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dispatcherPerf} layout="vertical" margin={{ left: 8, right: 12 }}>
                <CartesianGrid stroke="rgba(255,255,255,.06)" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={92} tick={{ fill: '#cbd5e1', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: '#0B1220', border: '1px solid rgba(255,255,255,.12)', borderRadius: 12, fontSize: 12 }} />
                <Bar dataKey="revenue" fill="#D8B36A" radius={[0, 6, 6, 0]} name="Revenue ($)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Carrier performance</h2>
            <Link to="/carriers" className="flex items-center gap-1 text-[11px] text-orange-300">All carriers <ArrowUpRight className="h-3 w-3" /></Link>
          </div>
          <DataTable
            rows={carrierPerf}
            keyOf={(r) => r.id}
            empty="No carriers yet."
            columns={[
              { key: 'name', label: 'Carrier', render: (r) => <span className="text-white">{r.name}</span> },
              { key: 'trucks', label: 'Trucks' },
              { key: 'loads', label: 'Loads' },
              { key: 'revenue', label: 'Revenue', render: (r) => money(r.revenue) },
            ]}
          />
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Recent loads</h2>
            <Link to="/loads" className="flex items-center gap-1 text-[11px] text-orange-300">All loads <ArrowUpRight className="h-3 w-3" /></Link>
          </div>
          <DataTable
            rows={recent}
            keyOf={(r) => r.id}
            empty="No loads yet. Add your first load."
            columns={[
              { key: 'load_number', label: 'Load', render: (r) => <span className="font-medium text-white">{r.load_number}</span> },
              { key: 'lane', label: 'Lane', render: (r) => `${r.pickup_city}, ${r.pickup_state} → ${r.delivery_city}, ${r.delivery_state}` },
              { key: 'status', label: 'Status', render: (r) => <Badge label={r.status} /> },
              { key: 'gross_rate', label: 'Rate', render: (r) => money(num(r.gross_rate)) },
            ]}
          />
        </Card>
      </div>

      <p className="mt-4 text-[11px] text-slate-500">
        Open loads right now: {data.loads.filter((l) => ACTIVE_LOAD_STATUSES.includes(l.status)).length}. Figures use only
        records in this account; nothing is invented.
      </p>
    </div>
  )
}
