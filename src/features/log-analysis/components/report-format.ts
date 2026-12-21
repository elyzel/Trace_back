export const numbers = new Intl.NumberFormat('pt-BR')
const formatters = new Map<string, Intl.DateTimeFormat>()
export const aggregateZone = (zone: string) => zone === 'source' ? 'UTC' : zone

export const severity = {
  critical: { label: 'Crítica', rank: 4, className: 'bg-red-950 text-red-200' },
  high: { label: 'Alta', rank: 3, className: 'bg-rose-950 text-rose-200' },
  medium: { label: 'Média', rank: 2, className: 'bg-amber-950 text-amber-200' },
  low: { label: 'Baixa', rank: 1, className: 'bg-sky-950 text-sky-200' },
}

export function formatTime(value: string | number | null, zone = 'UTC') {
  if (value === null) return 'Horário indisponível'
  zone = aggregateZone(zone)
  let formatter = formatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: zone })
    formatters.set(zone, formatter)
  }
  return `${formatter.format(new Date(value))}${zone === 'UTC' ? ' UTC' : ''}`
}

export function formatEventTime(value: string | null, zone: string, sourceZone = 'UTC') {
  if (zone !== 'source' || !value || sourceZone === 'UTC') return formatTime(value, zone)
  const numeric = /^([+-])(\d{2}):(\d{2})$/.exec(sourceZone)
  if (numeric) {
    const shift = (Number(numeric[2]) * 60 + Number(numeric[3])) * (numeric[1] === '-' ? -60_000 : 60_000)
    return formatTime(Date.parse(value) + shift).slice(0, -3) + 'UTC' + sourceZone
  }
  return formatTime(value, sourceZone) + ' · ' + sourceZone
}

export function formatPeriod(start: string | number | null, end: string | number | null, zone = 'UTC') {
  if (start === null) return 'Horário indisponível'
  return end === null || start === end ? formatTime(start, zone) : `${formatTime(start, zone)} – ${formatTime(end, zone)}`
}

function parseReference(value?: string | number | null) {
  if (value === null || value === undefined) return null
  const ms = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export function formatZoneOffset(zone: string, reference: number) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
    .formatToParts(new Date(reference))
    .find(({ type }) => type === 'timeZoneName')?.value ?? 'GMT'
  if (part === 'GMT' || part === 'UTC') return 'UTC+0'
  return part.replace('GMT', 'UTC').replace('-', '−')
}

export function formatDisplayZoneBadge(zone: string, city: string, start?: string | number | null, end?: string | number | null) {
  if (zone === 'UTC') return 'UTC'
  if (zone === 'source') return 'Fuso da origem'
  const first = parseReference(start) ?? parseReference(end) ?? Date.now()
  const last = parseReference(end)
  const firstOffset = formatZoneOffset(zone, first)
  const lastOffset = last !== null ? formatZoneOffset(zone, last) : firstOffset
  const offset = firstOffset === lastOffset ? firstOffset : `${firstOffset} / ${lastOffset}`
  return `${city} (${offset})`
}
