import type { Load, Truck, Profile } from './types'
import { loadFinance, num } from './calc'

/**
 * Local, rule-based assistant. No paid AI API is used: every result is a
 * suggestion that a person must review and approve before anything is saved.
 */

export interface ParsedLoad {
  broker_name?: string
  broker_mc?: string
  broker_contact?: string
  pickup_address?: string
  pickup_city?: string
  pickup_state?: string
  pickup_zip?: string
  pickup_date?: string
  pickup_time?: string
  delivery_address?: string
  delivery_city?: string
  delivery_state?: string
  delivery_zip?: string
  delivery_date?: string
  delivery_time?: string
  commodity?: string
  weight?: number
  pieces?: number
  gross_rate?: number
  loaded_miles?: number
  deadhead_miles?: number
  equipment?: string
  reference?: string
}

const STATES =
  'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|ON|QC|BC|AB|MB|SK|NS|NB|NL|PE'

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Extracts load fields from pasted rate-confirmation or broker email text. */
export function parseRateConfirmation(text: string): ParsedLoad {
  const out: ParsedLoad = {}
  const t = text.replace(/\r/g, '')
  const lines = t.split('\n').map(clean).filter(Boolean)

  const grab = (re: RegExp): string | undefined => {
    const m = t.match(re)
    return m ? clean(m[1]) : undefined
  }

  out.broker_name = grab(/(?:broker|company|bill\s*to)\s*[:\-]\s*([^\n]{2,60})/i)
  out.broker_mc = grab(/(?:mc|motor\s*carrier)\s*(?:#|no\.?|number)?\s*[:\-]?\s*(\d{4,8})/i)
  out.broker_contact = grab(/(?:contact|rep|representative|agent)\s*[:\-]\s*([A-Za-z .'-]{2,40})/i)
  out.reference = grab(/(?:load|ref|reference|pro)\s*(?:#|no\.?|number)\s*[:\-]?\s*([A-Z0-9-]{3,20})/i)
  out.commodity = grab(/commodity\s*[:\-]\s*([^\n]{2,60})/i)

  const rate = grab(/(?:total\s*(?:rate|pay)|gross|line\s*haul|rate)\s*[:\-]?\s*\$?([\d,]+(?:\.\d{1,2})?)/i)
  if (rate) out.gross_rate = num(rate)
  const weight = grab(/weight\s*[:\-]?\s*([\d,]{2,7})/i)
  if (weight) out.weight = num(weight)
  const pieces = grab(/(?:pieces|pcs|pallets|units)\s*[:\-]?\s*(\d{1,6})/i)
  if (pieces) out.pieces = num(pieces)
  const loaded = grab(/(?:loaded|total|trip)\s*miles?\s*[:\-]?\s*([\d,]{1,6})/i)
  if (loaded) out.loaded_miles = num(loaded)
  const dead = grab(/dead\s*head(?:\s*miles?)?\s*[:\-]?\s*([\d,]{1,6})/i)
  if (dead) out.deadhead_miles = num(dead)

  for (const eq of ['Reefer', 'Dry Van', 'Flatbed', 'Box Truck', 'Hotshot', 'Power Only', 'Sprinter Van']) {
    if (new RegExp(eq.replace(' ', '\\s*'), 'i').test(t)) {
      out.equipment = eq
      break
    }
  }

  // Pickup and delivery blocks: use the words around them.
  const pickupBlock = t.match(/pick\s*-?\s*up[\s\S]{0,420}?(?=deliver|drop|consignee|\n\n\n|$)/i)?.[0]
  const deliveryBlock =
    t.match(/deliver(?:y)?[\s\S]{0,420}?(?=pick\s*-?\s*up|pickup|\n\n\n|$)/i)?.[0] ??
    t.match(/drop\s*-?\s*off[\s\S]{0,420}?$/i)?.[0]

  const readPlace = (block?: string) => {
    if (!block) return {}
    const state = block.match(new RegExp(`\\b(${STATES})\\b\\s*,?\\s*(\\d{5})?`))
    const zip = block.match(/\b(\d{5})(?:-\d{4})?\b/)
    const cityLine = block
      .split('\n')
      .map(clean)
      .find((l) => new RegExp(`,\\s*(${STATES})\\b`, 'i').test(l))
    let city: string | undefined
    if (cityLine) {
      const m = cityLine.match(new RegExp(`([A-Za-z .'-]{2,30})\\s*,?\\s*(${STATES})`, 'i'))
      city = m ? clean(m[1]) : undefined
    }
    const addr = block
      .split('\n')
      .map(clean)
      .find((l) => /^\d+\s+[A-Za-z]/.test(l))
    const date = block.match(
      /\b(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s*\d{4}?)\b/i,
    )
    const time = block.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/i)
    return {
      state: state?.[1]?.toUpperCase(),
      zip: zip?.[1],
      city,
      addr,
      date: date ? normalizeDate(date[1]) : undefined,
      time: time ? time[1].toUpperCase() : undefined,
    }
  }

  const p = readPlace(pickupBlock)
  const d = readPlace(deliveryBlock)

  out.pickup_address = p.addr
  out.pickup_city = p.city
  out.pickup_state = p.state
  out.pickup_zip = p.zip
  out.pickup_date = p.date
  out.pickup_time = p.time
  out.delivery_address = d.addr
  out.delivery_city = d.city
  out.delivery_state = d.state
  out.delivery_zip = d.zip
  out.delivery_date = d.date
  out.delivery_time = d.time

  // Fallback for one-line route text such as "Dallas, TX -> Atlanta, GA".
  if (!out.pickup_state || !out.delivery_state) {
    const route = t.match(
      new RegExp(`([A-Za-z .'-]{2,30}),\\s*(${STATES})\\s*(?:->|to|→|—|-)\\s*([A-Za-z .'-]{2,30}),\\s*(${STATES})`, 'i'),
    )
    if (route) {
      out.pickup_city = out.pickup_city || clean(route[1])
      out.pickup_state = out.pickup_state || route[2].toUpperCase()
      out.delivery_city = out.delivery_city || clean(route[3])
      out.delivery_state = out.delivery_state || route[4].toUpperCase()
    }
  }

  if (!out.broker_name && lines.length) out.broker_name = lines[0].slice(0, 60)
  return out
}

export function normalizeDate(raw: string): string {
  const s = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (mdy) {
    const y = mdy[3].length === 2 ? '20' + mdy[3] : mdy[3]
    return `${y}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`
  }
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}

/** Trucks near the pickup: same state first, then any available truck. */
export function suggestTrucks(load: Partial<Load>, trucks: Truck[]): Array<{ truck: Truck; reason: string }> {
  const usable = trucks.filter((t) => !['Maintenance', 'Out of Service'].includes(t.status))
  const scored = usable.map((truck) => {
    let score = 0
    const reasons: string[] = []
    if (load.equipment && truck.equipment_type === load.equipment) {
      score += 40
      reasons.push('equipment match')
    }
    if (load.pickup_state && truck.current_state === load.pickup_state) {
      score += 40
      reasons.push('in pickup state')
    }
    if (truck.status === 'Available' || truck.status === 'Empty') {
      score += 20
      reasons.push('available')
    }
    if (load.carrier_id && truck.carrier_id === load.carrier_id) {
      score += 10
      reasons.push('same carrier')
    }
    return { truck, score, reason: reasons.join(', ') || 'general fit' }
  })
  return scored.sort((a, b) => b.score - a.score).slice(0, 5).map(({ truck, reason }) => ({ truck, reason }))
}

export function missingDocuments(load: Load): string[] {
  const done = load.status === 'Delivered' || load.status === 'Invoiced' || load.status === 'Paid'
  if (!done) return []
  return ['Proof of Delivery', 'BOL']
}

export function negotiationEmail(load: Partial<Load> & { reference?: string }, targetRpm: number): string {
  const f = loadFinance(load)
  const target = Math.max(targetRpm, f.rpm)
  const ask = f.totalMiles
  const newGross = target * (f.totalMiles || 0)
  return `Subject: Rate on load ${load.load_number || load.reference || ''} — ${load.pickup_city || 'pickup'}, ${load.pickup_state || ''} to ${load.delivery_city || 'delivery'}, ${load.delivery_state || ''}

Hello ${load.broker_contact || 'there'},

Thank you for the opportunity on load ${load.load_number || ''}.

We have a truck that can cover this lane. The posted rate works out to $${f.rpm.toFixed(2)} per mile over ${Math.round(ask)} total miles. To cover fuel and deadhead we need $${target.toFixed(2)} per mile, which is $${newGross.toFixed(0)} all-in.

Can you update the rate confirmation to $${newGross.toFixed(0)}?

Thank you,
Tech Logistics63 Dispatch
dispatcher@techlogistics63.com`
}

export function carrierIntroEmail(carrierName: string, equipment: string): string {
  const today = new Date().toLocaleDateString('en-US')
  return `Subject: Reliable ${equipment || 'freight'} capacity for ${carrierName}

Hello,

Tech Logistics63 is a dispatch service for USA and Canada carriers. We work with vetted carriers on ${equipment || 'freight'} lanes and handle rate negotiation, paperwork and check calls.

If you have trucks that need loads, reply with your MC number, equipment and current location. We will send matching loads the same day.

Best regards,
Tech Logistics63 Dispatch
dispatcher@techlogistics63.com
${today}`
}

/** Answers common dispatch questions from the live data in this account. */
export function answerQuestion(
  q: string,
  ctx: { loads: Load[]; trucks: Truck[]; profile: Profile | null; brokers: { company_name: string; blacklisted: boolean }[] },
): string {
  const s = q.toLowerCase()
  const active = ctx.loads.filter((l) => ['Booked', 'Dispatched', 'In Transit', 'At Pickup', 'Loaded', 'At Delivery'].includes(l.status))
  const delivered = ctx.loads.filter((l) => ['Delivered', 'Invoiced', 'Paid'].includes(l.status))
  const revenue = delivered.reduce((a, l) => a + num(l.gross_rate), 0)
  const available = ctx.trucks.filter((t) => t.status === 'Available' || t.status === 'Empty')

  if (/revenue|profit|money|earn/.test(s)) {
    const gross = ctx.loads.reduce((a, l) => a + num(l.gross_rate), 0)
    return `Delivered revenue is $${revenue.toFixed(2)} from ${delivered.length} loads. Gross on all loads is $${gross.toFixed(2)}. Open the Profit and Loss report for the full breakdown.`
  }
  if (/available|truck|capacity|empty/.test(s)) {
    if (!available.length) return 'No truck is marked Available or Empty right now. Update truck status on the Trucks page.'
    return `${available.length} truck(s) are free: ${available
      .map((t) => `${t.truck_number} (${t.equipment_type}, ${t.current_city} ${t.current_state})`)
      .join('; ')}.`
  }
  if (/booked|active|open|transit|load/.test(s)) {
    if (!active.length) return 'There are no open loads right now. Book a load from the Loads page.'
    return `${active.length} load(s) are open: ${active
      .map((l) => `${l.load_number} ${l.pickup_city} → ${l.delivery_city} (${l.status})`)
      .join('; ')}.`
  }
  if (/broker|blacklist|credit|payment/.test(s)) {
    const bad = ctx.brokers.filter((b) => b.blacklisted)
    return `The broker database has ${ctx.brokers.length} records and ${bad.length} flagged broker(s). Payment terms and credit notes are on the Brokers page.`
  }
  if (/rpm|rate|margin/.test(s)) {
    const rpms = ctx.loads.map((l) => loadFinance(l)).filter((f) => f.rpm > 0)
    const avg = rpms.length ? rpms.reduce((a, f) => a + f.rpm, 0) / rpms.length : 0
    return `Average RPM across ${rpms.length} rated loads is $${avg.toFixed(2)}. Use the rate calculator on the Loads page before you book.`
  }
  if (/doc|pod|bol|paperwork/.test(s)) {
    return `Open the Documents page to see uploads. Missing POD and BOL for delivered loads are listed in Notifications and on each load.`
  }
  return `I can answer questions about loads, trucks, RPM, revenue, brokers and documents. Try: "Which trucks are available?" or "What is our revenue?". Signed in as ${ctx.profile?.full_name || 'staff'}.`
}
