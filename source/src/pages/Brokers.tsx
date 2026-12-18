import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Download, Eye, Flag, Star, ShieldCheck } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Modal, PageHeader, RecordModal, SearchInput, Stat, type FormField } from '../components/ui'
import { exportCSV, fmtDate, loadFinance, money, num } from '../lib/calc'
import type { Broker } from '../lib/types'

const blank = {
  company_name: '',
  mc_number: '',
  contact_person: '',
  phone: '',
  email: '',
  website: '',
  payment_terms: 'Net 30',
  days_to_pay: 30,
  credit_info: '',
  credit_verified: 'false',
  rating: 3,
  blacklisted: 'false',
  notes: '',
}

export default function Brokers() {
  const { data, save, remove, can } = useStore()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Broker | null>(null)
  const [detail, setDetail] = useState<Broker | null>(null)

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.brokers.filter(
      (b) => !needle || [b.company_name, b.mc_number, b.contact_person, b.email, b.phone].join(' ').toLowerCase().includes(needle),
    )
  }, [data.brokers, q])

  const fields: FormField[] = [
    { name: 'company_name', label: 'Broker company', required: true, span: 2 },
    { name: 'mc_number', label: 'MC number' },
    { name: 'contact_person', label: 'Contact person' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'website', label: 'Website' },
    { name: 'payment_terms', label: 'Payment terms', hint: 'Example: Net 30, Quick Pay.' },
    { name: 'days_to_pay', label: 'Days to pay', type: 'number' },
    { name: 'credit_info', label: 'Credit information (manual)', type: 'textarea', span: 2, hint: 'Type what the broker told you. This is not verified automatically.' },
    { name: 'credit_verified', label: 'Credit checked by staff', type: 'select', options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] },
    { name: 'rating', label: 'Rating (1-5)', type: 'number' },
    { name: 'blacklisted', label: 'Flag as problematic', type: 'select', options: [{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes — blacklist' }] },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 3 },
  ]

  const initial = editing
    ? {
        ...editing,
        credit_verified: String(editing.credit_verified),
        blacklisted: String(editing.blacklisted),
      }
    : blank

  const submit = async (values: Record<string, unknown>) => {
    const payload = {
      ...(editing || {}),
      ...values,
      days_to_pay: num(values.days_to_pay),
      rating: Math.max(1, Math.min(5, num(values.rating))),
      credit_verified: values.credit_verified === 'true',
      blacklisted: values.blacklisted === 'true',
    } as Broker
    return save('brokers', payload)
  }

  const del = async (b: Broker) => {
    if (!window.confirm(`Delete broker ${b.company_name}?`)) return
    const err = await remove('brokers', b.id)
    if (err) window.alert(err)
  }

  const brokerLoads = detail ? data.loads.filter((l) => l.broker_id === detail.id) : []
  const brokerInvoices = detail
    ? data.invoices.filter((i) => brokerLoads.some((l) => l.id === i.load_id))
    : []
  const paid = brokerInvoices.filter((i) => i.status === 'Paid').reduce((a, i) => a + num(i.amount), 0)
  const pending = brokerInvoices.filter((i) => i.status !== 'Paid').reduce((a, i) => a + num(i.amount), 0)

  return (
    <div>
      <PageHeader
        title="Broker Management"
        subtitle="Broker directory, MC records, payment terms, rate history and flags."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => exportCSV('brokers', rows as unknown as Record<string, unknown>[])}><Download className="h-3.5 w-3.5" /> CSV</Button>
            {can('brokers') && <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="h-4 w-4" /> Add broker</Button>}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Brokers" value={data.brokers.length} />
        <Stat label="Flagged" value={data.brokers.filter((b) => b.blacklisted).length} tone="bad" />
        <Stat label="Credit checked" value={data.brokers.filter((b) => b.credit_verified).length} tone="good" />
        <Stat label="Avg days to pay" value={data.brokers.length ? Math.round(data.brokers.reduce((a, b) => a + num(b.days_to_pay), 0) / data.brokers.length) : 0} />
      </div>

      <div className="mb-3">
        <SearchInput value={q} onChange={setQ} placeholder="Broker, MC, contact, email…" className="w-full sm:w-72" />
      </div>

      <DataTable
        rows={rows}
        keyOf={(r) => r.id}
        empty="No brokers yet."
        columns={[
          {
            key: 'company_name',
            label: 'Broker',
            render: (b) => (
              <div>
                <p className="flex items-center gap-1.5 font-medium text-white">
                  {b.company_name}
                  {b.blacklisted && <Flag className="h-3.5 w-3.5 text-rose-400" />}
                </p>
                <p className="text-[11px] text-slate-500">{b.contact_person || '—'} · {b.email || '—'}</p>
              </div>
            ),
          },
          { key: 'mc_number', label: 'MC' },
          { key: 'terms', label: 'Terms', render: (b) => <span className="text-xs">{b.payment_terms}<br />{b.days_to_pay} days</span> },
          {
            key: 'credit',
            label: 'Credit',
            render: (b) => (
              <span className="text-xs">
                {b.credit_verified ? <Badge label="Checked by staff" /> : <Badge label="Manual / unverified" />}
              </span>
            ),
          },
          {
            key: 'rating',
            label: 'Rating',
            render: (b) => (
              <span className="flex items-center gap-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className={i < b.rating ? 'h-3 w-3 fill-gold text-gold' : 'h-3 w-3 text-slate-600'} />
                ))}
              </span>
            ),
          },
          {
            key: 'loads',
            label: 'Loads',
            render: (b) => <span className="text-xs">{data.loads.filter((l) => l.broker_id === b.id).length}</span>,
          },
        ]}
        actions={(b) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" title="History" onClick={() => setDetail(b)}><Eye className="h-3.5 w-3.5" /></Button>
            {can('brokers') && (
              <>
                <Button size="sm" variant="ghost" onClick={() => { setEditing(b); setOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="danger" onClick={() => void del(b)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </>
            )}
          </div>
        )}
      />

      <RecordModal open={open} wide title={editing ? `Edit ${editing.company_name}` : 'Add broker'} fields={fields} initial={initial} onClose={() => setOpen(false)} onSubmit={submit} />

      <Modal open={!!detail} wide title={detail?.company_name || ''} onClose={() => setDetail(null)}>
        {detail && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Loads" value={brokerLoads.length} />
              <Stat label="Paid" value={money(paid)} tone="good" />
              <Stat label="Pending" value={money(pending)} tone={pending ? 'bad' : 'good'} />
              <Stat label="Days to pay" value={detail.days_to_pay} />
            </div>
            <Card>
              <p className="flex items-center gap-2 text-xs text-slate-300">
                <ShieldCheck className="h-4 w-4 text-orange-400" />
                {detail.credit_verified
                  ? 'Credit information was checked by staff and entered by hand.'
                  : 'Credit information is manual and not verified. Do not treat it as a credit report.'}
              </p>
              <p className="mt-1 text-xs text-slate-500">{detail.credit_info || 'No credit notes.'}</p>
              <p className="mt-1 text-xs text-slate-500">Notes: {detail.notes || '—'}</p>
            </Card>
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-[0.16em] text-orange-300">Rate history (negotiation record)</p>
              <DataTable
                rows={brokerLoads}
                keyOf={(l) => l.id}
                empty="No loads booked with this broker yet."
                columns={[
                  { key: 'load_number', label: 'Load' },
                  { key: 'lane', label: 'Lane', render: (l) => `${l.pickup_city}, ${l.pickup_state} → ${l.delivery_city}, ${l.delivery_state}` },
                  { key: 'date', label: 'Pickup', render: (l) => fmtDate(l.pickup_date) },
                  { key: 'gross_rate', label: 'Booked rate', render: (l) => money(num(l.gross_rate)) },
                  { key: 'rpm', label: 'RPM', render: (l) => '$' + loadFinance(l).rpm.toFixed(2) },
                  { key: 'status', label: 'Status', render: (l) => <Badge label={l.status} /> },
                ]}
              />
            </div>
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-[0.16em] text-orange-300">Payment tracking</p>
              <DataTable
                rows={brokerInvoices}
                keyOf={(i) => i.id}
                empty="No invoices for this broker yet."
                columns={[
                  { key: 'invoice_number', label: 'Invoice' },
                  { key: 'amount', label: 'Amount', render: (i) => money(num(i.amount)) },
                  { key: 'due_date', label: 'Due', render: (i) => fmtDate(i.due_date) },
                  { key: 'status', label: 'Status', render: (i) => <Badge label={i.status} /> },
                ]}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
