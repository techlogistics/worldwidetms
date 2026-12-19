// TECH LOGISTICS63 — Email sending for one-time login codes (OTP).
// Uses EmailJS (free plan) from the browser. No TMS data is sent; only a 6-digit code.
// Config comes from VITE_EMAILJS_* env vars, or from the owner's "Email (OTP)" card in Admin & Users.

const envService = (import.meta.env.VITE_EMAILJS_SERVICE_ID as string | undefined)?.trim() || ''
const envTemplate = (import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string | undefined)?.trim() || ''
const envPublic = (import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string | undefined)?.trim() || ''

const CONFIG_KEY = 'tl63_emailjs_config'

export interface EmailJsConfig {
  serviceId: string
  templateId: string
  publicKey: string
}

export function getEmailJsConfig(): EmailJsConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EmailJsConfig>
      if (parsed.serviceId && parsed.templateId && parsed.publicKey) {
        return {
          serviceId: String(parsed.serviceId).trim(),
          templateId: String(parsed.templateId).trim(),
          publicKey: String(parsed.publicKey).trim(),
        }
      }
    }
  } catch {
    /* ignore bad local value */
  }
  return { serviceId: envService, templateId: envTemplate, publicKey: envPublic }
}

export function isEmailOtpEnabled(): boolean {
  const c = getEmailJsConfig()
  return !!(c.serviceId && c.templateId && c.publicKey)
}

export function setEmailJsConfig(serviceId: string, templateId: string, publicKey: string) {
  localStorage.setItem(
    CONFIG_KEY,
    JSON.stringify({ serviceId: serviceId.trim(), templateId: templateId.trim(), publicKey: publicKey.trim() }),
  )
}

export function clearEmailJsConfig() {
  localStorage.removeItem(CONFIG_KEY)
}

/** Send a 6-digit code to the given email. Returns true on success. */
export async function sendOtpEmail(email: string, code: string): Promise<{ ok: boolean; message: string }> {
  const cfg = getEmailJsConfig()
  if (!cfg.serviceId || !cfg.templateId || !cfg.publicKey) {
    return { ok: false, message: 'Email OTP is not configured. Add EmailJS keys in Admin & Users.' }
  }
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: cfg.serviceId,
        template_id: cfg.templateId,
        user_id: cfg.publicKey,
        template_params: {
          to_email: email,
          email,
          to_name: email,
          otp_code: code,
          otp: code,
          code,
          passcode: code,
          app_name: 'TECH LOGISTICS63',
          message: `Your TECH LOGISTICS63 verification code is ${code}. It expires in 10 minutes.`,
        },
      }),
    })
    if (res.ok) return { ok: true, message: 'Code sent to your email.' }
    const text = await res.text().catch(() => '')
    return { ok: false, message: `Email service refused the request (${res.status}). ${text.slice(0, 120)}` }
  } catch {
    return { ok: false, message: 'No internet connection, or this browser blocked the request.' }
  }
}

export async function testEmailJsConnection(
  serviceId: string,
  templateId: string,
  publicKey: string,
): Promise<{ ok: boolean; message: string }> {
  if (!serviceId.trim() || !templateId.trim() || !publicKey.trim()) {
    return { ok: false, message: 'Service ID, Template ID and Public Key are all required.' }
  }
  // Send a harmless test code to a throwaway? Instead just validate shape; EmailJS has no ping endpoint.
  return { ok: true, message: 'Saved. Send a real login code to test delivery.' }
}