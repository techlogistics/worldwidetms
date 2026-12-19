export type Role =
  | 'super_admin'
  | 'company_admin'
  | 'dispatcher'
  | 'fleet_manager'
  | 'accounting'
  | 'driver'
  | 'carrier_user'

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  company_admin: 'Company Admin',
  dispatcher: 'Dispatcher',
  fleet_manager: 'Fleet Manager',
  accounting: 'Accounting Manager',
  driver: 'Driver',
  carrier_user: 'Carrier User',
}

export const ROLE_ACCESS: Record<Role, string> = {
  super_admin: 'Owner only: all data, users, approvals, billing and settings.',
  company_admin: 'Reserved. Not given to other users.',
  dispatcher: 'Loads, brokers, trucks, documents for assigned carriers.',
  fleet_manager: 'Trucks, drivers, loads and documents.',
  accounting: 'Invoices, expenses, settlements and reports.',
  driver: 'Own assigned loads only.',
  carrier_user: 'Own carrier data only.',
}

export const EQUIPMENT = [
  'Dry Van',
  'Reefer',
  'Flatbed',
  'Box Truck',
  'Hotshot',
  'Power Only',
  'Sprinter Van',
] as const

export type Equipment = (typeof EQUIPMENT)[number]

export type LoadStatus =
  | 'New'
  | 'Available'
  | 'Quoted'
  | 'Booked'
  | 'Dispatched'
  | 'At Pickup'
  | 'Loaded'
  | 'In Transit'
  | 'At Delivery'
  | 'Delivered'
  | 'Invoiced'
  | 'Paid'
  | 'Cancelled'

export const LOAD_STATUSES: LoadStatus[] = [
  'New',
  'Available',
  'Quoted',
  'Booked',
  'Dispatched',
  'At Pickup',
  'Loaded',
  'In Transit',
  'At Delivery',
  'Delivered',
  'Invoiced',
  'Paid',
  'Cancelled',
]

/** Loads that keep a truck busy (used for conflict checks). */
export const ACTIVE_LOAD_STATUSES: LoadStatus[] = [
  'Booked',
  'Dispatched',
  'At Pickup',
  'Loaded',
  'In Transit',
  'At Delivery',
]

export type TruckStatus =
  | 'Available'
  | 'Booked'
  | 'Loaded'
  | 'In Transit'
  | 'Empty'
  | 'Maintenance'
  | 'Out of Service'

export const TRUCK_STATUSES: TruckStatus[] = [
  'Available',
  'Booked',
  'Loaded',
  'In Transit',
  'Empty',
  'Maintenance',
  'Out of Service',
]

export const DRIVER_STATUSES = ['Available', 'On Duty', 'Off Duty', 'Unavailable'] as const
export const AUTHORITY_STATUSES = ['Active', 'Pending', 'Inactive'] as const
export const LEAD_STATUSES = ['New', 'Contacted', 'Interested', 'Agreement Sent', 'Signed', 'Lost'] as const
export const DOC_TYPES = [
  'Rate Confirmation',
  'BOL',
  'POD',
  'Lumper Receipt',
  'Scale Ticket',
  'Carrier Packet',
  'W-9',
  'Certificate of Insurance',
  'CDL',
  'Medical Card',
  'Dispatch Agreement',
  'Invoice',
  'Signature',
] as const
export const EXPENSE_TYPES = ['Fuel', 'Toll', 'Maintenance', 'Lumper', 'Parking', 'Other'] as const

export interface Profile {
  id: string
  email: string
  full_name: string
  role: Role
  company_id: string | null
  status: 'pending' | 'active' | 'blocked'
  carrier_ids: string[]
  phone?: string | null
  created_at?: string
}

export interface Company {
  id: string
  name: string
  created_at?: string
}

