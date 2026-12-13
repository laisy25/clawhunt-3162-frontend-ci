#!/usr/bin/env node
/**
 * 构建后体积检查（命令行外壳）。
 *
 * 统计口径与判定规则都在 ./lib/bundle-size.mjs 里（纯函数、有单测），
 * 这里只负责：读 manifest、按文件取真实字节数与 gzip 体积、写报告、按退出码表达结论。
 *
 * 上限来自环境变量 BUNDLE_MAX_KB，缺省 800（KB，1 KB = 1024 B）。
 * 主包原始字节严格大于上限时以退出码 1 结束（等于上限算通过），CI 作业随之失败。
 *
 * 退出码：0 通过；1 超限；2 环境/产物/配置有问题（manifest 缺失、非法 JSON、BUNDLE_MAX_KB 非法）。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { buildSizeReport, formatBytes, resolveMaxKb } from './lib/bundle-size.mjs'

const DIST = process.env.BUNDLE_DIST_DIR ?? 'dist'
const MANIFEST_PATH = join(DIST, '.vite', 'manifest.json')
const REPORT_PATH = join(DIST, 'bundle-report.txt')
const rawLimit = process.env.BUNDLE_MAX_KB

const maxKb = resolveMaxKb(rawLimit)

if (!Number.isFinite(maxKb) || maxKb <= 0) {
  console.error(`::error::BUNDLE_MAX_KB 不是有效数字：${rawLimit}`)
  process.exit(2)
}

if (!existsSync(MANIFEST_PATH)) {
  console.error(
    `::error::找不到 ${MANIFEST_PATH}，请确认 vite.config.ts 里 build.manifest = true 且已执行 pnpm build`,
  )
  process.exit(2)
}

let manifest
try {
  manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
} catch (error) {
  console.error(`::error::${MANIFEST_PATH} 不是合法 JSON：${error.message}`)
  process.exit(2)
}

const statFile = (relativeFile) => {
  const absolute = join(DIST, relativeFile)
  if (!existsSync(absolute)) {
    throw new Error(`manifest 指向的产物不存在：${relativeFile}`)
  }
  const content = readFileSync(absolute)
  return { bytes: content.length, gzipBytes: gzipSync(content, { level: 9 }).length }
}

let result
try {
  result = buildSizeReport({ manifest, maxKb, statFile })
} catch (error) {
  console.error(`::error::${error.message}`)
  process.exit(2)
}

writeFileSync(REPORT_PATH, `${result.report}\n`, 'utf8')
console.log(result.report)
console.log(result.summary)

const stepSummaryFile = process.env.GITHUB_STEP_SUMMARY
if (stepSummaryFile) {
  writeFileSync(stepSummaryFile, `${result.report}\n${result.summary}\n`, { flag: 'a' })
}

if (result.overLimit) {
  const excess = (result.mainBytes - maxKb * 1024) / 1024
  console.error(
    `::error::主包 ${formatBytes(result.mainBytes)} 超过上限 ${maxKb} KB，超出 ${excess.toFixed(1)} KB。` +
      `请拆包/按需引入，或按 README 说明调整 BUNDLE_MAX_KB。`,
  )
  process.exit(1)
}

console.log(`::notice::主包 ${formatBytes(result.mainBytes)} 未超过上限 ${maxKb} KB`)
