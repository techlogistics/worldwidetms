import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Building2, Truck, Users, Package, KanbanSquare, Handshake,
  FileText, Wallet, MapPin, Sparkles, BarChart3, ShieldCheck, LogOut, Menu,
  X, Bell, Search, Contact, Settings2,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { ROLE_LABELS, type Role } from '../lib/types'
import { cx } from './ui'
import { daysUntil, fmtDate } from '../lib/calc'
import BackgroundCar from './BackgroundCar'
import { ThemeButton, ThemePanel } from './ThemePanel'

const nav: { to: string; label: string; icon: React.ReactNode; roles?: Role[] }[] = [
  { to: '/', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/dispatch', label: 'Dispatch Board', icon: <KanbanSquare className="h-4 w-4" /> },
  { to: '/loads', label: 'Loads', icon: <Package className="h-4 w-4" /> },
  { to: '/carriers', label: 'Carriers', icon: <Building2 className="h-4 w-4" /> },
  { to: '/trucks', label: 'Trucks', icon: <Truck className="h-4 w-4" /> },
  { to: '/drivers', label: 'Drivers', icon: <Users className="h-4 w-4" /> },
  { to: '/brokers', label: 'Brokers', icon: <Handshake className="h-4 w-4" /> },
  { to: '/documents', label: 'Documents', icon: <FileText className="h-4 w-4" /> },
  { to: '/accounting', label: 'Accounting', icon: <Wallet className="h-4 w-4" /> },
  { to: '/tracking', label: 'Tracking', icon: <MapPin className="h-4 w-4" /> },
  { to: '/crm', label: 'CRM', icon: <Contact className="h-4 w-4" /> },
  { to: '/assistant', label: 'AI Assistant', icon: <Sparkles className="h-4 w-4" /> },
  { to: '/reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
  { to: '/admin', label: 'Admin & Users', icon: <ShieldCheck className="h-4 w-4" />, roles: ['super_admin'] },
  { to: '/settings', label: 'Settings', icon: <Settings2 className="h-4 w-4" /> },
]

export default function Layout() {
  const { profile, signOut, data, error } = useStore()
  const [open, setOpen] = useState(false)
  const [showNotif, setShowNotif] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => setOpen(false), [location.pathname])

  const alerts = useMemo(() => {
    const out: { title: string; body: string }[] = []
    for (const c of data.carriers) {
      const d = daysUntil(c.insurance_expiry)
      if (d !== null && d <= 30) out.push({ title: 'Insurance expiry', body: `${c.company_name} insurance ${d < 0 ? 'expired' : `expires in ${d} day(s)`} (${fmtDate(c.insurance_expiry)}).` })
    }
    for (const dr of data.drivers) {
      const cdl = daysUntil(dr.cdl_expiry)
      if (cdl !== null && cdl <= 30) out.push({ title: 'CDL expiry', body: `${dr.full_name} CDL ${cdl < 0 ? 'expired' : `expires in ${cdl} day(s)`}.` })
      const med = daysUntil(dr.medical_card_expiry)
      if (med !== null && med <= 30) out.push({ title: 'Medical card expiry', body: `${dr.full_name} medical card ${med < 0 ? 'expired' : `expires in ${med} day(s)`}.` })
    }
    const delivered = data.loads.filter((l) => l.status === 'Delivered' || l.status === 'Invoiced')
    for (const l of delivered) {
      const hasPod = data.documents.some((d) => d.load_id === l.id && (d.doc_type === 'POD' || d.doc_type === 'BOL'))
      if (!hasPod) out.push({ title: 'Missing POD/BOL', body: `Load ${l.load_number} is ${l.status} but has no POD or BOL file.` })
    }
    for (const inv of data.invoices) {
      if (inv.status !== 'Paid' && inv.due_date && inv.due_date < new Date().toISOString().slice(0, 10)) {
        out.push({ title: 'Broker payment pending', body: `Invoice ${inv.invoice_number} is overdue since ${fmtDate(inv.due_date)}.` })
      }
    }
    for (const lead of data.leads) {
      const d = daysUntil(lead.next_follow_up)
      if (d !== null && d <= 0 && lead.status !== 'Signed' && lead.status !== 'Lost') {
        out.push({ title: 'Follow-up reminder', body: `${lead.company_name} follow-up was due ${fmtDate(lead.next_follow_up)}.` })
      }
    }
    return out
  }, [data])

  const role = profile?.role
  const items = nav.filter((n) => !n.roles || (role && n.roles.includes(role)))

  return (
    <div className="relative z-10 min-h-screen lg:flex">
      <BackgroundCar />
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-40 w-[264px] overflow-y-auto border-r border-white/10 bg-[#070C16]/95 p-4 backdrop-blur transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white shadow-glow ring-1 ring-white/25">
              <img src="logo.webp" alt="TECH LOGISTICS63 logo" className="h-full w-full scale-[1.08] object-cover" />
            </span>
            <div className="leading-tight">
              <p className="font-display text-[12.5px] font-bold uppercase tracking-[0.16em] text-white">Tech Logistics63</p>
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Transportation OS</p>
            </div>
          </div>
          <button className="text-slate-400 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1">
          {items.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                cx(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition',
                  isActive
                    ? 'border border-orange-500/25 bg-orange-500/12 text-orange-200'
                    : 'border border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-white',
                )
              }
            >
              {n.icon}
              {n.label}
              {n.to === '/admin' && alerts.length > 0 && (
                <span className="ml-auto rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] text-orange-200">{alerts.length}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-5">
          <ThemePanel />
        </div>

        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Signed in</p>
          <p className="mt-1 truncate text-sm text-white">{profile?.full_name || '—'}</p>
          <p className="truncate text-[11px] text-slate-500">{profile?.email}</p>
          <p className="mt-1 text-[11px] text-orange-300">{role ? ROLE_LABELS[role] : 'No role'}</p>
          <button
            onClick={() => void signOut()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-slate-300 hover:bg-rose-500/10 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="relative z-10 min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/10 bg-[#060A14]/80 px-3 py-2.5 backdrop-blur sm:px-5">
          <button className="rounded-lg border border-white/10 p-1.5 text-slate-300 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
            <Search className="h-3.5 w-3.5" />
            <span>Press a page in the sidebar to work</span>
          </div>
          {error && <span className="hidden truncate text-[11px] text-rose-300 md:block">{error}</span>}
          <div className="ml-auto flex items-center gap-2">
            <ThemeButton />
            <button
              onClick={() => setShowNotif((s) => !s)}
              className="relative rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-300 hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {alerts.length > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-orange-500 px-1 text-[9px] font-bold text-white">
                  {alerts.length}
                </span>
              )}
            </button>
            <div className="hidden text-right sm:block">
              <p className="text-xs font-medium text-white">{profile?.full_name}</p>
              <p className="text-[10px] text-slate-500">{role ? ROLE_LABELS[role] : ''}</p>
            </div>
          </div>
        </header>

        {showNotif && (
          <div className="fixed right-3 top-14 z-40 max-h-[70vh] w-[min(380px,calc(100vw-24px))] animate-rise overflow-y-auto rounded-2xl border border-white/12 bg-[#0B1220] p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-display text-sm font-semibold text-white">Alerts</p>
              <button onClick={() => setShowNotif(false)} className="text-slate-400" aria-label="Close alerts">
                <X className="h-4 w-4" />
              </button>
            </div>
            {alerts.length === 0 && <p className="px-1 py-4 text-sm text-slate-500">No alerts. All documents and dates look fine.</p>}
            <div className="space-y-1.5">
              {alerts.map((a, i) => (
                <div key={i} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-orange-300">{a.title}</p>
                  <p className="mt-0.5 text-xs text-slate-300">{a.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1500px] p-3 sm:p-5">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
