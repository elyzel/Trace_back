import { ChevronLeft, ChevronRight, Network, RotateCcw, Server, UsersRound } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import type { Period } from '../model/investigation'
import type { AnalysisReport, LogRanking } from '../model/log'
import { fitPeriod } from './PeriodBrush'
import { aggregateZone, formatTime, numbers } from './report-format'
import { timeZoneLabel } from './TimeZoneSelector'

const TimelineChart = lazy(() => import('./TimelineChart'))
const rankingCards = [
  { id: 'users', title: 'Principais usuários', Icon: UsersRound, color: 'bg-teal-300/65' },
  { id: 'ips', title: 'Principais IPs', Icon: Network, color: 'bg-sky-300/65' },
  { id: 'hosts', title: 'Principais hosts', Icon: Server, color: 'bg-indigo-300/70' },
] as const

function bucketLabel(width: number) {
  if (width >= 86_400_000) return `${width / 86_400_000} d`
  if (width >= 3_600_000) return `${width / 3_600_000} h`
  return `${width / 60_000} min`
}

function zoneLabel(zone: string) {
  const effective = aggregateZone(zone)
  if (effective === 'UTC') return zone === 'source' ? 'UTC (agregados)' : 'UTC'
  return timeZoneLabel(effective).split(',')[0]
}