export interface Carrier {
  id: string
  company_name: string
  mc_number: string
  usdot_number: string
  contact_person: string
  phone: string
  email: string
  address: string
  city: string
  state: string
  zip: string
  equipment_types: string[]
  trucks_count: number
  authority_status: string
  insurance_expiry: string | null
  dispatcher_id: string | null
  notes: string
  commission_pct: number
  onboarded: boolean
  created_at?: string
}

export interface Truck {
  id: string
  carrier_id: string | null
  truck_number: string
  vin: string
  license_plate: string
  equipment_type: string
  trailer_type: string
  current_city: string
  current_state: string
  driver_id: string | null
  status: TruckStatus
  eld_provider: string
  insurance_expiry: string | null
  notes: string
  created_at?: string
}

export interface Driver {
  id: string
  carrier_id: string | null
  truck_id: string | null
  full_name: string
  phone: string
  email: string
  cdl_number: string
  cdl_state: string
  cdl_expiry: string | null
  medical_card_expiry: string | null
  pay_type: 'Percentage' | 'Per Mile' | 'Flat'
  pay_rate: number
  availability: string
  profile_id: string | null
  notes: string
  created_at?: string
}

export interface Broker {
  id: string
  company_name: string
  mc_number: string
  contact_person: string
  phone: string
  email: string
  website: string
  payment_terms: string
  days_to_pay: number
  credit_info: string
  credit_verified: boolean
  rating: number
  blacklisted: boolean
  notes: string
  created_at?: string
}

export interface Load {
  id: string
  load_number: string
  status: LoadStatus
  broker_id: string | null
  broker_name: string
  broker_mc: string
  broker_contact: string
  pickup_address: string
  pickup_city: string
  pickup_state: string
  pickup_zip: string
  pickup_date: string
  pickup_time: string
  delivery_address: string
  delivery_city: string
  delivery_state: string
  delivery_zip: string
  delivery_date: string
  delivery_time: string
  commodity: string
  weight: number
  pieces: number
  equipment: string
  loaded_miles: number
  deadhead_miles: number
  gross_rate: number
  driver_pay: number
  dispatch_fee_pct: number
  other_expenses: number
  carrier_id: string | null
  truck_id: string | null
  driver_id: string | null
  dispatcher_id: string | null
  notes: string
  created_at?: string
}

export interface Doc {
  id: string
  name: string
  doc_type: string
  load_id: string | null
  carrier_id: string | null
  driver_id: string | null
  file_path: string | null
  /** Local mode: the file itself, saved in this user's own browser storage. */
  file_data?: string | null
  mime_type: string
  size_bytes: number
  expires_at: string | null
  uploaded_by: string | null
  created_at?: string
}

export interface Invoice {
  id: string
  invoice_number: string
  load_id: string | null
  carrier_id: string | null
  amount: number
  status: 'Draft' | 'Sent' | 'Partially Paid' | 'Paid' | 'Overdue'
  issue_date: string
  due_date: string
  paid_date: string | null
  factored: boolean
  notes: string
  created_at?: string
}

export interface Expense {
  id: string
  load_id: string | null
  truck_id: string | null
  type: string
  amount: number
  expense_date: string
  notes: string
  created_at?: string
}

export interface Lead {
  id: string
  company_name: string
  contact_person: string
  phone: string
  email: string
  mc_number: string
  usdot_number: string
  status: string
  owner_id: string | null
  next_follow_up: string | null
  notes: string
  created_at?: string
}

export interface Activity {
  id: string
  actor_email: string
  action: string
  entity: string
  entity_id: string | null
  detail: string
  created_at?: string
}

export interface Notification {
  id: string
  title: string
  body: string
  kind: string
  read: boolean
  created_at?: string
}

export interface DataShape {
  companies: Company[]
  profiles: Profile[]
  carriers: Carrier[]
  trucks: Truck[]
  drivers: Driver[]
  loads: Load[]
  brokers: Broker[]
  documents: Doc[]
  invoices: Invoice[]
  expenses: Expense[]
  leads: Lead[]
  activity: Activity[]
  notifications: Notification[]
}

export type TableName = keyof DataShape
