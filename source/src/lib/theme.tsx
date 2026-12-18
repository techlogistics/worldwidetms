import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export type ThemeMode = 'static' | 'cycle'

export const THEME_PRESETS: { name: string; hex: string }[] = [
  { name: 'Traffic Orange', hex: '#F97316' },
  { name: 'Amber Gold', hex: '#D9A441' },
  { name: 'Signal Red', hex: '#EF4444' },
  { name: 'Rose', hex: '#F43F5E' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Purple', hex: '#A855F7' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Royal Blue', hex: '#3B82F6' },
  { name: 'Sky', hex: '#0EA5E9' },
  { name: 'Cyan', hex: '#06B6D4' },
  { name: 'Teal', hex: '#14B8A6' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Lime', hex: '#84CC16' },
  { name: 'Mint', hex: '#2DD4BF' },
  { name: 'Steel', hex: '#94A3B8' },
]

const KEY = 'tl63_theme_v1'

type Saved = { hex: string; mode: ThemeMode }

function read(): Saved {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<Saved>
      if (typeof p.hex === 'string' && /^#[0-9a-f]{6}$/i.test(p.hex)) {
        return { hex: p.hex, mode: p.mode === 'cycle' ? 'cycle' : 'static' }
      }
    }
  } catch {
    /* ignore broken storage */
  }
  return { hex: THEME_PRESETS[0].hex, mode: 'static' }
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rr = r / 255
  const gg = g / 255
  const bb = b / 255
  const max = Math.max(rr, gg, bb)
  const min = Math.min(rr, gg, bb)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rr) h = ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6
  else if (max === gg) h = ((bb - rr) / d + 2) / 6
  else h = ((rr - gg) / d + 4) / 6
  return [h * 360, s * 100, l * 100]
}

function hslToRgbStr(h: number, s: number, l: number): string {
  const ss = s / 100
  const ll = l / 100
  const c = (1 - Math.abs(2 * ll - 1)) * ss
  const hp = (((h % 360) + 360) % 360) / 60
  const x = c * (1 - Math.abs((hp % 2) - 1))
  let rgb: [number, number, number] = [0, 0, 0]
  if (hp < 1) rgb = [c, x, 0]
  else if (hp < 2) rgb = [x, c, 0]
  else if (hp < 3) rgb = [0, c, x]
  else if (hp < 4) rgb = [0, x, c]
  else if (hp < 5) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  const m = ll - c / 2
  return rgb.map((v) => Math.round((v + m) * 255)).join(' ')
}

function mix(hexA: string, hexB: string, pctB: number): string {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  const t = pctB / 100
  return a.map((v, i) => Math.round(v * (1 - t) + b[i] * t)).join(' ')
}

export const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const

export function applyTheme(hex: string) {
  const [r, g, b] = hexToRgb(hex)
  const [h, s, l] = rgbToHsl(r, g, b)
  const root = document.documentElement
  const targets: Record<number, number> = {
    50: 96,
    100: 92,
    200: 84,
    300: 74,
    400: 62,
    500: l,
    600: Math.max(l - 7, 34),
    700: Math.max(l - 14, 26),
    800: Math.max(l - 20, 19),
    900: Math.max(l - 26, 13),
    950: Math.max(l - 32, 8),
  }
  for (const shade of SHADES) {
    const light = l < 20 && shade > 500 ? Math.max(l - (shade - 500) / 40, 4) : targets[shade]
    root.style.setProperty(`--brand-${shade}`, hslToRgbStr(h, Math.max(s, 8), light))
  }
  root.style.setProperty('--brand-hex', hex)
  root.style.setProperty('--bg-1', mix('#060A14', hex, 9))
  root.style.setProperty('--bg-2', mix('#060A14', hex, 6))
  root.style.setProperty('--bg-3', mix('#04070E', hex, 12))
  root.style.setProperty('--bg-panel', mix('#070C16', hex, 8))
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', `rgb(${mix('#060A14', hex, 16)})`)
}

type Ctx = {
  hex: string
  mode: ThemeMode
  setHex: (hex: string) => void
  setMode: (mode: ThemeMode) => void
  cycleMs: number
}

const ThemeContext = createContext<Ctx | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [saved] = useState<Saved>(read)
  const [hex, setHexState] = useState(saved.hex)
  const [mode, setModeState] = useState<ThemeMode>(saved.mode)
  const cycleMs = 4000
  const idx = useRef(0)

  useEffect(() => {
    applyTheme(hex)
    try {
      localStorage.setItem(KEY, JSON.stringify({ hex, mode }))
    } catch {
      /* ignore */
    }
  }, [hex, mode])

  useEffect(() => {
    if (mode !== 'cycle') return
    const id = window.setInterval(() => {
      idx.current = (idx.current + 1) % THEME_PRESETS.length
      setHexState(THEME_PRESETS[idx.current].hex)
    }, cycleMs)
    return () => window.clearInterval(id)
  }, [mode, cycleMs])

  const setHex = useCallback((next: string) => {
    setHexState(next)
  }, [])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    if (next === 'cycle') {
      const current = idx.current
      idx.current = (current + 1) % THEME_PRESETS.length
    }
  }, [])

  const value = useMemo(() => ({ hex, mode, setHex, setMode, cycleMs }), [hex, mode, setHex, setMode])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): Ctx {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
