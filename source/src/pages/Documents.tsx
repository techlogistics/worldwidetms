import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Upload, Download, Trash2, FileText, AlertTriangle, Mail, PenLine } from 'lucide-react'
import { useStore } from '../lib/store'
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, SearchInput, Select, Stat } from '../components/ui'
import { fmtDate, fmtDateTime, newId } from '../lib/calc'
import { DOC_TYPES, type Doc } from '../lib/types'
import { supabase } from '../lib/supabase'
import { deleteFile, getFile, putFile } from '../lib/fileStore'

const BUCKET = 'documents'
const IDB_PREFIX = 'idb:'
const MAX_BYTES = 25 * 1024 * 1024
const fileKey = (email: string | undefined, docId: string) => `${(email || 'user').toLowerCase()}::${docId}`

export default function Documents() {
  const { data, save, remove, can, profile, demo } = useStore()
  const [params] = useSearchParams()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [loadFilter, setLoadFilter] = useState(params.get('load') || '')
  const [carrierFilter, setCarrierFilter] = useState(params.get('carrier') || '')
  const [open, setOpen] = useState(false)
  const [signing, setSigning] = useState<Doc | null>(null)
  const [signName, setSignName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [form, setForm] = useState({
    doc_type: 'Rate Confirmation',
    load_id: params.get('load') || '',
    carrier_id: params.get('carrier') || '',
    driver_id: '',
    expires_at: '',
  })

  useEffect(() => {
    if (params.get('load')) setLoadFilter(params.get('load') || '')
    if (params.get('carrier')) setCarrierFilter(params.get('carrier') || '')
  }, [params])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.documents
      .filter((d) => !type || d.doc_type === type)
      .filter((d) => !loadFilter || d.load_id === loadFilter)
      .filter((d) => !carrierFilter || d.carrier_id === carrierFilter)
      .filter((d) => !needle || [d.name, d.doc_type].join(' ').toLowerCase().includes(needle))
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  }, [data.documents, q, type, loadFilter, carrierFilter])

  const missing = useMemo(() => {
    return data.loads
      .filter((l) => ['Delivered', 'Invoiced', 'Paid'].includes(l.status))
      .filter((l) => !data.documents.some((d) => d.load_id === l.id && d.doc_type === 'POD'))
      .map((l) => ({ load: l, missing: ['POD', ...(data.documents.some((d) => d.load_id === l.id && d.doc_type === 'BOL') ? [] : ['BOL'])] }))
  }, [data.loads, data.documents])

  const upload = async (files: FileList | null) => {
    if (!files || !files.length) return
    setBusy(true)
    setErr(null)
    for (const file of Array.from(files)) {
      if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) {
        setErr('Only PDF, JPG and PNG files are allowed.')
        continue
      }
      const docId = newId()
      let path: string | null = null
      if (demo) {
        if (file.size > MAX_BYTES) {
          setErr(`${file.name} is larger than 25 MB. Pick a smaller file.`)
          continue
        }
        const key = fileKey(profile?.email, docId)
        const ok = await putFile(key, file)
        if (!ok) {
          setErr(`Could not save ${file.name} on this device. Check browser storage and try again.`)
          continue
        }
        path = IDB_PREFIX + key
      } else if (supabase) {
        const clean = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        path = `${profile?.company_id || 'company'}/${form.load_id || 'general'}/${Date.now()}-${clean}`
        const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false })
        if (error) {
          setErr(`Upload failed: ${error.message}. Create a private storage bucket named "${BUCKET}".`)
          continue
        }
      }
      const row: Partial<Doc> = {
        id: docId,
        name: file.name,
        doc_type: form.doc_type,
        load_id: form.load_id || null,
        carrier_id: form.carrier_id || null,
        driver_id: form.driver_id || null,
        file_path: path,
        file_data: null,
        mime_type: file.type,
        size_bytes: file.size,
        expires_at: form.expires_at || null,
        uploaded_by: profile?.id || null,
      }
      const e = await save('documents', row as Doc)
      if (e) {
        setErr(e)
        if (demo && path?.startsWith(IDB_PREFIX)) void deleteFile(path.slice(IDB_PREFIX.length))
      }
    }
    setBusy(false)
    setOpen(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  const download = async (d: Doc) => {
    if (d.file_data) {
      const a = document.createElement('a')
      a.href = d.file_data
      a.download = d.name
      a.click()
      return
    }
    if (d.file_path?.startsWith(IDB_PREFIX)) {
      const blob = await getFile(d.file_path.slice(IDB_PREFIX.length))
      if (!blob) return window.alert('The saved file was not found on this device.')
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = d.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      return
    }
    if (!d.file_path || !supabase) {
      window.alert('This record has no stored file.')
      return
    }
    const { data: signed, error } = await supabase.storage.from(BUCKET).createSignedUrl(d.file_path, 60)
    if (error || !signed) return window.alert(error?.message || 'Could not create a download link.')
    window.open(signed.signedUrl, '_blank')
  }

  const del = async (d: Doc) => {
    if (!window.confirm(`Delete document ${d.name}?`)) return
    if (d.file_path?.startsWith(IDB_PREFIX)) await deleteFile(d.file_path.slice(IDB_PREFIX.length))
    else if (d.file_path && supabase) await supabase.storage.from(BUCKET).remove([d.file_path])
    const e = await remove('documents', d.id)
    if (e) window.alert(e)
  }

  const emailDoc = (d: Doc) => {
    const load = data.loads.find((l) => l.id === d.load_id)
    const broker = data.brokers.find((b) => b.id === load?.broker_id)
    const to = broker?.email || ''
    const subject = encodeURIComponent(`Documents for load ${load?.load_number || ''}`)
    const body = encodeURIComponent(
      `Hello,\n\nPlease find the ${d.doc_type} for load ${load?.load_number || ''} (${load?.pickup_city || ''} to ${load?.delivery_city || ''}).\n\nAttach the file from your Downloads folder.\n\nThank you,\nTech Logistics63 Dispatch`,
    )
    window.location.href = `mailto:${to}?subject=${subject}&body=${body}`
  }

  const sign = async () => {
    if (!signing || signName.trim().length < 3) return
    const e = await save('documents', {
      ...signing,
      id: undefined,
      name: `E-signature — ${signName.trim()} — ${new Date().toLocaleDateString('en-US')}`,
      doc_type: 'Signature',
      file_path: null,
      created_at: undefined,
    } as unknown as Doc)
    if (e) return window.alert(e)
    setSigning(null)
    setSignName('')
  }

  return (
    <div>
      <PageHeader
        title="Documents & Paperwork"
        subtitle="Rate confirmations, BOL, POD, receipts and compliance files, linked to loads and carriers."
        actions={can('documents') ? <Button size="sm" onClick={() => setOpen(true)}><Upload className="h-4 w-4" /> Upload</Button> : undefined}
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Documents" value={data.documents.length} />
        <Stat label="Delivered loads" value={data.loads.filter((l) => ['Delivered', 'Invoiced', 'Paid'].includes(l.status)).length} />
        <Stat label="Missing POD/BOL" value={missing.length} tone={missing.length ? 'bad' : 'good'} />
        <Stat label="Storage" value={demo ? 'This device' : 'Supabase'} sub={demo ? 'Your own file space' : 'Private bucket'} />
      </div>

      {missing.length > 0 && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Missing document alert</p>
          <ul className="mt-1 list-inside list-disc">
            {missing.slice(0, 6).map((m) => (
              <li key={m.load.id}>{m.load.load_number} — missing {m.missing.join(' and ')}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search documents…" className="w-full sm:w-60" />
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-auto">
          <option value="">All types</option>
          {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        <Select value={loadFilter} onChange={(e) => setLoadFilter(e.target.value)} className="w-auto">
          <option value="">All loads</option>
          {data.loads.map((l) => <option key={l.id} value={l.id}>{l.load_number}</option>)}
        </Select>
        <Select value={carrierFilter} onChange={(e) => setCarrierFilter(e.target.value)} className="w-auto">
          <option value="">All carriers</option>
          {data.carriers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </Select>
      </div>

      <DataTable
        rows={rows}
        keyOf={(r) => r.id}
        empty="No documents yet. Upload a rate confirmation or POD."
        columns={[
          {
            key: 'name',
            label: 'Document',
            render: (d) => (
              <div className="flex items-start gap-2">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                <div>
                  <p className="max-w-[240px] truncate font-medium text-white">{d.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {d.mime_type || 'file'} · {!d.size_bytes ? '0 KB' : d.size_bytes < 1024 ? '<1 KB' : `${Math.round(d.size_bytes / 1024)} KB`}
                  </p>
                </div>
              </div>
            ),
          },
          { key: 'doc_type', label: 'Type', render: (d) => <Badge label={d.doc_type} /> },
          {
            key: 'load',
            label: 'Linked load',
            render: (d) => {
              const l = data.loads.find((x) => x.id === d.load_id)
              return <span className="text-xs">{l ? `${l.load_number} (${l.pickup_city} → ${l.delivery_city})` : '—'}</span>
            },
          },
          { key: 'carrier', label: 'Carrier', render: (d) => <span className="text-xs">{data.carriers.find((c) => c.id === d.carrier_id)?.company_name || '—'}</span> },
          { key: 'expires', label: 'Expires', render: (d) => <span className="text-xs">{d.expires_at ? fmtDate(d.expires_at) : '—'}</span> },
          { key: 'created', label: 'Uploaded', render: (d) => <span className="text-xs">{fmtDateTime(d.created_at)}</span> },
        ]}
        actions={(d) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" title="Download" onClick={() => void download(d)}><Download className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant="ghost" title="Email to broker" onClick={() => emailDoc(d)}><Mail className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant="ghost" title="E-sign" onClick={() => setSigning(d)}><PenLine className="h-3.5 w-3.5" /></Button>
            {can('documents') && <Button size="sm" variant="danger" title="Delete" onClick={() => void del(d)}><Trash2 className="h-3.5 w-3.5" /></Button>}
          </div>
        )}
      />

      <Card className="mt-3">
        <p className="text-xs leading-relaxed text-slate-400">
          Files go to a private Supabase Storage bucket named <span className="text-slate-200">documents</span>. Access uses
          short-lived signed links. Without a server connection the file is saved in this user's own file space on this
          device (IndexedDB, up to 25 MB per file) and can be downloaded again. The Email button opens your own mail app
          with the broker address filled in; attach the downloaded file.
        </p>
      </Card>

      <Modal
        open={open}
        title="Upload document"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void upload(fileRef.current?.files || null)}>{busy ? 'Uploading…' : 'Upload'}</Button>
          </>
        }
      >
        {err && <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{err}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Document type">
            <Select value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value })}>
              {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Expiry date (optional)">
            <Input type="date" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} />
          </Field>
          <Field label="Link to load">
            <Select value={form.load_id} onChange={(e) => setForm({ ...form, load_id: e.target.value })}>
              <option value="">— none —</option>
              {data.loads.map((l) => <option key={l.id} value={l.id}>{l.load_number}</option>)}
            </Select>
          </Field>
          <Field label="Link to carrier">
            <Select value={form.carrier_id} onChange={(e) => setForm({ ...form, carrier_id: e.target.value })}>
              <option value="">— none —</option>
              {data.carriers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </Select>
          </Field>
          <Field label="Link to driver">
            <Select value={form.driver_id} onChange={(e) => setForm({ ...form, driver_id: e.target.value })}>
              <option value="">— none —</option>
              {data.drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
            </Select>
          </Field>
          <Field label="Files (PDF, JPG, PNG)" className="sm:col-span-2">
            <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="w-full rounded-xl border border-white/12 bg-slate-950/60 px-3 py-2 text-sm text-slate-300" />
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!signing}
        title="E-signature"
        onClose={() => setSigning(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSigning(null)}>Cancel</Button>
            <Button onClick={sign}>Sign</Button>
          </>
        }
      >
        <p className="text-sm text-slate-300">Type your full legal name to sign “{signing?.name}”.</p>
        <p className="mt-1 text-xs text-slate-500">A signature record with your name and date is saved to this document.</p>
        <Field label="Full name" className="mt-3">
          <Input value={signName} onChange={(e) => setSignName(e.target.value)} placeholder="Your full name" />
        </Field>
      </Modal>
    </div>
  )
}
