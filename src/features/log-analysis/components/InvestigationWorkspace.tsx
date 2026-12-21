import { Clock, RotateCcw, Settings2 } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { NavRail, openReportSection, reportPanelId, reportSections, reportTabId, useReportSection, type ReportSection } from '../../../app/NavRail'
import { caseNarrative, type NarrativePin } from '../analysis/narrative'
import { emptyFilters, laneOrder, type CaseFilters, type InvestigationInfo, type Period } from '../model/investigation'
import { defaultDisplayZone, displayTimeZone } from '../model/temporal'
import type { EventCategory, Finding } from '../model/log'
import type { EntityRef } from '../model/case-evidence'
import { BrowsingTab, EntitiesTab, InventoryTab, QualityTab } from './CaseEvidenceTabs'
import { StorageTab } from './StorageTab'
import { AnalysisSummary, ReportHeader, RulesOverview, type ReportProps } from './AnalysisResults'
import { CollectionOverview } from './CollectionOverview'
import { CaseTimeSummary } from './CaseTimeSummary'
import { DashboardOverview } from './DashboardOverview'
import { CredentialReuseFindings } from './CredentialReuseFindings'
import { ExportNoteDialog } from './ExportNoteDialog'
import { FindingsTable } from './FindingsTable'
import { EventPanel, InvestigationTimeline } from './InvestigationTimeline'
import { fitPeriod, PeriodBrush } from './PeriodBrush'
import { ReportDetailPanel } from './ReportPanels'
import { useWorkerClient, useWorkerQuery } from './investigation-client'
import { formatDisplayZoneBadge, formatPeriod, numbers } from './report-format'
import { timeZoneLabel } from './TimeZoneSelector'
import { TriageOverview, TriageRankings } from './TriageOverview'
import { tacticLabel } from '../model/triage'

export type { NarrativePin }
const displayZones = ['UTC', 'America/Sao_Paulo', ...Intl.supportedValuesOf('timeZone').filter((item) => item !== 'America/Sao_Paulo' && item !== 'UTC')]

function HostFilter({ hosts, selected, onChange }: { hosts: string[]; selected: string[]; onChange: (hosts: string[]) => void }) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(24)
  const panel = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const matches = useMemo(() => hosts.filter((host) => host.toLowerCase().includes(search.trim().toLowerCase())), [hosts, search])
  return (
    <details ref={panel} className="relative min-w-0" onKeyDown={(event) => {
      if (event.key === 'Escape' && panel.current?.open) {
        event.preventDefault()
        panel.current.open = false
        summary.current?.focus()
      }
    }}>
      <summary ref={summary} className="flex min-h-11 cursor-pointer items-center truncate rounded-[0.65rem] border border-[#435772] bg-[#0d1728] px-3 text-sm text-[#f2f6fc] hover:border-teal-300/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9cf1e5]">
        {selected.length ? `${selected.length} host(s) selecionado(s)` : 'Todos os hosts'}
      </summary>
      <div className="time-popover absolute top-full left-0 z-30 mt-1.5 w-64 max-w-[min(16rem,calc(100vw-2rem))] rounded-xl p-3">
        <label className="block text-xs text-slate-200">Buscar host
          <input type="text" className="report-field mt-1" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(24) }} />
        </label>
        {selected.length > 0 && <button type="button" className="mt-2 text-sm text-teal-200" onClick={() => onChange([])}>Limpar hosts</button>}
        <div className="mt-2 max-h-48 space-y-2 overflow-auto" role="group" aria-label="Hosts do caso">
          {matches.slice(0, limit).map((host) => <label key={host} className="flex items-center gap-2 break-all text-sm text-slate-200">
            <input type="checkbox" className="accent-teal-300" checked={selected.includes(host)}
              onChange={(event) => onChange(event.target.checked ? [...selected, host] : selected.filter((item) => item !== host))} />
            {host}
          </label>)}
          {!matches.length && <p className="text-sm text-slate-300">Nenhum host identificado.</p>}
          {matches.length > limit && <button type="button" className="text-sm text-teal-200" onClick={() => setLimit(limit + 24)}>Mostrar mais hosts</button>}
        </div>
      </div>
    </details>
  )
}