function RankingCard({ card, ranking }: { card: (typeof rankingCards)[number]; ranking: LogRanking }) {
  const { id, title, Icon, color } = card
  const maximum = ranking.items[0]?.count ?? 1
  return (
    <section aria-labelledby={`ranking-${id}`} className="import-card min-w-0 rounded-2xl p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <Icon aria-hidden="true" size={18} className="shrink-0 text-teal-200" />
        <h2 id={`ranking-${id}`} className="font-semibold text-white">{title}</h2>
      </div>
      {ranking.items.length === 0 ? <p className="mt-3 text-sm text-slate-400">Nenhum valor disponível.</p> : (
        <ol className="mt-4 space-y-3">
          {ranking.items.map(({ value, count }) => (
            <li key={value} className="text-sm">
              <div className="flex items-center justify-between gap-2">
                <span dir="auto" title={value} className="min-w-0 truncate text-slate-200">{value}</span>
                <span className="font-medium tabular-nums text-white">{numbers.format(count)}</span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-800">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${count / maximum * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {ranking.distinct > ranking.items.length && (
        <p className="mt-4 text-xs text-slate-400">{ranking.items.length} de {numbers.format(ranking.distinct)} valores distintos</p>
      )}
    </section>
  )
}

export function EntityRankings({ rankings }: Pick<AnalysisReport, 'rankings'>) {
  return <div className="grid gap-3 sm:grid-cols-3">
    {rankingCards.map((card) => <RankingCard key={card.id} card={card} ranking={rankings[card.id]} />)}
  </div>
}

export function DashboardOverview({
  timeline, rankings, zone = 'UTC', global = false, full = null, selectedPeriod = null, onPeriod,
}: Pick<AnalysisReport, 'timeline'> & Partial<Pick<AnalysisReport, 'rankings'>> & {
  zone?: string
  global?: boolean
  full?: Period | null
  selectedPeriod?: Period | null
  onPeriod?: (period: Period | null) => void
}) {
  const [logScale, setLogScale] = useState(false)
  const buckets = timeline.buckets
  const activePeriod = selectedPeriod ?? full
  const bounds = full
  const width = bounds ? Math.max(1, bounds[1] - bounds[0]) : 1
  const step = Math.max(1, Math.floor(width / 800))

  const handleChartSelect = onPeriod && bounds
    ? (range: Period | null) => onPeriod(range ? fitPeriod(range[0], range[1], bounds) : null)
    : undefined

  const activeIndex = selectedPeriod && buckets.length
    ? buckets.findIndex((bucket) => bucket.start < selectedPeriod[1] && bucket.start + timeline.widthMs > selectedPeriod[0])
    : -1

  function stepBucket(direction: -1 | 1) {
    if (!onPeriod || !bounds || !buckets.length) return
    const nextIdx = activeIndex === -1
      ? (direction === 1 ? 0 : buckets.length - 1)
      : Math.max(0, Math.min(buckets.length - 1, activeIndex + direction))
    const bucket = buckets[nextIdx]
    onPeriod(fitPeriod(bucket.start, bucket.start + timeline.widthMs, bounds))
  }

  return (
    <>
      <section className="import-card min-w-0 rounded-2xl p-4 sm:p-5" aria-labelledby="timeline-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="timeline-title" className="text-lg font-semibold text-white">{global ? 'Atividade no período' : 'Linha do tempo'}</h2>
            {buckets.length > 0 && (
              <p className="mt-0.5 text-xs text-slate-300" aria-live="polite">
                Intervalos de {bucketLabel(timeline.widthMs)} em {zoneLabel(zone)}.
                {selectedPeriod
                  ? ` Recorte: ${formatTime(selectedPeriod[0], zone)} – ${formatTime(selectedPeriod[1], zone)}.`
                  : onPeriod
                    ? ' Clique ou arraste no gráfico para filtrar, ou use os controles abaixo.'
                    : ' Cada indício aparece no seu intervalo de início.'}
              </p>
            )}
          </div>
          {buckets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={logScale}
                onClick={() => setLogScale((current) => !current)}
                className={`secondary-button !px-3 !text-xs ${logScale ? '!border-teal-300 !bg-[#163038] !text-[#8cebdc]' : ''}`}
              >
                {logScale ? 'Escala linear' : 'Escala logarítmica'}
              </button>
              {onPeriod && (
                <button
                  type="button"
                  disabled={!selectedPeriod}
                  onClick={() => onPeriod(null)}
                  className="secondary-button !px-3 !text-xs disabled:opacity-40"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Limpar seleção
                </button>
              )}
            </div>
          )}
        </div>
        {buckets.length === 0 ? (
          <p className="mt-2 text-sm text-slate-300">Nenhum evento tem horário válido para a linha do tempo.</p>
        ) : (
          <>
            <div className="mt-3 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950/40">
              <Suspense fallback={<p role="status" className="grid h-[18rem] place-items-center text-sm text-slate-300 sm:h-[19.5rem]">Carregando gráfico…</p>}>
                <TimelineChart
                  buckets={buckets}
                  widthMs={timeline.widthMs}
                  zone={zone}
                  global={global}
                  logScale={logScale}
                  selectedPeriod={selectedPeriod}
                  onSelectPeriod={handleChartSelect}
                />
              </Suspense>
            </div>
            {onPeriod && bounds && activePeriod && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-700/80 bg-slate-950/40 px-3 py-2 text-xs text-slate-200"
                role="group" aria-label="Seleção de período por teclado">
                <div className="flex items-center gap-1.5">
                  <button type="button" className="secondary-button !min-h-9 !px-2.5" aria-label="Intervalo anterior"
                    onClick={() => stepBucket(-1)}>
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  <button type="button" className="secondary-button !min-h-9 !px-2.5" aria-label="Próximo intervalo"
                    onClick={() => stepBucket(1)}>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
                <label className="grid min-w-[9.5rem] flex-1 grid-cols-[auto_1fr] items-center gap-2">
                  <span>Início</span>
                  <input className="min-w-0 accent-teal-300" type="range" min={bounds[0]} max={bounds[1]} step={step}
                    value={activePeriod[0]} aria-valuetext={formatTime(activePeriod[0], zone)}
                    onChange={(event) => onPeriod([Math.min(event.target.valueAsNumber, activePeriod[1] - 1), activePeriod[1]])} />
                </label>
                <label className="grid min-w-[9.5rem] flex-1 grid-cols-[auto_1fr] items-center gap-2">
                  <span>Fim</span>
                  <input className="min-w-0 accent-teal-300" type="range" min={bounds[0]} max={bounds[1]} step={step}
                    value={activePeriod[1]} aria-valuetext={formatTime(activePeriod[1], zone)}
                    onChange={(event) => onPeriod([activePeriod[0], Math.max(activePeriod[0] + 1, event.target.valueAsNumber)])} />
                </label>
                <span className="tabular-nums text-slate-300">{formatTime(activePeriod[0], zone)} – {formatTime(activePeriod[1], zone)}</span>
              </div>
            )}
            <details className="mt-3 text-sm text-slate-300">
              <summary className="cursor-pointer font-medium text-teal-200">Ver dados da linha do tempo</summary>
              <div className="mt-2 max-h-64 overflow-auto">
                <table className="w-full min-w-65 text-xs">
                  <thead className="sticky top-0 bg-slate-900 text-slate-300">
                    <tr><th scope="col" className="p-2 text-left">Início{aggregateZone(zone) === 'UTC' ? ' (UTC)' : ''}</th><th scope="col" className="p-2 text-right">Eventos</th><th scope="col" className="p-2 text-right">Indícios</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {buckets.map(({ start, events, findings }) => (
                      <tr key={start}>
                        <td className="p-2">{formatTime(start, zone)}</td>
                        <td className="p-2 text-right tabular-nums">{numbers.format(events)}</td>
                        <td className="p-2 text-right tabular-nums">{numbers.format(findings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
        {(timeline.undatedEvents > 0 || timeline.undatedFindings > 0) && (
          <p className="mt-3 text-xs text-slate-400">
            Fora do gráfico por falta de horário · {numbers.format(timeline.undatedEvents)} eventos e {numbers.format(timeline.undatedFindings)} indícios.
          </p>
        )}
      </section>
      {rankings && <EntityRankings rankings={rankings} />}
    </>
  )
}
