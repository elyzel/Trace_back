import { ChevronRight, Search, X } from 'lucide-react'
import { useDeferredValue, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AnalysisReport, Finding } from '../model/log'
import { formatEventTime, formatPeriod, formatTime, numbers, severity } from './report-format'
import { ReportSectionHeader } from './ReportPanels'

const recordsPerPage = 20
const findingsPerPage = 24

function searchable(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function FindingDetails({ id, finding, evidence, evidenceTitle, showOrigin, zone, onSequence, onClose }: {
  id: string
  finding: Finding
  evidence: AnalysisReport['evidence']
  evidenceTitle: string
  showOrigin?: boolean
  zone: string
  onSequence?: (finding: Finding) => void
  onClose: () => void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const [shown, setShown] = useState(recordsPerPage)
  useLayoutEffect(() => { title.current?.focus() }, [])

  return (
    <section id={id} aria-labelledby={id + '-title'} className="min-w-0 rounded-xl border border-slate-700 bg-slate-950/40 p-4 text-sm text-slate-300 wrap-anywhere"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }}>
      <div className="flex items-start justify-between gap-3">
        <h3 ref={title} tabIndex={-1} id={id + '-title'} className="font-semibold text-white focus-visible:outline-teal-200 md:scroll-mt-40">{finding.title}</h3>
        <button type="button" aria-label="Fechar detalhes" onClick={onClose} className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-slate-800">
          <X aria-hidden="true" size={17} />
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-300">{severity[finding.severity].label} · {formatPeriod(finding.start, finding.end, zone)}</p>
      <p className="mt-3">{finding.explanation}</p>
      {finding.mitre?.length ? <p className="mt-2 text-xs text-teal-200">MITRE ATT&CK · {finding.mitre.map(({ technique }) => technique).join(' · ')}</p> : null}
      {finding.falsePositives && <p className="mt-2 text-xs text-slate-300">Falsos positivos comuns · {finding.falsePositives}</p>}
      {onSequence && <button type="button" className="secondary-button mt-3" onClick={() => onSequence(finding)}>Ver sequência na linha do tempo</button>}
      <h4 className="mt-5 mb-2 font-semibold text-white">{evidenceTitle}</h4>
      <ol className="space-y-2">
        {finding.eventIds.slice(0, shown).map((id) => {
          const event = evidence[id]
          if (!event) return <li key={id} className="rounded-lg bg-slate-950 p-3 text-xs">Registro {id} · Evidência indisponível no resumo.</li>
          return (
            <li key={id} className="min-w-0 rounded-lg bg-slate-950 p-3">
              <p className="mb-2 text-xs text-slate-400">Registro {id} · {formatEventTime(event.timestamp, zone, event.timeZoneApplied ?? event.timeZoneOriginal)}</p>
              {finding.steps?.[id] && <p className="mb-2 text-xs font-semibold text-amber-200">{finding.steps[id]}</p>}
              {showOrigin && event.rawRef?.path && (
                <p className="mb-2 break-words text-xs text-slate-300">
                  {event.rawRef.path} · Registro {numbers.format(event.rawRef.row)} no arquivo
                </p>
              )}
              <pre dir="auto" tabIndex={0} aria-label={`Conteúdo bruto do registro ${id}`}
                className="max-h-56 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] text-xs text-slate-200">{event.raw}</pre>
            </li>
          )
        })}
      </ol>
      {shown < finding.eventIds.length && (
        <button type="button" className="secondary-button mt-3" onClick={() => setShown(shown + recordsPerPage)}>
          Mostrar mais registros
        </button>
      )}
    </section>
  )
}

interface Props extends Pick<AnalysisReport, 'findings' | 'evidence' | 'coverage'> {
  evidenceTitle: string
  showOrigin?: boolean
  zone?: string
  onSequence?: (finding: Finding) => void
}

