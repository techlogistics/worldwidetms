import { useEffect, useRef, useState } from 'react'
import { Palette, Shuffle, Check } from 'lucide-react'
import { THEME_PRESETS, useTheme } from '../lib/theme'
import { cx } from './ui'

export function ThemePanel({ compact }: { compact?: boolean }) {
  const { hex, mode, setHex, setMode, cycleMs } = useTheme()
  const fileRef = useRef<HTMLInputElement>(null)
  const [openMix, setOpenMix] = useState(false)

  return (
    <div className={cx('rounded-xl border border-white/10 bg-white/[0.03] p-3', compact && 'p-2.5')}>
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-slate-500">
          <Palette className="h-3 w-3" /> Colour theme
        </p>
        <span
          className="h-4 w-4 rounded-full border border-white/30"
          style={{ background: hex }}
          title={hex}
        />
      </div>

      <div className="grid grid-cols-8 gap-1.5">
        {THEME_PRESETS.map((p) => (
          <button
            key={p.hex}
            type="button"
            onClick={() => {
              setMode('static')
              setHex(p.hex)
            }}
            title={p.name}
            aria-label={`${p.name} theme`}
            className={cx(
              'grid h-6 w-full place-items-center rounded-md border transition hover:scale-110',
              hex.toLowerCase() === p.hex.toLowerCase() ? 'border-white ring-1 ring-white/60' : 'border-white/20',
            )}
            style={{ background: p.hex }}
          >
            {hex.toLowerCase() === p.hex.toLowerCase() && <Check className="h-3 w-3 text-black/70" />}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setMode(mode === 'cycle' ? 'static' : 'cycle')}
          className={cx(
            'flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition',
            mode === 'cycle'
              ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
              : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white',
          )}
          title="Change the colour by itself"
        >
          <Shuffle className="h-3 w-3" /> Mix {mode === 'cycle' ? 'on' : 'off'}
        </button>
        <button
          type="button"
          onClick={() => setOpenMix((s) => !s)}
          className={cx(
            'flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition',
            openMix ? 'border-white/30 bg-white/10 text-white' : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white',
          )}
        >
          <Palette className="h-3 w-3" /> Mix my colour
        </button>
      </div>

      {openMix && (
        <div className="mt-2 rounded-lg border border-white/10 bg-slate-950/60 p-2">
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="color"
              value={hex}
              onChange={(e) => {
                setMode('static')
                setHex(e.target.value)
              }}
              className="h-8 w-10 cursor-pointer rounded border border-white/15 bg-transparent p-0"
              aria-label="Pick a custom colour"
            />
            <input
              value={hex}
              onChange={(e) => {
                const v = e.target.value
                if (/^#[0-9a-f]{0,6}$/i.test(v)) setHex(v.length === 7 ? v : hex)
              }}
              className="w-full rounded-md border border-white/10 bg-slate-950/70 px-2 py-1 text-[11px] uppercase tracking-wider text-slate-200 outline-none"
              aria-label="Colour code"
            />
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
            Pick any colour. The background, buttons and the car change with it.
            {mode === 'cycle' && ` Auto mix changes the colour every ${Math.round(cycleMs / 1000)} seconds.`}
          </p>
        </div>
      )}
    </div>
  )
}

export function ThemeButton() {
  const { hex, mode } = useTheme()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((s) => !s)}
        className="relative rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-300 hover:text-white"
        aria-label="Colour theme"
        title="Colour theme"
      >
        <Palette className="h-4 w-4" />
        <span
          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-black/40"
          style={{ background: hex }}
        />
        {mode === 'cycle' && (
          <span className="absolute -right-1 -top-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-orange-500 text-[8px] text-white">
            ∞
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-[248px] animate-rise rounded-2xl border border-white/12 bg-[#0B1220] p-1.5 shadow-2xl">
          <ThemePanel compact />
        </div>
      )}
    </div>
  )
}
