import { useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Loader2, ShieldAlert, LogOut, Mail, Send } from 'lucide-react'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Loads from './pages/Loads'
import DispatchBoard from './pages/DispatchBoard'
import Carriers from './pages/Carriers'
import Trucks from './pages/Trucks'
import Drivers from './pages/Drivers'
import Brokers from './pages/Brokers'
import Documents from './pages/Documents'
import Accounting from './pages/Accounting'
import Tracking from './pages/Tracking'
import CRM from './pages/CRM'
import Assistant from './pages/Assistant'
import Reports from './pages/Reports'
import Admin from './pages/Admin'
import Settings from './pages/Settings'
import { useStore } from './lib/store'
import { Button } from './components/ui'
import { ownerEmail } from './lib/supabase'
import { openOwnerMail, sendAccessRequestEmail } from './lib/notify'
import { isFirebaseApprovalEnabled } from './lib/requests'
import { ROLE_LABELS, type Profile } from './lib/types'

type MailState = 'idle' | 'sending' | 'sent' | 'failed'

function errorText(code?: string) {
  switch (code) {
    case 'email_not_configured':
      return 'Email service is not set up yet. The owner must add the email key in Supabase.'
    case 'email_failed':
      return 'The email service did not accept the message. Try again in a minute.'
    case 'not_signed_in':
      return 'Your session expired. Sign out and sign in again to send the request email.'
    default:
      return 'The request email could not be sent right now.'
  }
}

/** Pending or blocked account screen. In Live Mode the request is saved for the owner and an email is sent. */
function AccessGate({
  profile,
  demo,
  signOut,
}: {
  profile: Profile
  demo: boolean
  signOut: () => Promise<void>
}) {
  const [mail, setMail] = useState<MailState>('idle')
  const [mailError, setMailError] = useState<string | null>(null)
  const tried = useRef(false)
  const sessionKey = 'tl63_req_mail_v2:' + profile.email

  const send = async () => {
    if (demo) {
      openOwnerMail(profile.full_name, profile.email, ROLE_LABELS[profile.role])
      return
    }
    setMail('sending')
    setMailError(null)
    const res = await sendAccessRequestEmail()
    if (res.ok) {
      setMail('sent')
      try {
        sessionStorage.setItem(sessionKey, '1')
      } catch {
        /* ignore */
      }
    } else {
      setMail('failed')
      setMailError(errorText(res.error))
    }
  }

  // Live Mode: ask the server to email the owner once per browser session.
  // The server creates one token per pending user, so a reload never sends a duplicate email.
  useEffect(() => {
    if (demo || profile.status !== 'pending' || tried.current) return
    tried.current = true
    let already = false
    try {
      already = sessionStorage.getItem(sessionKey) === '1'
    } catch {
      /* ignore */
    }
    if (already) {
      setMail('sent')
      return
    }
    void send()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, profile.email, profile.status])

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0A101C]/90 p-7 text-center shadow-2xl">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="mt-3 font-display text-xl font-semibold text-white">
          {profile.status === 'blocked' ? 'Access blocked' : 'Waiting for owner approval'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          {profile.status === 'blocked'
            ? 'This account is blocked. Contact the owner if that looks wrong.'
            : demo
              ? `Your request for ${profile.email} is waiting. The owner approves it in Admin & Users.`
              : `Your request for ${profile.email} is with the owner. Check Gmail for the approval email. The owner can click ALLOW or DO NOT ALLOW, or approve in Admin & Users. When allowed, this screen opens by itself.`}
        </p>

        {profile.status === 'pending' && (
          <>
            {!demo && (
              <>
                <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-left text-xs leading-relaxed text-emerald-200">
                  Request saved for {ownerEmail}. Keep this screen open — you enter automatically after Allow.
                </div>

                {mail === 'sent' && (
                  <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-left text-xs leading-relaxed text-emerald-200">
                    Request email sent to {ownerEmail}. The owner will click ALLOW or DO NOT ALLOW in Gmail. Each link
                    works only once.
                  </div>
                )}
                {mail === 'failed' && (
                  <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-left text-xs leading-relaxed text-rose-200">
                    {mailError || errorText()}
                    <span className="mt-1 block text-slate-300">
                      Your request is still saved in the owner&apos;s Admin &amp; Users.
                    </span>
                  </div>
                )}

                <Button variant="soft" className="mt-4 w-full" disabled={mail === 'sending'} onClick={() => void send()}>
                  <Send className="h-4 w-4" />
                  {mail === 'sending'
                    ? 'Sending request email…'
                    : mail === 'sent'
                      ? 'Send request email again'
                      : mail === 'failed'
                        ? 'Try sending the email again'
                        : 'Send request email to the owner'}
                </Button>
                <Button
                  variant="ghost"
                  className="mt-2 w-full"
                  onClick={() => openOwnerMail(profile.full_name, profile.email, ROLE_LABELS[profile.role])}
                >
                  <Mail className="h-4 w-4" /> Open your mail app instead
                </Button>
              </>
            )}

            {demo && (
              <Button
                variant="ghost"
                className="mt-4 w-full"
                onClick={() => openOwnerMail(profile.full_name, profile.email, ROLE_LABELS[profile.role])}
              >
                <Mail className="h-4 w-4" /> Open mail app instead
              </Button>
            )}
            {demo && (
              <p
                className={`mt-3 rounded-xl border px-3 py-2 text-left text-xs leading-relaxed ${
                  isFirebaseApprovalEnabled()
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                }`}
              >
                {isFirebaseApprovalEnabled()
                  ? `Your request is sent to ${ownerEmail}. The owner sees it in Admin & Users on their device. Keep this page open — you enter automatically after Allow.`
                  : 'This app is not connected to the online server. Your request is saved only in this browser. The owner sees it in Admin & Users only in this same browser. To approve from another device, connect Firebase.'}
              </p>
            )}
          </>
        )}

        <Button variant="ghost" className="mt-3 w-full" onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </div>
  )
}

export default function App() {
  const { authReady, profile, demo, signOut } = useStore()

  if (!authReady) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-400">
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-orange-400" /> Loading TECH LOGISTICS63…
        </div>
      </div>
    )
  }

  if (!profile) return <Login />

  if (profile.status !== 'active') {
    return <AccessGate profile={profile} demo={demo} signOut={signOut} />
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="loads" element={<Loads />} />
        <Route path="dispatch" element={<DispatchBoard />} />
        <Route path="carriers" element={<Carriers />} />
        <Route path="trucks" element={<Trucks />} />
        <Route path="drivers" element={<Drivers />} />
        <Route path="brokers" element={<Brokers />} />
        <Route path="documents" element={<Documents />} />
        <Route path="accounting" element={<Accounting />} />
        <Route path="tracking" element={<Tracking />} />
        <Route path="crm" element={<CRM />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="reports" element={<Reports />} />
        <Route path="admin" element={<Admin />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