function TimeConfigPanel({ zone, badge, temporal, onZoneChange, onReconfigure, localTimestampCount }: {
  zone: string; badge: string; temporal?: ReportProps['temporal']; onZoneChange: (choice: string) => void
  onReconfigure?: () => void; localTimestampCount: number
}) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function handleOutside(event: MouseEvent) {
      if (container.current && !container.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [open])
  return (
    <div ref={container} className="relative min-w-0" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        setOpen(false)
        trigger.current?.focus()
      }
    }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="case-time-popover"
        aria-label={`Configuração temporal, fuso exibido: ${badge}`}
        className={`flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[0.65rem] border px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9cf1e5] ${open
          ? 'border-teal-300 bg-[#163038] text-[#8cebdc]' : 'border-[#435772] bg-[#0d1728] text-[#f2f6fc] hover:border-teal-300/70'}`}
        onClick={() => setOpen((current) => !current)}>
        <Clock size={15} className="shrink-0 text-teal-200" aria-hidden="true" />
        <span className="truncate">{badge}</span>
        <Settings2 size={14} className="shrink-0 text-slate-300" aria-hidden="true" />
      </button>
      {open && (
        <div id="case-time-popover" role="region" aria-label="Configuração temporal e fuso de exibição"
          className="time-popover absolute top-full right-0 z-30 mt-1.5 max-h-[min(75dvh,38rem)] w-80 max-w-[min(22rem,calc(100vw-2rem))] space-y-3 overflow-auto rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Configuração temporal</h2>
            <button type="button" className="rounded px-2 py-1 text-xs text-teal-200 hover:bg-slate-800" onClick={() => { setOpen(false); trigger.current?.focus() }}>Fechar</button>
          </div>
          <label className="block text-xs font-medium text-slate-200">
            Fuso de exibição
            <select className="report-field mt-1.5" aria-label="Fuso exibido" value={zone} onChange={(event) => onZoneChange(event.target.value)}>
              {temporal && <option value="source">Fuso de cada evento</option>}
              {zone !== 'source' && !displayZones.includes(zone) && <option value={zone}>{zone}</option>}
              {displayZones.map((item) => <option key={item} value={item}>{item === 'UTC' ? 'Exibição em UTC' : item === 'America/Sao_Paulo' ? 'Exibição em Brasília' : item}</option>)}
            </select>
          </label>
          {zone === 'source' && (
            <p className="text-xs text-slate-300">Eventos individuais mostram o fuso da origem. Gráficos, intervalos e filtros agregados continuam em UTC.</p>
          )}
          {temporal
            ? <CaseTimeSummary time={temporal} compact onReconfigure={onReconfigure ? () => { setOpen(false); onReconfigure() } : undefined} />
            : localTimestampCount > 0 && (
              <p className="border-t border-slate-700 pt-2 text-xs text-slate-300">
                {numbers.format(localTimestampCount)} registros sem fuso no arquivo. Ajuste o fuso de origem em Resumo na Visão geral.
              </p>
            )}
        </div>
      )}
    </div>
  )
}

