import { timelineBucket } from '../analysis/dashboard'
import { eventEntities } from '../analysis/entities'
import type { createInvestigation } from '../analysis/investigate'
import { laneOrder } from '../model/investigation'
import type { ExportStage } from '../model/export'
import type { EntityKind } from '../model/case-evidence'
import type { Finding } from '../model/log'
import { exportGranularity } from './granularity'

export type Scope = ReturnType<ReturnType<typeof createInvestigation>['exportScope']>
export type Progress = (stage: ExportStage, percent: number) => void
export const grades = ['critical', 'high', 'medium', 'low'] as const
export const gradeLabels = { critical: 'Crítica', high: 'Alta', medium: 'Média', low: 'Baixa' }
export type RankedEntity = { label: string; count: number; first: string | null; last: string | null }
export const entityKinds = ['user', 'ip', 'host', 'process'] as const
export const entityLabels = { user: 'Usuários', ip: 'IPs', host: 'Hosts', process: 'Processos' }

export async function checkpoint(signal: AbortSignal) {
  signal.throwIfAborted()
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  signal.throwIfAborted()
}

export async function collectExport(scope: Scope, signal: AbortSignal, progress: Progress, estimate = false) {
  const period = scope.filters.period ?? (estimate ? scope.period : await observedPeriod(scope, signal))
  const granularity = exportGranularity(period ? period[1] - period[0] : 0)
  const width = granularity.width
  // A granularidade semanal usa semanas ISO iniciadas à segunda-feira em UTC.
  const origin = granularity.label === '1 semana' ? 4 * 86_400_000 : 0
  const buckets = new Map<number, number[]>()
  const markers: { time: number; id: string; flag: 'clear' | 'restart'; label: string }[] = []
  let markerCount = 0
  const rank = new Map<EntityKind, Map<string, RankedEntity>>()
  const findings: Finding[] = []
  const hosts = new Map<string, string>()
  const zones = new Set<string>()
  let events = 0
  let undated = 0
  let first: string | null = null
  let last: string | null = null
  let approximateEventBytes = 0
  for (const [index, item] of scope.records.entries()) {
    if (index % 4096 === 0) {
      progress('Agregando linha do tempo', Math.floor(35 * index / Math.max(1, scope.records.length)))
      await checkpoint(signal)
    }
    if (!scope.visible(item)) continue
    events++
    const { row, event } = item
    const stamp = event.timestamp
    if (!stamp || row.time === null) undated++
    else {
      first ??= stamp
      last = stamp
    }
    approximateEventBytes += 220 + Math.min(2048, (event.rawRef?.path?.length ?? 0) + (event.host?.length ?? 0)
      + (event.source?.length ?? 0) + (event.user?.length ?? 0) + (event.message?.length ?? 0)) * 3
    if (estimate) continue
    if (event.host) hosts.set(event.host.toLowerCase(), event.host)
    if (event.timeZoneOriginal) zones.add(event.timeZoneOriginal)
    if (event.timeZoneApplied) zones.add(event.timeZoneApplied)
    if (row.time !== null) {
      const start = timelineBucket(row.time, width, origin) * width + origin
      const counts = buckets.get(start) ?? Array<number>(laneOrder.length).fill(0)
      counts[laneOrder.indexOf(row.lane)]++
      buckets.set(start, counts)
      if (row.flag) {
        markerCount++
        if (markers.length < 256) markers.push({ time: row.time, id: row.id, flag: row.flag, label: row.label })
      }
    }
    for (const ref of eventEntities(event)) {
      const group = rank.get(ref.kind) ?? new Map<string, RankedEntity>()
      rank.set(ref.kind, group)
      const entry = group.get(ref.key) ?? { label: ref.label, count: 0, first: null, last: null }
      entry.count++
      if (stamp) { entry.first ??= stamp; entry.last = stamp }
      group.set(ref.key, entry)
    }
  }
  progress('Montando achados', 36)
  for (const [index, finding] of scope.findings.entries()) {
    if (index % 512 === 0) await checkpoint(signal)
    if (scope.includesFinding(finding)) findings.push(finding)
  }
  if (!estimate) findings.sort((a, b) => grades.indexOf(a.severity) - grades.indexOf(b.severity)
    || (b.start ?? '').localeCompare(a.start ?? '') || a.ruleId.localeCompare(b.ruleId))
  return {
    period: scope.filters.period ? period : null, first, last, events, undated, hosts, zones, buckets, markers, markerCount, findings, granularity,
    approximateEventBytes,
    entities: Object.fromEntries(entityKinds.map((kind) => [kind, [...rank.get(kind)?.values() ?? []]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))])) as Record<typeof entityKinds[number], RankedEntity[]>,
  }
}

async function observedPeriod(scope: Scope, signal: AbortSignal) {
  async function seek(start: number, step: number) {
    let scanned = 0
    for (let index = start; index >= 0 && index < scope.records.length; index += step) {
      if (scanned++ % 8192 === 0) await checkpoint(signal)
      const item = scope.records[index]
      if (item.row.time !== null && scope.visible(item)) return item.row.time
    }
    return null
  }
  const first = await seek(0, 1)
  const last = first === null ? null : await seek(scope.records.length - 1, -1)
  return first === null || last === null ? null : [first, last] as const
}
