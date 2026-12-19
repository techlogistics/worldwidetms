import { useMemo, useRef, useState } from 'react'
import { Sparkles, Send, Copy, Upload, CheckCircle2, AlertTriangle, Truck, FileWarning } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui'
import { answerQuestion, carrierIntroEmail, missingDocuments, negotiationEmail, parseRateConfirmation, suggestTrucks } from '../lib/ai'
import { fmtDate, loadFinance, money, num, today } from '../lib/calc'
import LoadForm from './LoadForm'
import type { Load } from '../lib/types'

export default function Assistant() {
  const { data, profile, save } = useStore()
  const [raw, setRaw] = useState('')
  const [parsed, setParsed] = useState<ReturnType<typeof parseRateConfirmation> | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [targetRpm, setTargetRpm] = useState(2.75)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    { role: 'assistant', text: 'Ask me about loads, trucks, RPM, revenue or paperwork. I read only the data in this account and label every answer as a suggestion.' },
  ])
  const [carrierForEmail, setCarrierForEmail] = useState('')
  const [draft, setDraft] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const parsedLoad: Partial<Load> = useMemo(() => {
    if (!parsed) return {}
    return {
      broker_name: parsed.broker_name || '',
      broker_mc: parsed.broker_mc || '',
      broker_contact: parsed.broker_contact || '',
      pickup_address: parsed.pickup_address || '',
      pickup_city: parsed.pickup_city || '',
      pickup_state: parsed.pickup_state || '',
      pickup_zip: parsed.pickup_zip || '',
      pickup_date: parsed.pickup_date || '',
      pickup_time: parsed.pickup_time || '',
      delivery_address: parsed.delivery_address || '',
      delivery_city: parsed.delivery_city || '',
      delivery_state: parsed.delivery_state || '',
      delivery_zip: parsed.delivery_zip || '',
      delivery_date: parsed.delivery_date || '',
      delivery_time: parsed.delivery_time || '',
      commodity: parsed.commodity || '',
      weight: parsed.weight || 0,
      pieces: parsed.pieces || 0,
      gross_rate: parsed.gross_rate || 0,
      loaded_miles: parsed.loaded_miles || 0,
      deadhead_miles: parsed.deadhead_miles || 0,
      equipment: parsed.equipment || 'Dry Van',
      notes: 'Created from rate confirmation text. Please check every field.',
    }
  }, [parsed])

  const fin = useMemo(() => loadFinance(parsedLoad), [parsedLoad])
  const suggestions = useMemo(() => suggestTrucks(parsedLoad, data.trucks), [parsedLoad, data.trucks])

  const readText = () => {
    setParsed(parseRateConfirmation(raw))
  }

  const readFile = async (files: FileList | null) => {
    const f = files?.[0]
    if (!f) return
    if (/\.(pdf)$/i.test(f.name)) {
      window.alert('PDF reading is not free in the browser build. Open the PDF, copy the text and paste it in the box.')
      return
    }
    const text = await f.text()
    setRaw(text)
    setParsed(parseRateConfirmation(text))
  }

  const ask = () => {
    if (!question.trim()) return
    const q = question.trim()
    const text = answerQuestion(q, { loads: data.loads, trucks: data.trucks, profile, brokers: data.brokers })
    setMessages((m) => [...m, { role: 'user', text: q }, { role: 'assistant', text }])
    setQuestion('')
  }

  const docsNeeded = data.loads.flatMap((l) =>
    missingDocuments(l).map((d) => ({ load: l, doc: d })),
  )

  return (
    <div>
      <PageHeader
        title="AI Dispatch Assistant"
        subtitle="Local assistant. Every result is a suggestion that needs your approval. Nothing is booked or sent automatically."
      />

      <div className="grid gap-3 lg:grid-cols-[1.15fr_.85fr]">
        <Card>
          <div className="mb-2 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-orange-400" />
            <h2 className="font-display text-sm font-semibold text-white">Rate confirmation reader</h2>
          </div>
          <p className="mb-2 text-xs text-slate-400">
            Paste broker email or rate confirmation text. The reader finds broker, lane, dates and rate. Check each field.
          </p>
          <Field label="Rate confirmation text">
            <Textarea rows={7} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={'Example:\nBroker: Acme Logistics  MC: 123456\nPickup: 06/12/2026 08:00\n1420 W Fulton St, Chicago, IL 60607\nDelivery: 06/13/2026 14:00\n2200 S Dupont Ave, Minneapolis, MN 55405\nCommodity: Packaged food\nWeight: 41000\nLoaded miles: 411\nRate: $1,650.00'} />
          </Field>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={readText}><Sparkles className="h-3.5 w-3.5" /> Read load</Button>
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}><Upload className="h-3.5 w-3.5" /> Read email file</Button>
            <input ref={fileRef} type="file" accept=".txt,.eml,.csv" className="hidden" onChange={(e) => void readFile(e.target.files)} />
            {parsed && <Button size="sm" variant="gold" onClick={() => setFormOpen(true)}><CheckCircle2 className="h-3.5 w-3.5" /> Review and create load</Button>}
          </div>

          {parsed && (
            <div className="mt-3 space-y-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <Info label="Broker" value={parsed.broker_name} />
                <Info label="Broker MC" value={parsed.broker_mc} />
                <Info label="Pickup" value={[parsed.pickup_address, parsed.pickup_city, parsed.pickup_state, parsed.pickup_zip].filter(Boolean).join(', ')} />
                <Info label="Delivery" value={[parsed.delivery_address, parsed.delivery_city, parsed.delivery_state, parsed.delivery_zip].filter(Boolean).join(', ')} />
                <Info label="Pickup date" value={parsed.pickup_date ? `${fmtDate(parsed.pickup_date)} ${parsed.pickup_time || ''}` : ''} />
                <Info label="Delivery date" value={parsed.delivery_date ? `${fmtDate(parsed.delivery_date)} ${parsed.delivery_time || ''}` : ''} />
                <Info label="Commodity" value={parsed.commodity} />
                <Info label="Weight" value={parsed.weight ? parsed.weight.toLocaleString() + ' lb' : ''} />
                <Info label="Equipment" value={parsed.equipment} />
                <Info label="Loaded miles" value={parsed.loaded_miles ? String(parsed.loaded_miles) : ''} />
                <Info label="Rate" value={parsed.gross_rate ? money(parsed.gross_rate) : ''} />
                <Info label="RPM" value={'$' + fin.rpm.toFixed(2)} />
              </div>
              {fin.rpm > 0 && fin.rpm < targetRpm && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  RPM ${fin.rpm.toFixed(2)} is below your target ${targetRpm.toFixed(2)}. Negotiate before you book.
                </div>
              )}
              <p className="text-[11px] text-slate-500">AI suggestion — check fields against the original document before saving.</p>
            </div>
          )}
        </Card>

        <div className="space-y-3">
          <Card>
            <div className="mb-2 flex items-center gap-2">
              <Truck className="h-4 w-4 text-orange-400" />
              <h2 className="font-display text-sm font-semibold text-white">Truck matching</h2>
            </div>
            <Field label="Target RPM">
              <Input type="number" value={targetRpm} onChange={(e) => setTargetRpm(num(e.target.value))} />
            </Field>
            <div className="mt-2 space-y-1.5">
              {!parsed && <p className="text-xs text-slate-500">Read a load first to get truck suggestions.</p>}
              {parsed && suggestions.length === 0 && <p className="text-xs text-slate-500">No trucks on file. Add trucks on the Trucks page.</p>}
              {parsed && suggestions.map((s) => (
                <div key={s.truck.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <div>
                    <p className="text-sm text-white">{s.truck.truck_number} · {s.truck.equipment_type}</p>
                    <p className="text-[11px] text-slate-500">{s.truck.current_city}, {s.truck.current_state} · {s.reason}</p>
                  </div>
                  <Badge label={s.truck.status} />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="mb-2 font-display text-sm font-semibold text-white">Email drafts</h2>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setDraft(negotiationEmail(parsedLoad, targetRpm))}>Broker rate email</Button>
              <Select value={carrierForEmail} onChange={(e) => setCarrierForEmail(e.target.value)} className="w-auto">
                <option value="">Choose carrier</option>
                {data.carriers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </Select>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const c = data.carriers.find((x) => x.id === carrierForEmail)
                  setDraft(carrierIntroEmail(c?.company_name || 'your company', c?.equipment_types?.[0] || 'freight'))
                }}
              >
                Carrier email
              </Button>
            </div>
            {draft && (
              <div className="mt-2">
                <Textarea rows={10} value={draft} onChange={(e) => setDraft(e.target.value)} />
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(draft)}><Copy className="h-3.5 w-3.5" /> Copy</Button>
                  <Button size="sm" variant="ghost" onClick={() => (window.location.href = 'mailto:?subject=' + encodeURIComponent(draft.split('\n')[0].replace('Subject: ', '')) + '&body=' + encodeURIComponent(draft))}>
                    Open in mail app
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.15fr_.85fr]">
        <Card>
          <h2 className="mb-2 font-display text-sm font-semibold text-white">Ask about the company</h2>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {messages.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
                <p className={`inline-block max-w-[92%] rounded-xl px-3 py-2 text-xs leading-relaxed ${m.role === 'user' ? 'bg-orange-500/15 text-orange-100' : 'border border-white/10 bg-white/[0.03] text-slate-300'}`}>
                  {m.text}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Input value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} placeholder="Which trucks are available?" />
            <Button onClick={ask}><Send className="h-4 w-4" /></Button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Answers come from this account's records, not from an external AI service.</p>
        </Card>

        <Card>
          <h2 className="mb-2 flex items-center gap-2 font-display text-sm font-semibold text-white"><FileWarning className="h-4 w-4 text-orange-400" /> Missing documents</h2>
          {docsNeeded.length === 0 && <p className="text-xs text-slate-500">No missing documents for delivered loads.</p>}
          <div className="space-y-1.5">
            {docsNeeded.slice(0, 8).map((m) => (
              <div key={m.load.id + m.doc} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <span className="text-slate-300">{m.load.load_number} — {m.doc}</span>
                <Badge label={m.load.status} />
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <p className="text-[10px] uppercase tracking-[0.16em] text-orange-300">Next-load planning</p>
            <p className="mt-1 text-xs text-slate-400">
              {data.trucks.filter((t) => ['Available', 'Empty'].includes(t.status)).length} trucks are free. Use the Dispatch
              Board to search reloads near their delivery city and cut deadhead miles.
            </p>
          </div>
        </Card>
      </div>

      <Card className="mt-3">
        <p className="text-[11px] leading-relaxed text-slate-500">
          AI features here are rule based and run on your device. They never book a load, send an email or change a rate
          without a person pressing Save. Today is {fmtDate(today())}. Signed in as {profile?.full_name}.
        </p>
      </Card>

      <LoadForm
        open={formOpen}
        initial={parsedLoad}
        onClose={() => setFormOpen(false)}
        onSaved={async (id) => {
          const broker = data.brokers.find((b) => b.mc_number && parsed?.broker_mc && b.mc_number === parsed.broker_mc)
          if (broker && id) {
            const l = data.loads.find((x) => x.id === id)
            if (l) await save('loads', { ...l, broker_id: broker.id })
          }
        }}
      />
    </div>
  )
}

function Info({ label, value }: { label: string; value?: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
      <p className="text-[9.5px] uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="truncate text-xs text-slate-200">{value || '—'}</p>
    </div>
  )
}