export function InvestigationWorkspace({ worker, info, pins, ...props }: ReportProps & {
  worker: Worker; info: InvestigationInfo; pins: RefObject<Record<string, NarrativePin>>
}) {
  const { report, file } = props
  const tab = useReportSection()
  const [filters, setFilters] = useState<CaseFilters>(emptyFilters)
  const [fallbackZone, setFallbackZone] = useState(defaultDisplayZone)
  const zone = props.temporal ? displayTimeZone(props.temporal.configuration.display) : fallbackZone
  const [sequence, setSequence] = useState<number | null>(null)
  const [eventId, setEventId] = useState<string | null>(null)
  const [selectedEntity, setSelectedEntity] = useState<EntityRef | null>(null)
  const [minutes, setMinutes] = useState(10)
  const [pinned, setPinned] = useState(pins.current)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportNote, setExportNote] = useState(false)
  const [narrativeOpen, setNarrativeOpen] = useState(false)
  const narrativeTrigger = useRef<HTMLButtonElement>(null)
  const [order, setOrder] = useState(laneOrder)
  const [collapsed, setCollapsed] = useState<EventCategory[]>([])
  const pinnedIds = useMemo(() => new Set(Object.keys(pinned)), [pinned])
  const exportPinsSnapshot = useMemo(() => Object.values(pinned).map(({ row, note }) => ({ id: row.id, note })), [pinned])
  const lastFocus = useRef<HTMLElement | null>(null)
  const request = useWorkerClient(worker)
  useEffect(() => { if (tab !== 'linha-do-tempo') setNarrativeOpen(false) }, [tab])
  const priorReport = useRef(report)
  useEffect(() => {
    if (priorReport.current === report) return
    priorReport.current = report
    setFilters((previous) => ({ ...previous, period: null }))
    setSequence(null)
    setEventId(null)
  }, [report])
  const deferFilters = useDeferredValue(filters)
  const [queryFilters, setQueryFilters] = useState(deferFilters)
  useEffect(() => {
    const timer = window.setTimeout(() => setQueryFilters(deferFilters), 70)
    return () => window.clearTimeout(timer)
  }, [deferFilters])
  const viewCommand = useMemo(() => ({ kind: 'view', filters: queryFilters, sequence }) as const, [queryFilters, sequence])
  const { result, loading, error } = useWorkerQuery(request, viewCommand, report)
  const view = result?.view
  const viewId = result?.token
  const detailCommand = useMemo(() => eventId && viewId !== undefined ? ({ kind: 'detail', id: eventId, minutes, viewId }) as const : null, [eventId, minutes, viewId])
  const details = useWorkerQuery(request, detailCommand)
  const detail = details.result?.detail?.row.id === eventId ? details.result?.detail ?? null : null
  const findings = useMemo(() => tab === 'achados' ? view?.findingIndexes.map((index) => report.findings[index]) ?? [] : [], [tab, view, report.findings])
  const allSources = report.collection?.sources ?? info.sources
  const sources = useMemo(() => view?.sourceIndexes.map((index) => allSources[index]) ?? [], [view, allSources])
  const summary = useMemo(() => view ? { ...report, start: view.start, end: view.end, eventCount: view.eventCount } : report, [view, report])
  const hasActiveFilters = !!(filters.period || filters.hosts.length || filters.user || filters.ip || filters.tactic || filters.entity)
  const hasNonPeriodFilters = !!(filters.hosts.length || filters.user || filters.ip || filters.tactic || filters.entity)
  const overviewTimeline = hasNonPeriodFilters && view ? view.timeline : report.timeline
  const overviewHasChart = tab === 'visao-geral' && !!info.period && overviewTimeline.buckets.length > 0
  const displayPeriod = filters.period ?? info.period
  const zoneBadge = useMemo(() => {
    const city = zone === 'UTC' || zone === 'source' ? zone : timeZoneLabel(zone).split(',')[0]
    const refStart = filters.period?.[0] ?? view?.start ?? report.start ?? info.period?.[0]
    const refEnd = filters.period?.[1] ?? view?.end ?? report.end ?? info.period?.[1]
    return formatDisplayZoneBadge(zone, city, refStart, refEnd)
  }, [zone, filters.period, view?.start, view?.end, report.start, report.end, info.period])
  const setPeriod = (period: Period | null) => setFilters((current) => ({ ...current, period }))

  function goToSection(id: ReportSection) {
    openReportSection(id)
    requestAnimationFrame(() => document.getElementById(reportTabId(id))?.focus())
  }

  function openSequence(index: number) {
    const finding = report.findings[index]
    if (!finding) return
    const start = finding.start ? Date.parse(finding.start) : null
    const end = finding.end ? Date.parse(finding.end) : start
    if (info.period && start !== null && end !== null) {
      const padding = Math.max(60_000, (end - start) * 0.08)
      const first = Math.max(info.period[0], start - padding)
      const last = Math.min(info.period[1], end + padding)
      setPeriod(fitPeriod(first, last, info.period))
    }
    setSequence(index)
    goToSection('linha-do-tempo')
  }

  function openEvent(id: string) {
    if (!eventId) lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setNarrativeOpen(false)
    setEventId(id)
  }

  function openEntityTimeline(entity: EntityRef) {
    setFilters((current) => ({ ...current, entity }))
    setSequence(null)
    goToSection('linha-do-tempo')
  }

  function openEntity(entity: EntityRef) {
    setSelectedEntity(entity)
    openReportSection('entidades')
  }

  function openTimelineEvent(id: string) {
    setSequence(null)
    openReportSection('linha-do-tempo')
    openEvent(id)
    lastFocus.current = document.getElementById(reportTabId('linha-do-tempo'))
  }

  function changePin(note?: string) {
    if (!detail) return
    const id = detail.row.id
    const next = { ...pinned }
    if (note === undefined && next[id]) delete next[id]
    else next[id] = { row: detail.row, note: note ?? '' }
    pins.current = next
    setPinned(next)
  }

  async function exportPins() {
    setExportError(null)
    try {
      const { rows } = await request({ kind: 'pinned', ids: Object.keys(pinned) })
      const current = new Map(rows.map((row) => [row.id, row]))
      const notes = Object.values(pinned).map((pin) => ({ ...pin, row: current.get(pin.row.id) ?? pin.row }))
      const url = URL.createObjectURL(new Blob([caseNarrative(file.name, notes)], { type: 'text/markdown;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'traceback-narrativa.md'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setExportError('Não foi possível exportar a narrativa. Tente novamente.')
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <NavRail active={tab} findings={report.findings.length} onImport={props.onImportAnother} />
      <div className="report-workspace-header"><ReportHeader {...props} showFile={false} /></div>
      <div className="filter-bar z-20 space-y-2 rounded-xl p-2.5 sm:px-3.5 sm:py-2.5 md:sticky md:top-0" role="region" aria-label="Filtros globais do caso">
        <div className="grid min-w-0 items-center gap-2 lg:grid-cols-[minmax(8rem,1fr)_auto]">
          <p title={file.name} className="min-w-0 truncate text-xs text-slate-300">
            Caso <span className="font-semibold text-white" dir="auto">{file.name}</span>
          </p>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            <div className="min-w-0 lg:w-44">
              <HostFilter hosts={info.hosts} selected={filters.hosts} onChange={(hosts) => setFilters((current) => ({ ...current, hosts }))} />
            </div>
            <input aria-label="Filtrar por usuário" type="text" placeholder="Usuário ou SID" className="report-field lg:w-40" value={filters.user}
              onChange={(event) => setFilters((current) => ({ ...current, user: event.target.value }))} />
            <input aria-label="Filtrar por IP" type="text" placeholder="Endereço IP" className="report-field lg:w-36" value={filters.ip}
              onChange={(event) => setFilters((current) => ({ ...current, ip: event.target.value }))} />
            <TimeConfigPanel zone={zone} badge={zoneBadge} temporal={props.temporal} localTimestampCount={report.localTimestampCount}
              onReconfigure={props.onReconfigure}
              onZoneChange={(choice) => {
                if (props.temporal) props.onDisplayZone?.({ mode: choice === 'source' ? 'origin' : choice === 'UTC' ? 'utc' : 'custom',
                  zone: choice === 'source' ? 'UTC' : choice })
                else setFallbackZone(choice)
              }} />
            <button type="button" className="secondary-button !px-3 disabled:opacity-40"
              disabled={!hasActiveFilters}
              onClick={() => setFilters(emptyFilters)}>
              <RotateCcw size={14} aria-hidden="true" />
              <span>Limpar filtros globais</span>
            </button>
            {tab === 'visao-geral' && view && <button type="button" className="secondary-button !px-3" aria-haspopup="dialog"
              onClick={() => setExportNote(true)}>Exportar nota de análise</button>}
          </div>
        </div>
        <div className="min-w-0">
          {!info.period
            ? <p className="text-xs text-slate-300">Período indisponível. A lista inclui registros sem horário UTC.</p>
            : overviewHasChart
              ? <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button type="button"
                    className={`rounded-full border px-2.5 py-1 font-medium transition-colors ${filters.period
                      ? 'border-teal-300 bg-[#163038] text-[#8cebdc]' : 'border-[#435772] bg-[#0d1728] text-slate-200 hover:border-teal-300/70'}`}
                    onClick={() => {
                      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
                      document.getElementById('timeline-title')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
                    }}>
                    Período · {displayPeriod ? formatPeriod(displayPeriod[0], displayPeriod[1], zone) : 'Todo o caso'}
                  </button>
                  {filters.period && (
                    <button type="button" aria-label="Remover filtro de período"
                      className="rounded-full border border-teal-500 bg-teal-950 px-2.5 py-1 text-xs text-teal-100"
                      onClick={() => setPeriod(null)}>
                      Limpar período ×
                    </button>
                  )}
                </div>
              : <PeriodBrush full={info.period} selected={filters.period} buckets={report.timeline.buckets} zone={zone} onPeriod={setPeriod} />}
        </div>
        {(filters.tactic || filters.entity) && (
          <div className="flex flex-wrap gap-2">
            {filters.tactic && <button type="button" aria-label="Remover filtro MITRE"
              className="rounded-full border border-teal-500 bg-teal-950 px-2.5 py-0.5 text-xs text-teal-100"
              onClick={() => setFilters((current) => ({ ...current, tactic: undefined }))}>
              MITRE · {tacticLabel(filters.tactic)} ×
            </button>}
            {filters.entity && <button type="button" aria-label="Remover filtro de entidade"
              className="max-w-full truncate rounded-full border border-teal-500 bg-teal-950 px-2.5 py-0.5 text-xs text-teal-100"
              title={filters.entity.label} onClick={() => setFilters((current) => ({ ...current, entity: undefined }))}>
              Entidade · {filters.entity.label} ×
            </button>}
          </div>
        )}
      </div>
      {(filters.user || filters.entity?.kind === 'user') && ['inventario', 'navegacao', 'entidades'].includes(tab)
        && <p className="text-sm text-slate-300">Esta seção mostra dados de todos os usuários dos hosts selecionados.</p>}
      <p aria-live="polite" aria-atomic="true" className="sr-only">Seção aberta · {reportSections.find(({ id }) => id === tab)?.label}</p>
      {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      {loading && <p role="status" className="sr-only">Atualizando recorte…</p>}
      {reportSections.map(({ id }) => <div key={id} role="tabpanel" id={reportPanelId(id)} aria-labelledby={reportTabId(id)}
        hidden={id !== tab} className="min-w-0 space-y-4" tabIndex={0}>
        {id === 'navegacao' && viewId !== undefined && <BrowsingTab active={id === tab} request={request}
          viewId={viewId} zone={zone} onEvent={openTimelineEvent} />}
        {id === 'armazenamento' && viewId !== undefined && <StorageTab active={id === tab} request={request}
          viewId={viewId} zone={zone} onEvent={openTimelineEvent} />}
        {id === tab && (view && viewId !== undefined ? <>
          {id === 'visao-geral' && <>
            <TriageOverview view={view} viewId={viewId} report={report} sources={allSources} zone={zone} request={request}
              tactic={filters.tactic} onTactic={(tactic) => setFilters((current) => ({ ...current, tactic }))}
              onSequence={openSequence} onCoverage={() => goToSection('cobertura')} onEntity={openEntity}
              chart={
                <DashboardOverview
                  timeline={overviewTimeline}
                  zone={zone}
                  global
                  full={info.period}
                  selectedPeriod={filters.period}
                  onPeriod={info.period ? setPeriod : undefined}
                />
              } />
            <AnalysisSummary {...props} report={summary} displayZone={zone} compact />
          </>}
          {id === 'linha-do-tempo' && <>
            <InvestigationTimeline view={view} viewId={viewId} request={request} full={info.period} period={view.period}
              zone={zone} sources={sources} sequence={sequence === null ? null : report.findings[sequence]} onPeriod={setPeriod}
              onEvent={openEvent} onSequence={openSequence} onClearSequence={() => setSequence(null)}
              order={order} onOrder={setOrder} collapsed={collapsed} onCollapse={setCollapsed} pinned={pinnedIds}
              actions={<button ref={narrativeTrigger} type="button" className="secondary-button" aria-haspopup="dialog"
                onClick={() => { setEventId(null); setNarrativeOpen(true) }}>
                Narrativa <span className="rounded bg-slate-950/60 px-1.5 text-xs tabular-nums">{numbers.format(pinnedIds.size)}</span>
              </button>} />
          </>}
          {id === 'entidades' && <>
            <EntitiesTab request={request} viewId={viewId} zone={zone} entity={selectedEntity} onEntityChange={setSelectedEntity}
              onEvent={openEvent} onTimeline={openEntityTimeline} />
            <TriageRankings triage={view.triage} />
          </>}
          {id === 'achados' && <>
            <CredentialReuseFindings artifacts={report.collection?.credentialReuse} zone={zone} />
            <FindingsTable findings={findings} coverage={report.coverage} evidence={report.evidence} zone={zone}
            evidenceTitle={file.format === 'evtx' ? 'Registros EVTX decodificados' : 'Registros originais'} showOrigin={file.format === 'zip'}
            onSequence={(finding: Finding) => openSequence(report.findings.indexOf(finding))} />
          </>}
          {id === 'inventario' && <InventoryTab request={request} viewId={viewId} zone={zone} onEvent={openEvent} />}
          {id === 'cobertura' && <>
            {sources.length > 0
              ? <CollectionOverview collection={{ collectedAt: report.collection?.collectedAt ?? null, snapshots: [], sources }} zone={zone}
                counts={view.sourceCounts} itemCount={view.snapshotCount} period={view.period} />
              : <p className="text-sm text-slate-300">Nenhuma fonte identificada para os hosts selecionados.</p>}
            <QualityTab request={request} viewId={viewId} onEvent={openEvent} />
            <RulesOverview coverage={report.coverage} />
          </>}
        </> : !error && <p role="status" className="text-sm text-slate-300">Preparando a investigação…</p>)}
      </div>)}
      {tab === 'visao-geral' && exportNote && <ExportNoteDialog worker={worker} filters={filters} hosts={info.hosts}
        zone={zone} pins={exportPinsSnapshot} onClose={() => setExportNote(false)} />}
      {tab === 'linha-do-tempo' && narrativeOpen && <ReportDetailPanel title="Narrativa" onClose={() => {
        setNarrativeOpen(false)
        narrativeTrigger.current?.focus()
      }}>
        {pinnedIds.size ? <>
          <button type="button" className="secondary-button mt-4" onClick={exportPins}>Exportar narrativa Markdown</button>
          <ul className="mt-4 divide-y divide-slate-700">
            {Object.values(pinned).map(({ row, note }) => <li key={row.id} className="space-y-1 py-3 text-sm">
              <button type="button" className="text-left font-medium text-teal-200 wrap-anywhere" onClick={() => {
                openEvent(row.id)
                lastFocus.current = narrativeTrigger.current
              }}>Registro {row.id} · {row.label}</button>
              {note && <p className="whitespace-pre-wrap text-slate-200 wrap-anywhere">{note}</p>}
            </li>)}
          </ul>
          {exportError && <p role="alert" className="mt-2 text-sm text-rose-200">{exportError}</p>}
        </> : <p className="mt-3 text-sm text-slate-300">Abra um evento e selecione “Fixar na narrativa” para adicioná-lo.</p>}
      </ReportDetailPanel>}
      {eventId && <EventPanel detail={detail} eventId={eventId} zone={zone} minutes={minutes} note={pinned[eventId]?.note ?? ''} pinned={!!pinned[eventId]}
        onMinutes={setMinutes} onPin={() => changePin()} onNote={changePin} onEvent={openEvent} error={details.error}
        onClose={() => {
          setEventId(null)
          if (lastFocus.current?.isConnected && lastFocus.current !== document.body) lastFocus.current.focus()
          else document.getElementById(reportTabId(tab))?.focus()
        }} />}
    </div>
  )
}
