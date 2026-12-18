import { useMemo, useState } from 'react'
import { Plus, Download, Trash2, FilePlus2, CheckCircle2, Pencil } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, PageHeader, RecordModal, Select, Stat, Tabs, type FormField } from '../components/ui'
import { exportCSV, fmtDate, loadFinance, money, num, today } from '../lib/calc'
import { EXPENSE_TYPES, type Expense, type Invoice } from '../lib/types'

export default function Accounting() {
  const { data, save, remove, can, profile } = useStore()
  const [tab, setTab] = useState('Invoices')
  const [expOpen, setExpOpen] = useState(false)
  const [editingExp, setEditingExp] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)

  const delivered = data.loads.filter((l) => ['Delivered', 'Invoiced', 'Paid'].includes(l.status))
  const uninvoiced = delivered.filter((l) => !data.invoices.some((i) => i.load_id === l.id))

  const ar = data.invoices.filter((i) => i.status !== 'Paid')
  const arTotal = ar.reduce((a, i) => a + num(i.amount), 0)
  const paidTotal = data.invoices.filter((i) => i.status === 'Paid').reduce((a, i) => a + num(i.amount), 0)

  const driverPayPending = data.loads
    .filter((l) => l.driver_id && l.status !== 'Paid')
    .reduce((a, l) => a + num(l.driver_pay), 0)
  const dispatcherCommission = data.loads.reduce((a, l) => a + loadFinance(l).dispatchFee, 0)
  const carrierSettlement = data.loads.reduce((a, l) => a + loadFinance(l).carrierNet, 0)

  const monthly = useMemo(() => {
    const map = new Map<string, { month: string; revenue: number; expenses: number; profit: number }>()
    for (const l of delivered) {
      const key = (l.delivery_date || l.created_at || '').slice(0, 7)
      if (!key) continue
      const cur = map.get(key) || { month: key, revenue: 0, expenses: 0, profit: 0 }
      const f = loadFinance(l)
      cur.revenue += num(l.gross_rate)
      cur.expenses += f.carrierExpenses
      cur.profit += f.netProfit
      map.set(key, cur)
    }
    for (const e of data.expenses) {
      const key = (e.expense_date || '').slice(0, 7)
      if (!key) continue
      const cur = map.get(key) || { month: key, revenue: 0, expenses: 0, profit: 0 }
      cur.expenses += num(e.amount)
      cur.profit -= num(e.amount)
      map.set(key, cur)
    }
    return [...map.values()].sort((a, b) => a.month.localeCompare(b.month))
  }, [delivered, data.expenses])

  const generateInvoices = async () => {
    if (!uninvoiced.length) return window.alert('Every delivered load already has an invoice.')
    if (!window.confirm(`Create ${uninvoiced.length} invoice(s) for delivered loads?`)) return
    setBusy(true)
    let seq = data.invoices.length
    for (const l of uninvoiced) {
      seq += 1
      const issue = today()
      const due = new Date()
      due.setDate(due.getDate() + 30)
      const row: Partial<Invoice> = {
        invoice_number: `INV-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`,
        load_id: l.id,
        carrier_id: l.carrier_id,
        amount: num(l.gross_rate),
        status: 'Draft',
        issue_date: issue,
        due_date: due.toISOString().slice(0, 10),
        paid_date: null,
        factored: false,
        notes: `Auto-created from load ${l.load_number}.`,
      }
      const err = await save('invoices', row as Invoice)
      if (err) {
        window.alert(err)
        break
      }
      await save('loads', { ...l, status: 'Invoiced' })
    }
    setBusy(false)
  }

  const setInvoiceStatus = async (inv: Invoice, status: Invoice['status']) => {
    const err = await save('invoices', {
      ...inv,
      status,
      paid_date: status === 'Paid' ? today() : null,
    })
    if (err) return window.alert(err)
    if (status === 'Paid') {
      const load = data.loads.find((l) => l.id === inv.load_id)
      if (load) await save('loads', { ...load, status: 'Paid' })
    }
  }

  const expFields: FormField[] = [
    { name: 'type', label: 'Expense type', type: 'select', options: EXPENSE_TYPES.map((t) => ({ value: t, label: t })), required: true },
    { name: 'amount', label: 'Amount ($)', type: 'number', required: true },
    { name: 'expense_date', label: 'Date', type: 'date', required: true },
    { name: 'load_id', label: 'Load', type: 'select', options: data.loads.map((l) => ({ value: l.id, label: l.load_number })) },
    { name: 'truck_id', label: 'Truck', type: 'select', options: data.trucks.map((t) => ({ value: t.id, label: t.truck_number })) },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 2 },
  ]

  const expInitial = editingExp
    ? { ...editingExp, load_id: editingExp.load_id || '', truck_id: editingExp.truck_id || '' }
    : { type: 'Fuel', amount: 0, expense_date: today(), load_id: '', truck_id: '', notes: '' }

  const saveExpense = async (values: Record<string, unknown>) => {
    const payload = {
      ...(editingExp || {}),
      ...values,
      amount: num(values.amount),
      load_id: (values.load_id as string) || null,
      truck_id: (values.truck_id as string) || null,
    } as Expense
    return save('expenses', payload)
  }

  const brokerOf = (inv: Invoice) => {
    const load = data.loads.find((l) => l.id === inv.load_id)
    return data.brokers.find((b) => b.id === load?.broker_id)?.company_name || load?.broker_name || '—'
  }

  const dispatcherRows = useMemo(() => {
    const map = new Map<string, { name: string; loads: number; gross: number; fee: number }>()
    for (const l of data.loads) {
      const p = data.profiles.find((x) => x.id === l.dispatcher_id)
      const key = l.dispatcher_id || 'unassigned'
      const cur = map.get(key) || { name: p?.full_name || 'Unassigned', loads: 0, gross: 0, fee: 0 }
      cur.loads += 1
      cur.gross += num(l.gross_rate)
      cur.fee += loadFinance(l).dispatchFee
      map.set(key, cur)
    }
    return [...map.values()]
  }, [data.loads, data.profiles])

  return (
    <div>
      <PageHeader
        title="Accounting & Finance"
        subtitle="Invoices, broker payments, carrier settlements, driver pay, expenses and profit."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('invoices', data.invoices as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> Invoices CSV</Button>
            {can('invoices') && <Button size="sm" onClick={() => void generateInvoices()} disabled={busy}><FilePlus2 className="h-4 w-4" /> Generate invoices</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Accounts receivable" value={money(arTotal)} sub={`${ar.length} open invoices`} tone="bad" />
        <Stat label="Collected" value={money(paidTotal)} tone="good" />
        <Stat label="Driver pay pending" value={money(driverPayPending)} />
        <Stat label="Dispatcher commission" value={money(dispatcherCommission)} tone="gold" />
      </div>

      <div className="my-3"><Tabs tabs={['Invoices', 'Expenses', 'Receivables', 'Payables', 'Profit & Loss']} active={tab} onChange={setTab} /></div>

      {tab === 'Invoices' && (
        <DataTable
          rows={data.invoices}
          keyOf={(i) => i.id}
          empty="No invoices yet. Use Generate invoices for delivered loads."
          columns={[
            { key: 'invoice_number', label: 'Invoice', render: (i) => <span className="font-medium text-white">{i.invoice_number}</span> },
            { key: 'load', label: 'Load', render: (i) => <span className="text-xs">{data.loads.find((l) => l.id === i.load_id)?.load_number || '—'}</span> },
            { key: 'broker', label: 'Broker', render: (i) => <span className="text-xs">{brokerOf(i)}</span> },
            { key: 'amount', label: 'Amount', render: (i) => money(num(i.amount)) },
            { key: 'issue', label: 'Issued', render: (i) => <span className="text-xs">{fmtDate(i.issue_date)}</span> },
            { key: 'due', label: 'Due', render: (i) => <span className="text-xs">{fmtDate(i.due_date)}</span> },
            { key: 'factored', label: 'Factoring', render: (i) => (i.factored ? <Badge label="Sent to factor" /> : <span className="text-xs text-slate-500">No</span>) },
            {
              key: 'status',
              label: 'Status',
              render: (i) =>
                can('invoices') ? (
                  <select
                    value={i.status}
                    onChange={(e) => void setInvoiceStatus(i, e.target.value as Invoice['status'])}
                    className="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-xs text-slate-200"
                  >
                    {['Draft', 'Sent', 'Partially Paid', 'Paid', 'Overdue'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                ) : (
                  <Badge label={i.status} />
                ),
            },
          ]}
          actions={(i) =>
            can('invoices') ? (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" title="Toggle factoring" onClick={() => void save('invoices', { ...i, factored: !i.factored })}>
                  {i.factored ? 'Unfactor' : 'Factor'}
                </Button>
                <Button size="sm" variant="ghost" title="Mark paid" onClick={() => void setInvoiceStatus(i, 'Paid')}><CheckCircle2 className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="danger" onClick={() => void remove('invoices', i.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            ) : null
          }
        />
      )}

      {tab === 'Expenses' && (
        <>
          <div className="mb-2 flex justify-end">
            {can('expenses') && <Button size="sm" onClick={() => { setEditingExp(null); setExpOpen(true) }}><Plus className="h-4 w-4" /> Add expense</Button>}
          </div>
          <DataTable
            rows={data.expenses}
            keyOf={(e) => e.id}
            empty="No expenses recorded."
            columns={[
              { key: 'type', label: 'Type', render: (e) => <Badge label={e.type} /> },
              { key: 'amount', label: 'Amount', render: (e) => money(num(e.amount)) },
              { key: 'expense_date', label: 'Date', render: (e) => fmtDate(e.expense_date) },
              { key: 'load', label: 'Load', render: (e) => <span className="text-xs">{data.loads.find((l) => l.id === e.load_id)?.load_number || '—'}</span> },
              { key: 'truck', label: 'Truck', render: (e) => <span className="text-xs">{data.trucks.find((t) => t.id === e.truck_id)?.truck_number || '—'}</span> },
              { key: 'notes', label: 'Notes' },
            ]}
            actions={(e) =>
              can('expenses') ? (
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" onClick={() => { setEditingExp(e); setExpOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="danger" onClick={() => void remove('expenses', e.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              ) : null
            }
          />
        </>
      )}

      {tab === 'Receivables' && (
        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Broker receivables (AR)</h2>
          <p className="mb-3 text-xs text-slate-400">Open invoices by broker. Overdue invoices are marked in red.</p>
          <DataTable
            rows={ar}
            keyOf={(i) => i.id}
            empty="No open receivables."
            columns={[
              { key: 'invoice_number', label: 'Invoice' },
              { key: 'broker', label: 'Broker', render: (i) => brokerOf(i) },
              { key: 'amount', label: 'Amount', render: (i) => money(num(i.amount)) },
              { key: 'due', label: 'Due', render: (i) => <span className={i.due_date < today() ? 'text-rose-300' : ''}>{fmtDate(i.due_date)}</span> },
              { key: 'status', label: 'Status', render: (i) => <Badge label={i.due_date < today() && i.status !== 'Paid' ? 'Overdue' : i.status} /> },
            ]}
          />
        </Card>
      )}

      {tab === 'Payables' && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card>
            <h2 className="mb-2 font-display text-sm font-semibold text-white">Driver pay (AP)</h2>
            <DataTable
              rows={data.drivers.map((d) => {
                const loads = data.loads.filter((l) => l.driver_id === d.id)
                return {
                  id: d.id,
                  name: d.full_name,
                  loads: loads.length,
                  pending: loads.filter((l) => l.status !== 'Paid').reduce((a, l) => a + num(l.driver_pay), 0),
                  paid: loads.filter((l) => l.status === 'Paid').reduce((a, l) => a + num(l.driver_pay), 0),
                }
              })}
              keyOf={(r) => r.id}
              empty="No drivers."
              columns={[
                { key: 'name', label: 'Driver' },
                { key: 'loads', label: 'Loads' },
                { key: 'pending', label: 'Pending', render: (r) => money(r.pending) },
                { key: 'paid', label: 'Paid', render: (r) => money(r.paid) },
              ]}
            />
          </Card>
          <Card>
            <h2 className="mb-2 font-display text-sm font-semibold text-white">Carrier settlements</h2>
            <DataTable
              rows={data.carriers.map((c) => {
                const loads = data.loads.filter((l) => l.carrier_id === c.id)
                return {
                  id: c.id,
                  name: c.company_name,
                  loads: loads.length,
                  gross: loads.reduce((a, l) => a + num(l.gross_rate), 0),
                  net: loads.reduce((a, l) => a + loadFinance(l).carrierNet, 0),
                }
              })}
              keyOf={(r) => r.id}
              empty="No carriers."
              columns={[
                { key: 'name', label: 'Carrier' },
                { key: 'loads', label: 'Loads' },
                { key: 'gross', label: 'Gross', render: (r) => money(r.gross) },
                { key: 'net', label: 'Carrier net', render: (r) => money(r.net) },
              ]}
            />
            <p className="mt-2 text-[11px] text-slate-500">Carrier net = gross rate − dispatch fee. Driver pay is separate.</p>
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="mb-2 font-display text-sm font-semibold text-white">Dispatcher commissions</h2>
            <DataTable
              rows={dispatcherRows}
              keyOf={(r) => r.name}
              empty="No dispatcher data."
              columns={[
                { key: 'name', label: 'Dispatcher' },
                { key: 'loads', label: 'Loads' },
                { key: 'gross', label: 'Gross booked', render: (r) => money(r.gross) },
                { key: 'fee', label: 'Commission (dispatch fee)', render: (r) => money(r.fee) },
              ]}
            />
          </Card>
        </div>
      )}

      {tab === 'Profit & Loss' && (
        <div className="space-y-3">
          <Card>
            <h2 className="mb-3 font-display text-sm font-semibold text-white">Monthly revenue, expenses and profit</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#0B1220', border: '1px solid rgba(255,255,255,.12)', borderRadius: 12, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="revenue" fill="#F97316" radius={[6, 6, 0, 0]} name="Revenue" />
                  <Bar dataKey="expenses" fill="#64748b" radius={[6, 6, 0, 0]} name="Expenses" />
                  <Bar dataKey="profit" fill="#D8B36A" radius={[6, 6, 0, 0]} name="Net profit" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <DataTable
            rows={monthly}
            keyOf={(r) => r.month}
            empty="No delivered loads yet."
            columns={[
              { key: 'month', label: 'Month' },
              { key: 'revenue', label: 'Revenue', render: (r) => money(r.revenue) },
              { key: 'expenses', label: 'Expenses', render: (r) => money(r.expenses) },
              { key: 'profit', label: 'Net profit', render: (r) => <span className={r.profit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>{money(r.profit)}</span> },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => exportCSV('profit-and-loss', monthly as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> Export CSV</Button>
            <Button variant="ghost" size="sm" onClick={() => window.print()}>Print / Save as PDF</Button>
          </div>
        </div>
      )}

      <RecordModal
        open={expOpen}
        title={editingExp ? 'Edit expense' : 'Add expense'}
        fields={expFields}
        initial={expInitial}
        onClose={() => setExpOpen(false)}
        onSubmit={saveExpense}
      />
      <p className="mt-3 text-[11px] text-slate-500">
        Signed in as {profile?.full_name}. Carrier settlement total on all loads: {money(carrierSettlement)}.
      </p>
    </div>
  )
}