export function FindingsTable({ findings, coverage, evidence, evidenceTitle, showOrigin, zone = 'UTC', onSequence }: Props) {
  const [search, setSearch] = useState('')
  const [gradeFilter, setGradeFilter] = useState('')
  const [ruleFilter, setRuleFilter] = useState('')
  const [lessSevereFirst, setLessSevereFirst] = useState(false)
  const [oldestFirst, setOldestFirst] = useState(false)
  const [selected, setSelected] = useState<Finding | null>(null)
  const [page, setPage] = useState(0)
  const query = useDeferredValue(search.trim())
  const detailsId = useId()
  const trigger = useRef<HTMLButtonElement | null>(null)

  const rules = useMemo(() => {
    const entries = new Map(coverage.map(({ ruleId, title, limitation }) => [ruleId, { title, limitation }]))
    for (const { ruleId } of findings) {
      if (!entries.has(ruleId)) entries.set(ruleId, { title: ruleId, limitation: null })
    }
    return entries
  }, [coverage, findings])

  const rows = useMemo(() => {
    const terms = [...new Set(searchable(query).split(/\s+/).filter(Boolean))]
    return findings
      .map((finding, index) => ({ finding, index, rule: rules.get(finding.ruleId)?.title ?? finding.ruleId }))
      .filter(({ finding, rule }) => (!gradeFilter || finding.severity === gradeFilter)
        && (!ruleFilter || finding.ruleId === ruleFilter)
        && matchesFinding(finding, rule, evidence, terms))
      .sort((a, b) => {
        const bySeverity = severity[b.finding.severity].rank - severity[a.finding.severity].rank
        const byRule = a.rule.localeCompare(b.rule, 'pt-BR') || a.finding.ruleId.localeCompare(b.finding.ruleId)
        return (lessSevereFirst ? -bySeverity : bySeverity) || byRule
          || compareFindingDates(a.finding.start, b.finding.start, oldestFirst)
      })
  }, [evidence, findings, gradeFilter, lessSevereFirst, oldestFirst, query, ruleFilter, rules])

  const offset = Math.min(page, Math.max(0, Math.ceil(rows.length / findingsPerPage) - 1)) * findingsPerPage
  const visible = rows.slice(offset, offset + findingsPerPage)
  const groups = new Map<Finding['severity'], Map<string, typeof visible>>()
  for (const row of visible) {
    const { severity: grade, ruleId } = row.finding
    const byRule = groups.get(grade) ?? new Map<string, typeof visible>()
    const items = byRule.get(ruleId) ?? []
    items.push(row)
    byRule.set(ruleId, items)
    groups.set(grade, byRule)
  }

  const activeFinding = selected && visible.some(({ finding }) => finding === selected) ? selected : null
  const hasFilters = !!(search || gradeFilter || ruleFilter)
  const resetSelection = () => { setPage(0); setSelected(null) }

  return (
    <section className="import-card min-w-0 rounded-2xl p-4 sm:p-6" aria-labelledby="findings-title">
      <ReportSectionHeader id="findings-title" title="Achados"
        count={{ value: findings.length, singular: 'indício no recorte', plural: 'indícios no recorte' }} />
      {findings.length === 0 ? (
        <p className="mt-4 text-sm text-slate-300">
          {coverage.some((rule) => !rule.limitation)
            ? 'As regras avaliadas não encontraram indícios.' : 'Nenhuma regra pôde ser avaliada. Consulte a cobertura das regras.'}
        </p>
      ) : <>
        <div className="mt-4 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
          <label className="min-w-0 text-xs font-medium text-slate-300">
            Buscar achados
            <span className="relative mt-1.5 block">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-3 left-3 text-slate-400" />
              <input type="search" value={search} placeholder="Título, usuário, IP, host ou registro" className="report-field"
                onChange={(event) => { setSearch(event.target.value); resetSelection() }} />
            </span>
          </label>
          <label className="min-w-0 text-xs font-medium text-slate-300">Severidade
            <select className="report-field mt-1.5" value={gradeFilter}
              onChange={(event) => { setGradeFilter(event.target.value); resetSelection() }}>
              <option value="">Todas</option>
              {Object.entries(severity).map(([key, grade]) => <option key={key} value={key}>{grade.label}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-medium text-slate-300">Regra
            <select className="report-field mt-1.5" value={ruleFilter}
              onChange={(event) => { setRuleFilter(event.target.value); resetSelection() }}>
              <option value="">Todas</option>
              {[...rules].map(([key, rule]) => <option key={key} value={key} disabled={!!rule.limitation}>
                {rule.title}{rule.limitation ? ' (Não avaliada)' : ''}
              </option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-medium text-slate-300">Ordenação
            <select className="report-field mt-1.5" value={(lessSevereFirst ? 'low' : 'high') + (oldestFirst ? '-old' : '-new')}
              onChange={(event) => {
                setLessSevereFirst(event.target.value.startsWith('low'))
                setOldestFirst(event.target.value.endsWith('old'))
                resetSelection()
              }}>
              <option value="high-new">Mais graves · mais recentes</option>
              <option value="high-old">Mais graves · mais antigos</option>
              <option value="low-new">Menos graves · mais recentes</option>
              <option value="low-old">Menos graves · mais antigos</option>
            </select>
          </label>
          <button type="button" className="secondary-button justify-self-start disabled:opacity-50" disabled={!hasFilters}
            onClick={() => { setSearch(''); setGradeFilter(''); setRuleFilter(''); resetSelection() }}>Limpar filtros</button>
        </div>

        <p role="status" className="mt-4 mb-2 text-xs text-slate-300">
          {numbers.format(rows.length)} de {numbers.format(findings.length)} achados
        </p>
        {!rows.length ? (
          <p className="rounded-lg border border-slate-700 p-4 text-sm text-slate-300">Nenhum achado corresponde aos filtros.</p>
        ) : (
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <section aria-label="Achados agrupados" tabIndex={0}
              className="max-h-[min(38rem,65dvh)] min-w-0 space-y-2 overflow-auto rounded-xl border border-slate-700 bg-slate-950/35 p-2">
              {[...groups].map(([grade, byRule]) => (
                <div key={grade} className="rounded-lg bg-slate-900/70 p-2">
                  <h3 className={'inline-block rounded px-2 py-1 text-xs font-semibold ' + severity[grade].className}>{severity[grade].label}</h3>
                  {[...byRule].map(([ruleId, items]) => (
                    <div key={ruleId} className="mt-2">
                      <h4 className="border-b border-slate-700 px-2 pb-1 text-xs font-semibold text-slate-300 wrap-anywhere">{items[0].rule}</h4>
                      <ul className="space-y-1 pt-1">
                        {items.map(({ finding, index }) => (
                          <li key={index}>
                            <button type="button" aria-label={finding.title} aria-expanded={finding === activeFinding}
                              aria-controls={finding === activeFinding ? detailsId : undefined}
                              className={'flex w-full items-start justify-between gap-2 rounded-md px-2 py-2 text-left text-sm text-teal-100 hover:bg-slate-800 ' + (finding === activeFinding ? 'bg-teal-950 ring-1 ring-teal-500/60' : '')}
                              onClick={(event) => {
                                trigger.current = event.currentTarget
                                setSelected(finding === activeFinding ? null : finding)
                              }}>
                              <span className="min-w-0 wrap-anywhere">
                                {finding.title}
                                <span className="mt-1 block text-xs text-slate-300">{formatTime(finding.start, zone)}</span>
                              </span>
                              <ChevronRight size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}
              {rows.length > findingsPerPage && <nav className="flex flex-wrap items-center gap-2 p-1 text-xs text-slate-300" aria-label="Paginação dos achados">
                <button type="button" className="secondary-button disabled:opacity-50" disabled={offset === 0}
                  onClick={() => { setPage(offset / findingsPerPage - 1); setSelected(null) }}>Anterior</button>
                <button type="button" className="secondary-button disabled:opacity-50" disabled={offset + findingsPerPage >= rows.length}
                  onClick={() => { setPage(offset / findingsPerPage + 1); setSelected(null) }}>Próxima</button>
                <span aria-live="polite">{numbers.format(offset + 1)}–{numbers.format(offset + visible.length)} de {numbers.format(rows.length)}</span>
              </nav>}
            </section>
            {activeFinding ? <FindingDetails key={findings.indexOf(activeFinding)} id={detailsId} finding={activeFinding} evidence={evidence}
              evidenceTitle={evidenceTitle} showOrigin={showOrigin} zone={zone} onSequence={onSequence}
              onClose={() => { setSelected(null); trigger.current?.focus() }} />
              : <p className="min-w-0 rounded-xl border border-slate-700 p-4 text-sm text-slate-300">Selecione um achado para ver os registros que sustentam o indício.</p>}
          </div>
        )}
      </>}
    </section>
  )
}

function compareFindingDates(a: string | null, b: string | null, oldestFirst: boolean) {
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  return oldestFirst ? a.localeCompare(b) : b.localeCompare(a)
}

function matchesFinding(finding: Finding, rule: string, evidence: AnalysisReport['evidence'], terms: string[]) {
  if (!terms.length) return true
  const summary = searchable([finding.title, finding.explanation, finding.ruleId, rule, severity[finding.severity].label,
    ...finding.mitre?.map(({ technique }) => technique) ?? []].join(' '))
  const remaining = new Set(terms.filter((term) => !summary.includes(term)))
  if (!remaining.size) return true

  for (const id of finding.eventIds) {
    const event = evidence[id]
    if (!event) continue
    const text = searchable([event.user, event.ip, event.host, event.source, event.eventId, event.rawRef?.path, event.raw].join(' '))
    for (const term of remaining) if (text.includes(term)) remaining.delete(term)
    if (!remaining.size) return true
  }
  return false
}
