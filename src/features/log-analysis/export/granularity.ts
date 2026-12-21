const minute = 60_000
const hour = 60 * minute
const day = 24 * hour

export function exportGranularity(duration: number) {
  if (duration <= 6 * hour) return { width: 5 * minute, label: '5 minutos' }
  if (duration <= 48 * hour) return { width: 30 * minute, label: '30 minutos' }
  if (duration <= 14 * day) return { width: hour, label: '1 hora' }
  if (duration <= 90 * day) return { width: day, label: '1 dia' }
  return { width: 7 * day, label: '1 semana' }
}
