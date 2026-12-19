import { useState } from 'react'
import { Lock, Mail, User, ArrowRight, ShieldCheck } from 'lucide-react'
import { useStore } from '../lib/store'
import { ownerEmail } from '../lib/supabase'
import { isEmailOtpEnabled } from '../lib/email'
import InstallApp from '../components/InstallApp'
import { Button, Input, Field, Select } from '../components/ui'
import { ROLE_ACCESS, ROLE_LABELS, type Role } from '../lib/types'

type Mode = 'signin' | 'signup' | 'reset'
type Step = 'first' | 'otp' | 'password'

/** Roles a new user may ask for. Admin roles are given only by the owner in Admin & Users. */
const REQUESTABLE_ROLES: Role[] = ['dispatcher', 'fleet_manager', 'accounting', 'driver', 'carrier_user']

export default function Login() {
  const {
    signIn,
    requestSignupOtp,
    verifySignupOtp,
    completeSignupWithOtp,
    requestResetOtp,
    completeResetWithOtp,
    error: storeError,
  } = useStore()
  const [mode, setMode] = useState<Mode>('signin')
  const [step, setStep] = useState<Step>('first')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [role, setRole] = useState<Role>('dispatcher')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [otpEmail, setOtpEmail] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNew, setConfirmNew] = useState('')

  const goMode = (m: Mode) => {
    setMode(m)
    setStep('first')
    setErr(null)
    setMsg(null)
    setOtpCode('')
    setPassword('')
    setConfirmPassword('')
    setNewPassword('')
    setConfirmNew('')
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setErr(null)
    setMsg(null)

    if (step === 'otp') {
      if (!otpCode.trim()) return setErr('Enter the 6-digit code from your email.')
      setBusy(true)
      if (mode === 'signup') {
        const error = await verifySignupOtp(otpEmail, otpCode)
        setBusy(false)
        if (error) return setErr(error)
        setStep('password')
        setMsg('Email verified. Set your password to send the request to the owner.')
        return
      }
      // reset password
      if (newPassword.length < 6) {
        setBusy(false)
        return setErr('Password must have at least 6 characters.')
      }
      if (newPassword !== confirmNew) {
        setBusy(false)
        return setErr('Passwords do not match.')
      }
      const error = await completeResetWithOtp(otpEmail, otpCode, newPassword)
      setBusy(false)
      if (error) return setErr(error)
      setStep('first')
      setMode('signin')
      setOtpCode('')
      setNewPassword('')
      setConfirmNew('')
      setMsg('Password updated. Sign in with your password.')
      return
    }

    if (step === 'password') {
      if (password.length < 6) return setErr('Password must have at least 6 characters.')
      if (password !== confirmPassword) return setErr('Passwords do not match.')
      setBusy(true)
      const error = await completeSignupWithOtp(otpEmail, name, password, role)
      setBusy(false)
      if (error) return setErr(error)
      return
    }

    // first step: name / email / role / password
    if (mode === 'signup' && !name.trim()) return setErr('Enter your full name.')
    if (!email.trim()) return setErr('Enter your email.')
    if (mode === 'signin' && !password) return setErr('Enter your password.')
    setBusy(true)
    let error: string | null = null
    if (mode === 'signup') error = await requestSignupOtp(name, email, role)
    else if (mode === 'reset') error = await requestResetOtp(email)
    else error = await signIn(email, password)
    setBusy(false)
    if (error) return setErr(error)
    if (mode === 'signin') return
    const mail = email.trim().toLowerCase()
    setOtpEmail(mail)
    setOtpCode('')
    setStep('otp')
    setMsg(`A 6-digit code was sent to ${mail}. It is valid for 10 minutes.`)
  }

  const title =
    step === 'password'
      ? 'Set your password'
      : mode === 'signup'
        ? 'Request access'
        : mode === 'reset'
          ? 'Reset password'
          : 'Sign in'

  const buttonLabel =
    busy
      ? 'Please wait…'
      : step === 'password'
        ? 'Create account and send request'
        : step === 'otp'
          ? mode === 'signup'
            ? 'Verify code'
            : mode === 'reset'
              ? 'Update password'
              : 'Verify code and sign in'
          : mode === 'signup'
            ? 'Send code to my Gmail'
            : mode === 'reset'
              ? 'Send reset code to my Gmail'
              : 'Send login code to my Gmail'

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_.95fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 p-10 lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(700px_400px_at_75%_0%,rgba(249,115,22,.18),transparent_60%)]" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-14 w-14 place-items-center overflow-hidden rounded-2xl bg-white p-0.5 shadow-glow ring-1 ring-white/20">
            <img src="logo.webp" alt="TECH LOGISTICS63 logo" className="h-full w-full rounded-xl object-cover" />
          </span>
          <div>
            <p className="font-display text-sm font-bold uppercase tracking-[0.22em] text-white">Tech Logistics63</p>
            <p className="text-[10px] uppercase tracking-[0.24em] text-slate-500">Transportation Management</p>
          </div>
        </div>
        <div className="relative max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-gold">USA &amp; Canada Dispatch Software</p>
          <h1 className="mt-4 font-display text-4xl font-bold leading-tight text-white xl:text-5xl">
            Loads, trucks, drivers and money in one place.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">
            Book loads, plan reloads, track paperwork and settle carriers — from one secure account. Built for
            independent carriers, owner-operators and dispatch agencies.
          </p>
          <ul className="mt-7 grid gap-3 text-sm text-slate-300">
            {[
              'Multi-carrier dispatch board with conflict checks',
              'Rate confirmation reader and RPM calculator',
              'Invoicing, settlements and profit reports',
            ].map((t) => (
              <li key={t} className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-orange-400" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-[10px] uppercase tracking-[0.2em] text-slate-600">
          Owner approval: {ownerEmail}
        </p>
      </div>

      <div className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md animate-rise rounded-3xl border border-white/10 bg-[#0A101C]/80 p-6 shadow-2xl backdrop-blur sm:p-8">
          <div className="mb-5 flex items-center gap-2 text-orange-400 lg:hidden">
            <img src="logo.webp" alt="TECH LOGISTICS63 logo" className="h-10 w-10 rounded-lg bg-white object-cover p-0.5" />
            <span className="font-display text-sm font-bold uppercase tracking-[0.18em]">Tech Logistics63</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-white">{title}</h2>
          <p className="mt-1 text-sm text-slate-400">
            {mode === 'signup'
              ? 'Enter your name and Gmail. We send a 6-digit code to that Gmail. After the code, set your password. Then the owner approves your request.'
              : mode === 'reset'
                ? 'Enter your Gmail. We send a 6-digit code to that Gmail. After the code, set a new password.'
                : `Enter your Gmail and password. The owner account is ${ownerEmail}.`}
          </p>

          {msg && <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{msg}</div>}
          {err && <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{err}</div>}
          {!isEmailOtpEnabled() && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              Email OTP is not set up yet. The owner must add EmailJS keys (Service ID, Template ID, Public Key) in Admin &amp; Users or .env. Until then, no code can be sent.
            </div>
          )}
          {!err && storeError && <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{storeError}</div>}

          <form onSubmit={submit} className="mt-5 space-y-3">
            {step === 'first' && mode === 'signup' && (
              <Field label="Full name">
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="off" className="pl-9" />
                </div>
              </Field>
            )}
            {step === 'first' && (
              <Field label="Gmail / Email">
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="xyz@gmail.com"
                    autoComplete="off"
                    className="pl-9"
                  />
                </div>
              </Field>
            )}
            {step === 'first' && mode === 'signin' && (
              <Field label="Password">
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="pl-9"
                  />
                </div>
              </Field>
            )}
            {step === 'first' && mode === 'signup' && (
              <Field label="Requested role" hint={ROLE_ACCESS[role]}>
                <Select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Requested role">
                  {REQUESTABLE_ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </Select>
              </Field>
            )}
            {step === 'otp' && (
              <>
                <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
                  Code sent to <span className="font-medium text-white">{otpEmail}</span>. Check the inbox and spam folder.
                </p>
                <Field label="Email code (OTP)" hint="6-digit code. Valid for 10 minutes. Three wrong codes lock this email for 30 minutes.">
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    autoComplete="one-time-code"
                    className="text-center tracking-[0.5em]"
                  />
                </Field>
              </>
            )}
            {step === 'otp' && mode === 'reset' && (
              <>
                <Field label="New password" hint="At least 6 characters.">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      className="pl-9"
                    />
                  </div>
                </Field>
                <Field label="Confirm new password">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      type="password"
                      value={confirmNew}
                      onChange={(e) => setConfirmNew(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      className="pl-9"
                    />
                  </div>
                </Field>
              </>
            )}
            {step === 'password' && mode === 'signup' && (
              <>
                <Field label="Password" hint="At least 6 characters.">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      className="pl-9"
                    />
                  </div>
                </Field>
                <Field label="Confirm password">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <Input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      className="pl-9"
                    />
                  </div>
                </Field>
              </>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {buttonLabel}
              <ArrowRight className="h-4 w-4" />
            </Button>
            {step !== 'first' && (
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setStep('first')
                  setOtpCode('')
                  setErr(null)
                  setMsg(null)
                }}
              >
                Back
              </Button>
            )}
          </form>

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
            {mode !== 'signin' && (
              <button className="hover:text-orange-300" onClick={() => goMode('signin')}>Back to sign in</button>
            )}
            {mode === 'signin' && (
              <>
                <button className="hover:text-orange-300" onClick={() => goMode('signup')}>Request access</button>
                <button className="hover:text-orange-300" onClick={() => goMode('reset')}>Forgot password?</button>
              </>
            )}
          </div>

          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <InstallApp />
          </div>
          <p className="mt-6 text-center text-[10px] uppercase tracking-[0.18em] text-slate-600">
            TECH LOGISTICS63 — Transport Management System
          </p>
        </div>
      </div>
    </div>
  )
}
