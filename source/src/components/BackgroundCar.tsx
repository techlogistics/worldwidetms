import { useEffect, useState } from 'react'
import { cx } from './ui'

/**
 * Background photos of luxury cars. They change by themselves every few
 * seconds and take the colour of the picked theme (tint). This is only
 * decoration: no data, no live vehicle feed.
 */
export const CARS = [
  'cars/car-1.webp',
  'cars/car-2.webp',
  'cars/car-3.webp',
  'cars/car-4.webp',
  'cars/car-5.webp',
  'cars/car-6.webp',
  'cars/car-7.webp',
  'cars/car-8.webp',
]

export const CAR_INTERVAL_MS = 9000

export default function BackgroundCar() {
  const [index, setIndex] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % CARS.length)
    }, CAR_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden no-print" aria-hidden="true">
      {CARS.map((src, i) => (
        <div
          key={src}
          className={cx(
            'absolute inset-0 transition-opacity duration-[1800ms] ease-in-out',
            i === index ? 'opacity-100' : 'opacity-0',
          )}
        >
          <img
            src={src}
            alt=""
            loading={i === 0 ? 'eager' : 'lazy'}
            className="h-full w-full object-cover object-center opacity-[0.6] grayscale-[0.8] brightness-[0.85] contrast-[1.05]"
          />
          {/* theme tint: keeps the photo in the picked colour */}
          <div
            className="absolute inset-0 opacity-30"
            style={{
              background: 'linear-gradient(135deg, rgb(var(--brand-600)), rgb(var(--brand-950)))',
              mixBlendMode: 'color',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(120% 90% at 75% 10%, rgb(var(--brand-700) / 0.32), transparent 62%), linear-gradient(180deg, rgb(var(--bg-1) / 0.58), rgb(var(--bg-2) / 0.75))',
            }}
          />
        </div>
      ))}

      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[rgb(var(--bg-3))] to-transparent" />
      <div className="absolute inset-y-0 left-0 w-[320px] bg-gradient-to-r from-[rgb(var(--bg-1)/0.95)] to-transparent" />
    </div>
  )
}
