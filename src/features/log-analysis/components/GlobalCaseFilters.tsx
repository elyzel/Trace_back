import { Clock, Copy, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react'
import { emptyFilters, type CaseFilters, type Period } from '../model/investigation'
import type { TimelineBucket } from '../model/log'
import { tacticLabel } from '../model/triage'
import { PeriodBrush } from './PeriodBrush'
import { formatPeriod, numbers } from './report-format'

const mobileQuery = '(width < 768px)'
const isMobile = () => window.matchMedia?.(mobileQuery).matches ?? false
function subscribeToMobile(refresh: () => void) {
  const query = window.matchMedia?.(mobileQuery)
  query?.addEventListener('change', refresh)
  return () => query?.removeEventListener('change', refresh)
}

type FilterKey = 'hosts' | 'user' | 'ip' | 'period' | 'zone'

function FilterPopover({ label, value, accessibleName, open, onToggle, onClose, onClear, children, wide }: {
  label: ReactNode; value?: string; accessibleName: string; open: boolean; onToggle: () => void; onClose: () => void
  onClear?: () => void; children: (close: () => void) => ReactNode; wide?: boolean
}) {
  const id = useId()
  const group = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(0)

  useLayoutEffect(() => {
    if (!open) return
    function position() {
      const anchor = group.current?.getBoundingClientRect()
      if (!anchor || !panel.current || isMobile()) return
      const width = panel.current.getBoundingClientRect().width
      setLeft(Math.min(0, document.documentElement.clientWidth - 16 - anchor.left - width))
    }
    position()
    panel.current?.querySelector<HTMLElement>('[data-filter-focus], input:not([type=checkbox]), select')?.focus()
    window.addEventListener('resize', position)
    return () => window.removeEventListener('resize', position)
  }, [open])

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!group.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, onClose])

  function close() {
    onClose()
    trigger.current?.focus()
  }

  return <div ref={group} className={'global-filters__control' + (wide ? ' global-filters__control--wide' : '')} onKeyDown={(event) => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    event.stopPropagation()
    close()
  }}>
    <div className="global-filters__chip" data-active={!!onClear || open}>
      <button type="button" ref={trigger} aria-label={accessibleName} title={value ?? accessibleName}
        aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle}>
        {label}{value && <span className="truncate" dir="auto">{value}</span>}
      </button>
      {onClear && <button type="button" className="global-filters__remove" aria-label={clearLabel(accessibleName)}
        onClick={() => { onClear(); close() }}><X size={15} aria-hidden="true" /></button>}
    </div>
    {open && <div ref={panel} id={id} role="region" aria-label={accessibleName} style={{ left }}
      className={'time-popover global-filters__popover rounded-xl p-3' + (wide ? ' global-filters__popover--wide' : '')}>
      {children(close)}
    </div>}
  </div>
}

function clearLabel(name: string) {
  if (name === 'Período') return 'Remover filtro de período'
  if (name === 'Todos os hosts') return 'Remover filtro de hosts'
  return name === 'Filtrar por IP' ? 'Remover filtro de IP' : 'Remover filtro de usuário'
}

function HostOptions({ hosts, selected, onChange }: { hosts: string[]; selected: string[]; onChange: (hosts: string[]) => void }) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(24)
  const matches = hosts.filter((host) => host.toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <label className="block text-xs text-slate-200">Buscar host
      <input type="text" className="report-field mt-1" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(24) }} />
    </label>
    {selected.length > 0 && <button type="button" className="global-filters__option text-teal-200" onClick={() => onChange([])}>Limpar hosts</button>}
    <div className="mt-1 max-h-48 overflow-auto" role="group" aria-label="Hosts do caso">
      {matches.slice(0, limit).map((host) => <label key={host} className="global-filters__option">
        <input type="checkbox" className="accent-teal-300" checked={selected.includes(host)}
          onChange={(event) => onChange(event.target.checked ? [...selected, host] : selected.filter((item) => item !== host))} />
        {host}
      </label>)}
      {!matches.length && <p className="mt-2 text-sm text-slate-300">Nenhum host identificado.</p>}
      {matches.length > limit && <button type="button" className="global-filters__option text-teal-200" onClick={() => setLimit(limit + 24)}>Mostrar mais hosts</button>}
    </div>
  </>
}

