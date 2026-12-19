import type { Load, Truck } from './types'

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now()

export const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export const money = (n: number): string =>
  '$' + (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const miles = (n: number): string => (Number.isFinite(n) ? n : 0).toLocaleString('en-US')

export const pct = (n: number): string => (Number.isFinite(n) ? n.toFixed(2) : '0.00') + '%'

export interface LoadFinance {
  totalMiles: number
  rpm: number
  dispatchFee: number
  carrierNet: number
  carrierExpenses: number
  netProfit: number
  margin: number
  driverPay: number
}

/** Single source of truth for the rate and profit calculator. */
export function loadFinance(l: Partial<Load>): LoadFinance {
  const gross = num(l.gross_rate)
  const loaded = num(l.loaded_miles)
  const dead = num(l.deadhead_miles)
  const totalMiles = loaded + dead
  const driverPay = num(l.driver_pay)
  const feePct = num(l.dispatch_fee_pct)
  const other = num(l.other_expenses)
  const dispatchFee = gross * (feePct / 100)
  const carrierNet = gross - dispatchFee
  const carrierExpenses = driverPay + other
  const netProfit = carrierNet - carrierExpenses
  return {
    totalMiles,
    rpm: totalMiles > 0 ? gross / totalMiles : 0,
    dispatchFee,
    carrierNet,
    carrierExpenses,
    netProfit,
    margin: gross > 0 ? (netProfit / gross) * 100 : 0,
    driverPay,
  }
}

export const emptyLoad = (): Partial<Load> => ({
  load_number: '',
  status: 'New',
  broker_name: '',
  broker_mc: '',
  broker_contact: '',
  pickup_address: '',
  pickup_city: '',
  pickup_state: '',
  pickup_zip: '',
  pickup_date: '',
  pickup_time: '',
  delivery_address: '',
  delivery_city: '',
  delivery_state: '',
  delivery_zip: '',
  delivery_date: '',
  delivery_time: '',
  commodity: '',
  weight: 0,
  pieces: 0,
  equipment: 'Dry Van',
  loaded_miles: 0,
  deadhead_miles: 0,
  gross_rate: 0,
  driver_pay: 0,
  dispatch_fee_pct: 6,
  other_expenses: 0,
  notes: '',
  carrier_id: null,
  truck_id: null,
  driver_id: null,
  dispatcher_id: null,
  broker_id: null,
})

export function nextLoadNumber(existing: string[]): string {
  const year = new Date().getFullYear()
  const prefix = `TL-${year}-`
  const nums = existing
    .filter((n) => n && n.startsWith(prefix))
    .map((n) => parseInt(n.slice(prefix.length), 10))
    .filter((n) => Number.isFinite(n))
  const next = (nums.length ? Math.max(...nums) : 0) + 1
  return prefix + String(next).padStart(4, '0')
}

export const today = (): string => new Date().toISOString().slice(0, 10)

export function fmtDate(d?: string | null): string {
  if (!d) return '—'
  const date = new Date(d.length <= 10 ? d + 'T12:00:00' : d)
  if (Number.isNaN(date.getTime())) return d
  return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
}

export function fmtDateTime(d?: string | null): string {
  if (!d) return '—'
  const date = new Date(d)
  if (Number.isNaN(date.getTime())) return d
  return date.toLocaleString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export const daysUntil = (d?: string | null): number | null => {
  if (!d) return null
  const then = new Date(d.length <= 10 ? d + 'T12:00:00' : d).getTime()
  if (Number.isNaN(then)) return null
  return Math.ceil((then - Date.now()) / 86400000)
}

export function inRange(dateStr: string | undefined, from?: string, to?: string): boolean {
  if (!dateStr) return false
  const d = dateStr.slice(0, 10)
  if (from && d < from) return false
  if (to && d > to) return false
  return true
}

export function rangeFor(preset: string): { from: string; to: string } {
  const now = new Date()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const start = new Date(now)
  const end = new Date(now)
  if (preset === 'today') return { from: iso(now), to: iso(now) }
  if (preset === 'yesterday') {
    start.setDate(now.getDate() - 1)
    return { from: iso(start), to: iso(start) }
  }
  if (preset === 'week') {
    const day = (now.getDay() + 6) % 7
    start.setDate(now.getDate() - day)
    return { from: iso(start), to: iso(end) }
  }
  if (preset === 'month') {
    start.setDate(1)
    return { from: iso(start), to: iso(end) }
  }
  start.setDate(1)
  start.setMonth(0)
  return { from: iso(start), to: iso(end) }
}

/** Two loads on the same truck overlap when their date windows intersect. */
export function activeLoadForTruck(truckId: string | null, loads: Load[]): Load | undefined {
  if (!truckId) return undefined
  return loads.find(
    (l) =>
      l.truck_id === truckId &&
      !['Delivered', 'Invoiced', 'Paid', 'Cancelled'].includes(l.status),
  )
}

export function truckConflicts(loads: Load[], trucks: Truck[]): string[] {
  const warnings: string[] = []
  for (const truck of trucks) {
    const active = loads.filter(
      (l) => l.truck_id === truck.id && !['Delivered', 'Invoiced', 'Paid', 'Cancelled'].includes(l.status),
    )
    if (active.length > 1) {
      warnings.push(
        `Truck ${truck.truck_number} has ${active.length} open loads (${active
          .map((l) => l.load_number)
          .join(', ')}).`,
      )
    }
  }
  return warnings
}

export function downloadFile(name: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function toCSV(rows: Record<string, unknown>[], headers?: string[]): string {
  if (!rows.length) return ''
  const cols = headers ?? Object.keys(rows[0])
  const esc = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n')
}

export function exportCSV(name: string, rows: Record<string, unknown>[]) {
  downloadFile(name.endsWith('.csv') ? name : name + '.csv', toCSV(rows))
}
