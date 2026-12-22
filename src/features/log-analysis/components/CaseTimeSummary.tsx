import { displayTimeZone } from '../model/temporal'
import { formatTime, numbers } from './report-format'
import type { ReportTime } from './temporal-storage'
import { timeZoneLabel } from './TimeZoneSelector'

export function CaseTimeSummary({ time, onReconfigure, compact = false }: { time: ReportTime; onReconfigure?: () => void; compact?: boolean }) {
  const { profile, configuration, preview, revisions, saved } = time
  const origin = configuration.application === 'all' ? configuration.origin : ''
  const display = displayTimeZone(configuration.display)
  const content = <>
    {!profile.local && <p className={compact ? 'mb-3 text-xs text-slate-300' : 'mt-3 text-sm text-slate-300'}>
      {profile.absolute
        ? 'Os horários válidos já identificam um instante. Você pode escolher outro fuso de exibição sem alterar o horário do evento.'
        : 'O arquivo não tem uma data e hora completas que possam ser interpretadas. Confira os registros sem horário abaixo.'}
    </p>}
    <dl className={compact ? 'grid gap-2 text-xs' : 'mt-3 grid gap-3 text-sm sm:grid-cols-2'}>
      <div><dt className="text-slate-300">Fuso horário de origem</dt>
        <dd className="text-white">{!profile.local ? 'Instantes existentes preservados' : origin ? timeZoneLabel(origin) + ' · ' + origin : 'Definido individualmente por fonte'}</dd></div>
      <div><dt className="text-slate-300">Fuso horário de exibição</dt>
        <dd className="text-white">{display === 'source' ? 'Origem de cada evento · UTC nos agregados' : display}</dd></div>
      <div><dt className="text-slate-300">Registros com instante UTC</dt>
        <dd className="text-white">{numbers.format(profile.absolute + preview.resolved)} · {numbers.format(preview.resolved)} convertidos com fuso informado</dd></div>
      <div><dt className="text-slate-300">Origem da configuração</dt>
        <dd className="text-white">{profile.local ? 'Definida pelo usuário para registros sem fuso'
          : profile.absolute ? 'Fuso explícito ou época reconhecida no arquivo' : 'Sem horários válidos'}</dd></div>
    </dl>
    <p className={compact ? 'mt-2 text-xs text-emerald-200' : 'mt-3 text-sm text-emerald-200'}>Normalização concluída.</p>
    {(profile.invalid + profile.missing + profile.incomplete > 0 || preview.ambiguous + preview.nonexistent > 0) && (
      <p className={compact ? 'mt-2 text-xs text-amber-200' : 'mt-2 text-sm text-amber-200'}>
        {numbers.format(profile.invalid)} inválidos · {numbers.format(profile.incomplete)} incompletos · {numbers.format(profile.missing)} sem timestamp
        {' · '}{numbers.format(preview.ambiguous)} ambíguos · {numbers.format(preview.nonexistent)} inexistentes.
      </p>
    )}
    {profile.local > 0 && configuration.application === 'sources' && <details className={compact ? 'mt-2 text-xs' : 'mt-2 text-sm'}>
      <summary className="cursor-pointer text-teal-200">Fusos aplicados por fonte</summary>
      <ul className="mt-2 max-h-40 space-y-1 overflow-auto text-slate-200">
        {profile.sources.map((source) => <li key={source.id} className="[overflow-wrap:anywhere]">
          {source.name} · {source.host} · {configuration.zones[source.id]}
        </li>)}
      </ul>
    </details>}
    {revisions.length > 0 && <details className={compact ? 'mt-2 text-xs' : 'mt-2 text-sm'}>
      <summary className="cursor-pointer text-teal-200">Histórico da configuração temporal</summary>
      <ol className="mt-2 max-h-40 space-y-2 overflow-auto text-slate-200">
        {revisions.map(({ at, change, configuration }, index) => <li key={index}>
          {formatTime(at)} · {change === 'import' ? 'Importação' : change === 'origin' ? 'Reprocessamento da origem' : 'Atualização da exibição'}
          <p className="text-xs text-slate-300">
            {configuration.origin && configuration.application === 'all' ? configuration.origin + ' · ' : ''}
            Exibição {displayTimeZone(configuration.display) === 'source' ? 'por evento' : displayTimeZone(configuration.display)}
          </p>
        </li>)}
      </ol>
    </details>}
    {!saved && <p role="status" className={compact ? 'mt-2 text-xs text-amber-200' : 'mt-2 text-sm text-amber-200'}>O armazenamento local está indisponível. A configuração vale nesta sessão.</p>}
    {onReconfigure && <button type="button" className={compact ? 'secondary-button mt-3 w-full' : 'secondary-button mt-3'} onClick={onReconfigure}>Reconfigurar interpretação temporal</button>}
  </>
  if (compact) return <div className="border-t border-slate-700 pt-3">{content}</div>
  return <section className="import-card rounded-2xl p-4 sm:p-6" aria-labelledby="case-time-title">
    <h2 id="case-time-title" className="text-lg font-semibold text-white">Configuração temporal</h2>
    {content}
  </section>
}
