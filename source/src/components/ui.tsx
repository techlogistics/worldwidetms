import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Search, AlertTriangle, Inbox } from 'lucide-react'

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ')

export function Card({
  children,
  className,
  as: Tag = 'section',
}: {
  children: React.ReactNode
  className?: string
  as?: keyof JSX.IntrinsicElements
}) {
  return (
    <Tag
      className={cx(
        'rounded-2xl border border-white/10 bg-[#0A101C]/85 bg-gradient-to-b from-white/[0.055] to-white/[0.02] p-4 shadow-card backdrop-blur-sm sm:p-5',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'soft' | 'danger' | 'gold'
  size?: 'sm' | 'md'
}

export function Button({ variant = 'primary', size = 'md', className, ...rest }: ButtonProps) {
  const styles: Record<string, string> = {
    primary:
      'bg-gradient-to-b from-orange-400 to-orange-600 text-white border-orange-500/40 hover:brightness-110 shadow-glow',
    gold: 'bg-gradient-to-b from-[#EBD6A9] to-[#D8B36A] text-[#1B1407] border-[#D8B36A]/50 hover:brightness-105',
    ghost: 'bg-white/[0.04] text-slate-200 border-white/15 hover:bg-white/[0.09] hover:border-white/25',
    soft: 'bg-orange-500/10 text-orange-200 border-orange-500/30 hover:bg-orange-500/20',
    danger: 'bg-rose-500/10 text-rose-200 border-rose-500/30 hover:bg-rose-500/20',
  }
  return (
    <button
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl border font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
        styles[variant],
        className,
      )}
    />
  )
}

export function Field({
  label,
  children,
  hint,
  className,
  required,
}: {
  label: string
  children: React.ReactNode
  hint?: string
  className?: string
  required?: boolean
}) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
        {label} {required && <span className="text-orange-400">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  )
}

const inputBase =
  'w-full rounded-xl border border-white/12 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/20'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  (props, ref) => <input ref={ref} {...props} className={cx(inputBase, props.className)} />,
)
Input.displayName = 'Input'

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  (props, ref) => (
    <select ref={ref} {...props} className={cx(inputBase, 'appearance-none', props.className)} />
  ),
)
Select.displayName = 'Select'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  (props, ref) => <textarea ref={ref} {...props} className={cx(inputBase, 'min-h-[84px]', props.className)} />,
)
Textarea.displayName = 'Textarea'

const statusTones: Record<string, string> = {
  New: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  Available: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  Quoted: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
  Booked: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  Dispatched: 'bg-orange-500/10 text-orange-300 border-orange-500/30',
  'At Pickup': 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30',
  Loaded: 'bg-teal-500/10 text-teal-300 border-teal-500/30',
  'In Transit': 'bg-blue-500/10 text-blue-300 border-blue-500/30',
  'At Delivery': 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
  Delivered: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  Invoiced: 'bg-fuchsia-500/10 text-fuchsia-300 border-fuchsia-500/30',
  Paid: 'bg-green-500/10 text-green-300 border-green-500/30',
  Cancelled: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
  Empty: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  Maintenance: 'bg-yellow-500/10 text-yellow-300 border-yellow-500/30',
  'Out of Service': 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  Active: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  Pending: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  Inactive: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
  Sent: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  Draft: 'bg-slate-500/10 text-slate-300 border-slate-500/30',
  Overdue: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  'Partially Paid': 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  New_: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  blocked: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  pending: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  active: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
}

export function Badge({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
        statusTones[label] || 'bg-white/[0.06] text-slate-300 border-white/10',
        className,
      )}
    >
      {label}
    </span>
  )
}

