export const encoder = new TextEncoder()
export type Cell = string | number | null | undefined
export type Identity = 'usuario' | 'ip' | 'host' | 'sid' | 'arquivo' | 'fonte' | 'processo'

const clean = (value: string) => value
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
const uniline = (value: string) => clean(value).replace(/[\r\n\t\u2028\u2029]/g, ' ')

export function createOutput(mask: boolean) {
  const aliases = new Map<Identity, Map<string, string>>()
  return {
    value(value: Cell, identity?: Identity) {
      if (value == null || value === '') return ''
      const text = clean(String(value))
      if (!mask || typeof value === 'number') return text
      if (!identity) return '[texto omitido no modo mascarado]'
      const key = text.normalize('NFC').trim().toLowerCase()
      const type = identity === 'usuario' && /^s-\d+(?:-\d+)+$/i.test(key) ? 'sid' : identity
      const group = aliases.get(type) ?? new Map<string, string>()
      aliases.set(type, group)
      if (!group.has(key)) group.set(key, type + '-' + String(group.size + 1).padStart(2, '0'))
      return group.get(key)!
    },
  }
}

export type Output = ReturnType<typeof createOutput>
export const clipped = (s: string, max: number) => s.length > max ? s.slice(0, max) + ' [truncado]' : s

export function md(value: Cell) {
  return uniline(String(value ?? '')).replace(/[\\|`\[\]!*_#~()]/g, '\\$&')
    .replace(/^[+-](?= )/, '\\$&').replace(/^(\d+)\.(?= )/, '$1\\.')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\b[a-z][a-z\d+.-]*:(?=\/\/)|\b(?:https?|mailto|javascript|data|vbscript|file):|\bwww\.|@/gi,
      (match) => match.replace(/[:@.]/g, (char) => '&#' + char.charCodeAt(0) + ';'))
}

export function snippet(raw: string) {
  const text = clipped(clean(raw).replace(/\t/g, ' ').replace(/\r\n?/g, '\n'), 500)
  const fence = '`'.repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), (run) => run[0].length + 1)))
  return fence + '\n' + text + '\n' + fence + '\n'
}

export function csvRow(values: readonly Cell[]) {
  return values.map((value) => {
    let cell = clean(String(value ?? ''))
    if (/^[\p{White_Space}]*(?:[=+\-@]|[\t\r])|^[\t\r]/u.test(cell)) cell = "'" + cell
    cell = cell.replace(/[\t\r\n]/g, ' ')
    return '"' + cell.replace(/"/g, '""') + '"'
  }).join(',') + '\r\n'
}

export function utc(value?: number | string | null) {
  if (value == null) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.valueOf())) return ''
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ? value : date.toISOString()
}
