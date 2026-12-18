import { useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, PageHeader, Select, Stat } from '../components/ui'
import { exportCSV, fmtDate, inRange, loadFinance, money, num, rangeFor, today } from '../lib/calc'

const REPORTS = [
  'Daily dispatch',
  'Weekly dispatch',
  'Monthly revenue',
  'Carrier-wise',
  'Dispatcher-wise',
  'Equipment-wise',
  'Load profitability',
  'Broker payment',
  'Driver settlement',
  'Truck utilization',
] as const

export default function Reports() {
  const { data, profile } = useStore()
  const weekly = rangeFor('week')
  const [report, setReport] = useState<(typeof REPORTS)[number]>('Monthly revenue')
  const [from, setFrom] = useState(weekly.from)
  const [to, setTo] = useState(today())

  const loads = useMemo(
    () => data.loads.filter((l) => inRange(l.pickup_date || l.created_at, from, to)),
    [data.loads, from, to],
  )

  const rows: Record<string, unknown>[] = useMemo(() => {
    switch (report) {
      case 'Daily dispatch':
      case 'Weekly dispatch':
        return loads
          .sort((a, b) => (a.pickup_date || '').localeCompare(b.pickup_date || ''))
          .map((l) => ({
            load: l.load_number,
            pickup_date: l.pickup_date,
            delivery_date: l.delivery_date,
            broker: l.broker_name,
            lane: `${l.pickup_city}, ${l.pickup_state} → ${l.delivery_city}, ${l.delivery_state}`,
            truck: data.trucks.find((t) => t.id === l.truck_id)?.truck_number || '',
            driver: data.drivers.find((d) => d.id === l.driver_id)?.full_name || '',
            status: l.status,
            rate: num(l.gross_rate),
            rpm: loadFinance(l).rpm.toFixed(2),
          }))
      case 'Monthly revenue': {
        const map = new Map<string, { month: string; loads: number; revenue: number; expenses: number; profit: number }>()
        for (const l of loads) {
          const key = (l.pickup_date || l.created_at || '').slice(0, 7)
          const cur = map.get(key) || { month: key, loads: 0, revenue: 0, expenses: 0, profit: 0 }
          cur.loads += 1
          cur.revenue += num(l.gross_rate)
          cur.expenses += loadFinance(l).carrierExpenses
          cur.profit += loadFinance(l).netProfit
          map.set(key, cur)
        }
        return [...map.values()].sort((a, b) => a.month.localeCompare(b.month))
      }
      case 'Carrier-wise':
        return data.carriers.map((c) => {
          const cl = loads.filter((l) => l.carrier_id === c.id)
          return {
            carrier: c.company_name,
            mc: c.mc_number,
            loads: cl.length,
            revenue: cl.reduce((a, l) => a + num(l.gross_rate), 0),
            dispatch_fee: cl.reduce((a, l) => a + loadFinance(l).dispatchFee, 0),
            driver_pay: cl.reduce((a, l) => a + num(l.driver_pay), 0),
            net_profit: cl.reduce((a, l) => a + loadFinance(l).netProfit, 0),
          }
        })
      case 'Dispatcher-wise':
        return data.profiles
          .filter((p) => ['dispatcher', 'company_admin', 'super_admin', 'fleet_manager'].includes(p.role))
          .map((p) => {
            const pl = loads.filter((l) => l.dispatcher_id === p.id)
            return {
              dispatcher: p.full_name,
              email: p.email,
              loads: pl.length,
              delivered: pl.filter((l) => ['Delivered', 'Invoiced', 'Paid'].includes(l.status)).length,
              revenue: pl.reduce((a, l) => a + num(l.gross_rate), 0),
              commission: pl.reduce((a, l) => a + loadFinance(l).dispatchFee, 0),
            }
          })
      case 'Equipment-wise':
        return [...new Set(data.loads.map((l) => l.equipment))].filter(Boolean).map((eq) => {
          const el = loads.filter((l) => l.equipment === eq)
          return {
            equipment: eq,
            loads: el.length,
            miles: el.reduce((a, l) => a + loadFinance(l).totalMiles, 0),
            revenue: el.reduce((a, l) => a + num(l.gross_rate), 0),
            avg_rpm: (() => {
              const m = el.reduce((a, l) => a + loadFinance(l).totalMiles, 0)
              const r = el.reduce((a, l) => a + num(l.gross_rate), 0)
              return m ? (r / m).toFixed(2) : '0.00'
            })(),
          }
        })
      case 'Load profitability':
        return loads.map((l) => {
          const f = loadFinance(l)
          return {
            load: l.load_number,
            lane: `${l.pickup_city} → ${l.delivery_city}`,
            gross: num(l.gross_rate),
            miles: f.totalMiles,
            rpm: f.rpm.toFixed(2),
            driver_pay: f.driverPay,
            dispatch_fee: f.dispatchFee,
            profit: f.netProfit,
            margin_pct: f.margin.toFixed(1),
          }
        })
      case 'Broker payment':
        return data.invoices
          .filter((i) => inRange(i.issue_date, from, to))
          .map((i) => {
            const load = data.loads.find((l) => l.id === i.load_id)
            const broker = data.brokers.find((b) => b.id === load?.broker_id)
            return {
              invoice: i.invoice_number,
              broker: broker?.company_name || load?.broker_name || '',
              load: load?.load_number || '',
              amount: num(i.amount),
              issued: i.issue_date,
              due: i.due_date,
              status: i.status,
              days_to_pay: broker?.days_to_pay ?? '',
            }
          })
      case 'Driver settlement':
        return data.drivers.map((d) => {
          const dl = loads.filter((l) => l.driver_id === d.id)
          return {
            driver: d.full_name,
            carrier: data.carriers.find((c) => c.id === d.carrier_id)?.company_name || '',
            loads: dl.length,
            miles: dl.reduce((a, l) => a + loadFinance(l).totalMiles, 0),
            pay_earned: dl.reduce((a, l) => a + num(l.driver_pay), 0),
            pay_pending: dl.filter((l) => l.status !== 'Paid').reduce((a, l) => a + num(l.driver_pay), 0),
          }
        })
      case 'Truck utilization':
        return data.trucks.map((t) => {
          const tl = loads.filter((l) => l.truck_id === t.id)
          return {
            truck: t.truck_number,
            carrier: data.carriers.find((c) => c.id === t.carrier_id)?.company_name || '',
            equipment: t.equipment_type,
            status: t.status,
            loads: tl.length,
            miles: tl.reduce((a, l) => a + loadFinance(l).totalMiles, 0),
            revenue: tl.reduce((a, l) => a + num(l.gross_rate), 0),
          }
        })
      default:
        return []
    }
  }, [report, loads, data])

  const totals = useMemo(() => {
    const revenue = loads.reduce((a, l) => a + num(l.gross_rate), 0)
    const profit = loads.reduce((a, l) => a + loadFinance(l).netProfit, 0)
    const miles = loads.reduce((a, l) => a + loadFinance(l).totalMiles, 0)
    return { revenue, profit, miles, rpm: miles ? revenue / miles : 0 }
  }, [loads])

  const cols = rows.length ? Object.keys(rows[0]) : []

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Pick a report, set the dates, then export to CSV or print to PDF."
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => exportCSV(report.toLowerCase().replace(/\s+/g, '-'), rows)}><Download className="h-3.5 w-3.5" /> CSV</Button>
            <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> PDF / Print</Button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Select value={report} onChange={(e) => setReport(e.target.value as (typeof REPORTS)[number])} className="w-auto">
          {REPORTS.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-xl border border-white/12 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-200" />
        <span className="text-xs text-slate-500">to</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-xl border border-white/12 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-200" />
        <span className="text-[11px] text-slate-500">{fmtDate(from)} — {fmtDate(to)} · {profile?.full_name}</span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Loads" value={loads.length} />
        <Stat label="Revenue" value={money(totals.revenue)} tone="gold" />
        <Stat label="Net profit" value={money(totals.profit)} tone={totals.profit >= 0 ? 'good' : 'bad'} />
        <Stat label="Average RPM" value={'$' + totals.rpm.toFixed(2)} />
      </div>

      <Card className="mt-3">
        <h2 className="mb-1 font-display text-sm font-semibold text-white">{report} report</h2>
        <p className="mb-3 text-[11px] text-slate-500">{rows.length} row(s). Data comes from this account only.</p>
        <DataTable
          rows={rows.map((r, i) => ({ ...r, id: String(i) }))}
          keyOf={(r) => String(r.id)}
          empty="No data for these dates."
          columns={cols.map((c) => ({
            key: c,
            label: c.replace(/_/g, ' '),
            render: (r: Record<string, unknown>) => {
              const v = r[c]
              if (typeof v === 'number' && /revenue|profit|pay|fee|amount|gross|expenses/i.test(c)) return money(v)
              if (typeof v === 'number') return v.toLocaleString()
              if (c === 'status') return <Badge label={String(v)} />
              return String(v ?? '—')
            },
          }))}
        />
      </Card>
    </div>
  )
}