export function Stat({
  label,
  value,
  sub,
  icon,
  tone = 'default',
}: {
  label: string
  value: React.ReactNode
  sub?: string
  icon?: React.ReactNode
  tone?: 'default' | 'good' | 'bad' | 'gold'
}) {
  const tones: Record<string, string> = {
    default: 'text-white',
    good: 'text-emerald-300',
    bad: 'text-rose-300',
    gold: 'text-[#EBD6A9]',
  }
  return (
    <Card className="flex items-start justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="truncate text-[11px] uppercase tracking-[0.16em] text-slate-400">{label}</p>
        <p className={cx('mt-1.5 font-display text-2xl font-semibold', tones[tone])}>{value}</p>
        {sub && <p className="mt-0.5 truncate text-[11px] text-slate-500">{sub}</p>}
      </div>
      {icon && <span className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-orange-300">{icon}</span>}
    </Card>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[27px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || 'Search…'}
        className={cx(inputBase, 'pl-9')}
      />
    </div>
  )
}

export interface Column<T> {
  key: string
  label: string
  render?: (row: T) => React.ReactNode
  className?: string
}

export function DataTable<T>({
  columns,
  rows,
  empty = 'No records yet.',
  actions,
  keyOf,
  onRowClick,
}: {
  columns: Column<T>[]
  rows: T[]
  empty?: string
  actions?: (row: T) => React.ReactNode
  keyOf?: (row: T) => string
  onRowClick?: (row: T) => void
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/40">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-white/10 bg-white/[0.03]">
            {columns.map((c) => (
              <th
                key={c.key}
                className="whitespace-nowrap px-3 py-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-400"
              >
                {c.label}
              </th>
            ))}
            {actions && <th className="px-3 py-2.5 text-right text-[10.5px] uppercase tracking-[0.14em] text-slate-400">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={keyOf ? keyOf(row) : ((row as { id?: string }).id ?? i)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cx(
                'border-b border-white/[0.06] transition last:border-0 hover:bg-orange-500/[0.045]',
                onRowClick && 'cursor-pointer',
              )}
            >
              {columns.map((c) => (
                <td key={c.key} className={cx('px-3 py-2.5 align-middle text-slate-300', c.className)}>
                  {c.render ? c.render(row) : ((row as Record<string, unknown>)[c.key] as React.ReactNode) ?? '—'}
                </td>
              ))}
              {actions && <td className="px-3 py-2.5 text-right">{actions(row)}</td>}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={columns.length + (actions ? 1 : 0)} className="px-4 py-10 text-center text-sm text-slate-500">
                <Inbox className="mx-auto mb-2 h-6 w-6 opacity-50" />
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6">
      <div
        className={cx(
          'my-4 w-full animate-rise rounded-2xl border border-white/12 bg-[#0B1220] shadow-2xl',
          wide ? 'max-w-5xl' : 'max-w-2xl',
        )}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="font-display text-lg font-semibold text-white">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-400 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-4 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-white/10 px-4 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export interface FormField {
  name: string
  label: string
  type?: 'text' | 'number' | 'date' | 'time' | 'email' | 'tel' | 'select' | 'textarea' | 'password'
  options?: { value: string; label: string }[]
  placeholder?: string
  span?: 1 | 2 | 3
  required?: boolean
  hint?: string
  step?: string
}

export function RecordModal({
  open,
  title,
  fields,
  initial,
  onClose,
  onSubmit,
  wide,
}: {
  open: boolean
  title: string
  fields: FormField[]
  initial: Record<string, unknown>
  onClose: () => void
  onSubmit: (values: Record<string, unknown>) => Promise<string | null> | void
  wide?: boolean
}) {
  const [values, setValues] = useState<Record<string, unknown>>(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setValues(initial)
      setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, JSON.stringify(initial)])

  const set = (name: string, v: unknown) => setValues((prev) => ({ ...prev, [name]: v }))

  const submit = async () => {
    for (const f of fields) {
      if (f.required && (values[f.name] === undefined || values[f.name] === null || values[f.name] === '')) {
        setError(`Please fill "${f.label}".`)
        return
      }
    }
    setBusy(true)
    const err = await onSubmit(values)
    setBusy(false)
    if (err) setError(err)
    else onClose()
  }

  return (
    <Modal open={open} title={title} onClose={onClose} wide={wide} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
      </>
    }>
      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => {
          const span = f.span === 2 ? 'sm:col-span-2' : f.span === 3 ? 'sm:col-span-2 lg:col-span-3' : ''
          const common = {
            value: (values[f.name] as string | number | undefined) ?? '',
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
              set(f.name, f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value),
            placeholder: f.placeholder,
          }
          return (
            <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={span}>
              {f.type === 'select' ? (
                <Select {...common}>
                  <option value="">— select —</option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              ) : f.type === 'textarea' ? (
                <Textarea {...common} />
              ) : (
                <Input
                  {...common}
                  type={f.type || 'text'}
                  step={f.step || (f.type === 'number' ? 'any' : undefined)}
                />
              )}
            </Field>
          )
        })}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">
        Fields marked <span className="text-orange-400">*</span> are required. Changes are saved to your account data.
      </p>
    </Modal>
  )
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: string[]
  active: string
  onChange: (t: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
      {tabs.map((t) => (
        <button
          key={t}
          onClick={() => onChange(t)}
          className={cx(
            'rounded-lg px-3 py-1.5 text-xs font-medium transition',
            active === t ? 'bg-orange-500/20 text-orange-200' : 'text-slate-400 hover:text-white',
          )}
        >
          {t}
        </button>
      ))}
    </div>
  )
}

export function useSearch<T>(rows: T[], keys: (keyof T | ((r: T) => string))[]) {
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((r) =>
      keys.some((k) => {
        const v = typeof k === 'function' ? k(r) : r[k]
        return String(v ?? '').toLowerCase().includes(needle)
      }),
    )
  }, [rows, keys, q])
  return { q, setQ, filtered }
}