function TextOptions({ name, placeholder, value, options, onChange, close }: {
  name: string; placeholder: string; value: string; options: string[]; onChange: (value: string) => void; close: () => void
}) {
  const query = value.trim().toLowerCase()
  const matches = options.filter((item) => item.toLowerCase().includes(query))
  return <>
    <label className="block text-xs text-slate-200">{placeholder}
      <input aria-label={name} type="text" className="report-field mt-1" placeholder={placeholder} value={value}
        onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') close() }} />
    </label>
    {matches.length > 0 && <ul aria-label="Valores observados no caso" className="mt-1 max-h-48 overflow-auto">
      {matches.map((item) => <li key={item}><button type="button" className="global-filters__option w-full text-left text-teal-200"
        onClick={() => { onChange(item); close() }}>{item}</button></li>)}
    </ul>}
  </>
}

export function GlobalCaseFilters({ name, hosts, filters, setFilters, period, buckets, zone, zoneBadge, showHistory, users, ips, renderTime }: {
  name: string; hosts: string[]; filters: CaseFilters; setFilters: (update: (current: CaseFilters) => CaseFilters) => void
  period: Period | null; buckets: TimelineBucket[]; zone: string; zoneBadge: string; showHistory: boolean
  users: string[]; ips: string[]; renderTime: (close: () => void) => ReactNode
}) {
  const [active, setActive] = useState<FilterKey | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')
  const mobile = useSyncExternalStore(subscribeToMobile, isMobile, () => false)
  const drawerId = 'filters-drawer' + useId()
  const drawer = useRef<HTMLDialogElement>(null)
  const drawerTrigger = useRef<HTMLButtonElement>(null)
  const closeDrawerButton = useRef<HTMLButtonElement>(null)
  const count = [filters.hosts.length > 0, !!filters.user, !!filters.ip, !!filters.period, !!filters.tactic, !!filters.entity].filter(Boolean).length
  const tail = name.length > 22 ? name.slice(-16) : ''
  const limits = filters.period ?? period
  const hostLabel = filters.hosts.length > 1 ? filters.hosts[0] + ' +' + numbers.format(filters.hosts.length - 1) : filters.hosts[0]
  const change = <Key extends keyof CaseFilters>(key: Key, value: CaseFilters[Key]) => setFilters((current) => ({ ...current, [key]: value }))
  const popover = (key: FilterKey) => ({ open: active === key, onToggle: () => setActive((current) => current === key ? null : key), onClose: () => setActive((current) => current === key ? null : current) })

  useLayoutEffect(() => {
    if (!mobile || !drawerOpen || !drawer.current) return
    const element = drawer.current
    const button = drawerTrigger.current
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    closeDrawerButton.current?.focus()
    return () => { element.close?.(); button?.focus() }
  }, [mobile, drawerOpen])

  useEffect(() => {
    setActive(null)
    if (!mobile) setDrawerOpen(false)
  }, [mobile])

  function closeDrawer() {
    setActive(null)
    setDrawerOpen(false)
  }

  function drawerKeys(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); return }
    if (event.key !== 'Tab') return
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary')]
      .filter((element) => !element.closest('details:not([open])') || element.tagName === 'SUMMARY')
    if (!controls.length) return
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus() }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0].focus() }
  }

  const controls = <div className="global-filters__items">
    <div className="global-filters__case" title={name}>
      <span className="text-xs text-slate-300">Caso</span>
      <span aria-label={name} className="global-filters__case-name" dir="auto">
        <span className="truncate">{tail ? name.slice(0, -tail.length) : name}</span>{tail && <span className="shrink-0">{tail}</span>}
      </span>
      <button type="button" aria-label="Copiar nome do caso" title="Copiar nome do caso" className="global-filters__copy" onClick={async () => {
        try { await navigator.clipboard.writeText(name); setCopyStatus('Nome do caso copiado.') }
        catch { setCopyStatus('Não foi possível copiar o nome do caso.') }
      }}><Copy size={16} aria-hidden="true" /></button>
      <span role="status" className="sr-only">{copyStatus}</span>
    </div>
    <FilterPopover {...popover('hosts')} label={hostLabel ? 'Hosts' : 'Todos os hosts'} accessibleName="Todos os hosts" value={hostLabel}
      onClear={hostLabel ? () => change('hosts', []) : undefined}>
      {() => <HostOptions hosts={hosts} selected={filters.hosts} onChange={(value) => change('hosts', value)} />}
    </FilterPopover>
    <FilterPopover {...popover('user')} label="Usuário/SID" accessibleName="Filtrar por usuário" value={filters.user}
      onClear={filters.user ? () => change('user', '') : undefined}>
      {(close) => <TextOptions name="Filtrar por usuário" placeholder="Usuário ou SID" value={filters.user} options={users}
        onChange={(value) => change('user', value)} close={close} />}
    </FilterPopover>
    <FilterPopover {...popover('ip')} label="IP" accessibleName="Filtrar por IP" value={filters.ip}
      onClear={filters.ip ? () => change('ip', '') : undefined}>
      {(close) => <TextOptions name="Filtrar por IP" placeholder="Endereço IP" value={filters.ip} options={ips}
        onChange={(value) => change('ip', value)} close={close} />}
    </FilterPopover>
    {period && limits ? <FilterPopover {...popover('period')} label="Período" accessibleName="Período"
      value={formatPeriod(limits[0], limits[1], zone)} onClear={filters.period ? () => change('period', null) : undefined} wide>
      {() => <PeriodBrush full={period} selected={filters.period} buckets={buckets} zone={zone}
        onPeriod={(value) => change('period', value)} showHistory={showHistory} />}
    </FilterPopover> : <span className="text-xs text-slate-300" title="A lista inclui registros sem horário UTC.">Período indisponível</span>}
    <FilterPopover {...popover('zone')} label={<><Clock size={15} aria-hidden="true" />{zoneBadge}</>}
      accessibleName={'Configuração temporal, fuso exibido: ' + zoneBadge} wide>
      {renderTime}
    </FilterPopover>
    {filters.tactic && <button type="button" aria-label="Remover filtro MITRE" className="secondary-button global-filters__extra"
      onClick={() => change('tactic', undefined)}>MITRE · {tacticLabel(filters.tactic)} <X size={14} aria-hidden="true" /></button>}
    {filters.entity && <button type="button" aria-label="Remover filtro de entidade" className="secondary-button global-filters__extra"
      title={filters.entity.label} onClick={() => change('entity', undefined)}>
      <span className="truncate">Entidade · {filters.entity.label}</span> <X size={14} aria-hidden="true" />
    </button>}
    <button type="button" className="secondary-button global-filters__clear disabled:opacity-40" disabled={!count} onClick={() => setFilters(() => emptyFilters)}>
      <RotateCcw size={14} aria-hidden="true" /> Limpar filtros globais <span className="tabular-nums">{numbers.format(count)}</span>
    </button>
  </div>

  return <div className="filter-bar global-filters z-20 rounded-xl md:sticky md:top-0" role="region" aria-label="Filtros globais do caso">
    {!mobile ? controls : <>
      <button ref={drawerTrigger} type="button" className="secondary-button w-full" aria-haspopup="dialog" aria-expanded={drawerOpen}
        aria-controls={drawerId} onClick={() => setDrawerOpen(true)}><SlidersHorizontal size={16} aria-hidden="true" /> Filtros ({numbers.format(count)})</button>
      {drawerOpen && <dialog ref={drawer} id={drawerId} className="global-filter-drawer text-slate-200"
        aria-labelledby={drawerId + '-title'} onKeyDown={drawerKeys} onCancel={(event) => { event.preventDefault(); closeDrawer() }}>
        <div className="flex items-center justify-between gap-2">
          <h2 id={drawerId + '-title'} className="font-semibold text-white">Filtros globais</h2>
          <button ref={closeDrawerButton} type="button" className="secondary-button" onClick={closeDrawer}>Fechar</button>
        </div>
        {controls}
      </dialog>}
    </>}
  </div>
}
