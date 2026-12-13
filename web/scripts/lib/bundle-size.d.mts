// 供 TypeScript 单元测试消费的声明文件（实现是 bundle-size.mjs）。
export interface ManifestChunk {
  file?: string
  isEntry?: boolean
  isDynamicEntry?: boolean
  imports?: string[]
  dynamicImports?: string[]
  css?: string[]
}

export type Manifest = Record<string, ManifestChunk>

export interface SizeEntry {
  file: string
  bytes: number
  gzipBytes: number
}

export interface SizeReport {
  entryKey: string
  mainFiles: SizeEntry[]
  lazyFiles: SizeEntry[]
  styleFiles: SizeEntry[]
  mainBytes: number
  mainGzipBytes: number
  styleBytes: number
  overLimit: boolean
  report: string
  summary: string
}

export declare const DEFAULT_MAX_KB: number

export declare function resolveMaxKb(raw: string | undefined): number
export declare function isOverLimit(bytes: number, maxKb: number): boolean
export declare function findEntryKey(manifest: Manifest): string | undefined
export declare function mainGraphKeys(manifest: Manifest, entryKey: string): Set<string>
export declare function formatBytes(bytes: number): string

export declare function buildSizeReport(input: {
  manifest: Manifest
  maxKb: number
  statFile: (relativeFile: string) => { bytes: number; gzipBytes: number }
}): SizeReport
