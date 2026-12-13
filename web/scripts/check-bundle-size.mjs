#!/usr/bin/env node
/**
 * 构建后体积检查。
 *
 * 主包 = Vite manifest 中入口 chunk（isEntry）+ 它的静态 import 图（transitively），
 * 也就是首屏必然要下载并解析的 JS。懒加载 chunk（dynamicImports）不计入，
 * 否则「拆包」会被当成「变瘦」。
 *
 * 上限来自环境变量 BUNDLE_MAX_KB，缺省 800（KB，1 KB = 1024 B）。
 * 超限时打印实际体积并以退出码 1 结束，CI 作业随之失败。
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const DIST = process.env.BUNDLE_DIST_DIR ?? 'dist'
const MANIFEST_PATH = join(DIST, '.vite', 'manifest.json')
const REPORT_PATH = join(DIST, 'bundle-report.txt')
const DEFAULT_MAX_KB = 800

const rawLimit = process.env.BUNDLE_MAX_KB
const maxKb = rawLimit === undefined || rawLimit === '' ? DEFAULT_MAX_KB : Number(rawLimit)

if (!Number.isFinite(maxKb) || maxKb <= 0) {
  console.error(`::error::BUNDLE_MAX_KB 不是有效数字：${rawLimit}`)
  process.exit(2)
}

if (!existsSync(MANIFEST_PATH)) {
  console.error(`::error::找不到 ${MANIFEST_PATH}，请确认 vite.config.ts 里 build.manifest = true 且已执行 pnpm build`)
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
const keys = Object.keys(manifest)
const entryKey = keys.find((key) => manifest[key].isEntry === true)

if (entryKey === undefined) {
  console.error(`::error::manifest 中找不到 isEntry=true 的入口 chunk`)
  process.exit(2)
}

const mainGraphKeys = new Set()
const walkStaticImports = (key) => {
  if (mainGraphKeys.has(key)) return
  mainGraphKeys.add(key)
  for (const imported of manifest[key]?.imports ?? []) {
    walkStaticImports(imported)
  }
}
walkStaticImports(entryKey)

const kb = (bytes) => bytes / 1024
const fmt = (bytes) => `${kb(bytes).toFixed(1)} KB (${bytes} B)`

const fileStats = (relativeFile) => {
  const absolute = join(DIST, relativeFile)
  const bytes = statSync(absolute).size
  const gzipBytes = gzipSync(readFileSync(absolute), { level: 9 }).length
  return { relativeFile, bytes, gzipBytes }
}

const mainFiles = [...mainGraphKeys]
  .map((key) => manifest[key].file)
  .filter((file) => file.endsWith('.js'))
  .map(fileStats)
  .sort((a, b) => b.bytes - a.bytes)

const allJs = keys
  .map((key) => manifest[key].file)
  .filter((file) => file.endsWith('.js'))
  .map(fileStats)
  .sort((a, b) => b.bytes - a.bytes)

const uniqueAllJs = [...new Map(allJs.map((item) => [item.relativeFile, item])).values()]
const mainBytes = mainFiles.reduce((sum, item) => sum + item.bytes, 0)
const mainGzipBytes = mainFiles.reduce((sum, item) => sum + item.gzipBytes, 0)
const lazyFiles = uniqueAllJs.filter((item) => !mainFiles.some((main) => main.relativeFile === item.relativeFile))

const lines = []
lines.push('## 构建体积报告')
lines.push('')
lines.push(`主包判定口径：入口 \`${entryKey}\` 及其静态 import 图（不含懒加载 chunk）`)
lines.push('')
lines.push('### 主包（首屏 JS）')
lines.push('')
lines.push('| chunk | 原始体积 | gzip 后 |')
lines.push('| --- | --- | --- |')
for (const item of mainFiles) {
  lines.push(`| \`${item.relativeFile}\` | ${fmt(item.bytes)} | ${fmt(item.gzipBytes)} |`)
}
lines.push(`| **合计** | **${fmt(mainBytes)}** | **${fmt(mainGzipBytes)}** |`)
lines.push('')
lines.push('### 懒加载 chunk（不计入主包）')
lines.push('')
if (lazyFiles.length === 0) {
  lines.push('无：本工程无动态 import。')
} else {
  lines.push('| chunk | 原始体积 | gzip 后 |')
  lines.push('| --- | --- | --- |')
  for (const item of lazyFiles) {
    lines.push(`| \`${item.relativeFile}\` | ${fmt(item.bytes)} | ${fmt(item.gzipBytes)} |`)
  }
}
lines.push('')
lines.push(`阈值 BUNDLE_MAX_KB=${maxKb} KB（${maxKb * 1024} B）；实际主包 ${fmt(mainBytes)}`)
lines.push('')

const overLimit = mainBytes > maxKb * 1024
const report = lines.join('\n')
const summary = [
  '',
  `主包 ${fmt(mainBytes)} / 上限 ${maxKb} KB → ${overLimit ? 'FAIL（超限）' : 'PASS'}`,
  `主包内 chunk 数 ${mainFiles.length}；gzip 后合计 ${fmt(mainGzipBytes)}`,
  '',
].join('\n')

writeFileSync(REPORT_PATH, `${report}\n`, 'utf8')
console.log(report)
console.log(summary)

const stepSummaryFile = process.env.GITHUB_STEP_SUMMARY
if (stepSummaryFile) {
  writeFileSync(stepSummaryFile, `${report}\n${summary}\n`, { flag: 'a' })
}

if (overLimit) {
  const excess = (mainBytes - maxKb * 1024) / 1024
  console.error(
    `::error::主包 ${fmt(mainBytes)} 超过上限 ${maxKb} KB，超出 ${excess.toFixed(1)} KB。` +
      `请拆包/按需引入，或按 README 说明调整 BUNDLE_MAX_KB。`,
  )
  process.exit(1)
}

console.log(`::notice::主包 ${fmt(mainBytes)} 未超过上限 ${maxKb} KB`)
