import type { CaseFilters } from './investigation'

export const exportLevels = { executive: 'Executivo', standard: 'Padrão', complete: 'Completo' } as const
export type ExportLevel = keyof typeof exportLevels
export interface ExportOptions {
  level: ExportLevel
  scope: 'current' | 'all'
  filters: CaseFilters
  hosts: string[]
  mask: boolean
}
export interface ExportRequest {
  export: 'estimate' | 'generate'
  token: number
  options: ExportOptions
  displayZone: string
  pins: { id: string; note: string }[]
}
export type ExportCommand = ExportRequest | { export: 'cancel'; token: number }
export interface ExportStats { events: number; findings: number; bytes: number }
export type ExportStage = 'Agregando linha do tempo' | 'Montando achados' | 'Gerando apêndices' | 'Compactando'
export type ExportUpdate =
  | { export: 'estimate'; token: number; stats: ExportStats }
  | { export: 'progress'; token: number; stage: ExportStage; percent: number }
  | { export: 'result'; token: number; blob: Blob; name: string; stats: ExportStats }
  | { export: 'error'; token: number; message: string }
