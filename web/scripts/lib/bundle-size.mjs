#!/usr/bin/env node
/**
 * 体积统计的纯逻辑部分（不碰文件系统），供 check-bundle-size.mjs 与单测共用。
 *
 * 口径（与 README「体积阈值调整」一节逐字对齐）：
 * - 主包 = Vite manifest 中 isEntry 的入口 chunk + 它的静态 import 图，也就是首屏必然下载并解析的 JS；
 * - 懒加载 chunk（动态 import）不计入，否则「拆包」会被当成「变瘦」；
 * - CSS 等非 JS 资源不计入主包（渲染阻塞和 JS 解析执行的成本不是一回事），但必须单列一张表，
 *   否则样式悄悄变胖没人看得见；
 * - manifest 里多个 key 可能指向同一个输出文件（index.html 与 src/main.tsx 很常见），
 *   一律按文件路径去重后再求和，否则会重复累加、把没超限的构建判成超限；
 * - 比较的是原始字节，单位 KB = 1024 B；**严格大于**上限才失败，等于上限按通过处理。
 */

export const DEFAULT_MAX_KB = 800

/** manifest：Vite 的 build.manifest 输出（只声明本模块用到的字段）。 */
export const isJs = (file) => file.endsWith('.js')

/**
 * 解析 BUNDLE_MAX_KB：未设置或空串取默认值，非数字返回 NaN（由调用方决定如何报错）。
 * @param {string | undefined} raw
 * @returns {number}
 */
export function resolveMaxKb(raw) {
  if (raw === undefined || raw === '') return DEFAULT_MAX_KB
  return Number(raw)
}

/**
 * 判定是否超限：严格大于才失败，等于上限算通过。
 * @param {number} bytes
 * @param {number} maxKb
 * @returns {boolean}
 */
export function isOverLimit(bytes, maxKb) {
  return bytes > maxKb * 1024
}

/**
 * 找入口 chunk 的 key。
 * @param {Record<string, { file?: string, isEntry?: boolean }>} manifest
 * @returns {string | undefined}
 */
export function findEntryKey(manifest) {
  return Object.keys(manifest).find((key) => manifest[key]?.isEntry === true)
}

/**
 * 入口 + 静态 import 图的 key 集合（动态 import 不在 imports 里，自然不会进来）。
 * @param {Record<string, { imports?: string[] }>} manifest
 * @param {string} entryKey
 * @returns {Set<string>}
 */
export function mainGraphKeys(manifest, entryKey) {
  const keys = new Set()
  const walk = (key) => {
    if (keys.has(key)) return
    keys.add(key)
    for (const imported of manifest[key]?.imports ?? []) walk(imported)
  }
  walk(entryKey)
  return keys
}

/** 字节数 → 「238.0 KB (243687 B)」，统一按 1024 换算。 */
export const formatBytes = (bytes) => `${(bytes / 1024).toFixed(1)} KB (${bytes} B)`

const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0)
const bySizeDesc = (a, b) => b.bytes - a.bytes
const dedupeByFile = (items) => [...new Map(items.map((item) => [item.file, item])).values()]

/**
 * 生成体积报告。
 * @param {{
 *   manifest: Record<string, { file?: string, isEntry?: boolean, imports?: string[], css?: string[] }>,
 *   maxKb: number,
 *   statFile: (relativeFile: string) => { bytes: number, gzipBytes: number },
 * }} input
 */
export function buildSizeReport({ manifest, maxKb, statFile }) {
  const keys = Object.keys(manifest)
  const entryKey = findEntryKey(manifest)
  if (entryKey === undefined) {
    throw new Error('manifest 中找不到 isEntry=true 的入口 chunk')
  }

  const statKey = (key) => {
    const file = manifest[key]?.file ?? ''
    return { file, ...statFile(file) }
  }

  const graphKeys = mainGraphKeys(manifest, entryKey)
  const mainFiles = dedupeByFile(
    [...graphKeys].map(statKey).filter((item) => isJs(item.file)),
  ).sort(bySizeDesc)

  // 主包为空只可能是「产物名不是 .js」（例如有人把 entryFileNames 改成 [name].mjs）：
  // 这时候统计不到任何字节，若继续走判定就会以 0 B 静默通过——门禁谎报通过比失败更危险。
  if (mainFiles.length === 0) {
    throw new Error(
      `入口 chunk（${entryKey}，file=${manifest[entryKey]?.file ?? '缺失'}）里没有 .js 产物，无法统计主包体积；` +
        `请确认 vite 的 entryFileNames 仍产出 .js（本脚本只统计 .js）`,
    )
  }

  const allFiles = dedupeByFile(keys.map(statKey))
  const lazyFiles = allFiles
    .filter((item) => isJs(item.file) && !mainFiles.some((main) => main.file === item.file))
    .sort(bySizeDesc)

  // 样式与静态资源：manifest 的 css 数组 + 任何非 JS 产物，单列但不计入主包。
  const styleFiles = dedupeByFile([
    ...keys.flatMap((key) =>
      (manifest[key]?.css ?? []).map((file) => ({ file, ...statFile(file) })),
    ),
    ...allFiles.filter((item) => !isJs(item.file)),
  ]).sort(bySizeDesc)

  const mainBytes = sum(mainFiles, (item) => item.bytes)
  const mainGzipBytes = sum(mainFiles, (item) => item.gzipBytes)
  const styleBytes = sum(styleFiles, (item) => item.bytes)
  const overLimit = isOverLimit(mainBytes, maxKb)
  const ratio = maxKb * 1024 === 0 ? '0' : ((mainBytes / (maxKb * 1024)) * 100).toFixed(1)

  const lines = []
  lines.push('## 构建体积报告')
  lines.push('')
  lines.push(`主包判定口径：入口 \`${entryKey}\` 及其静态 import 图（不含懒加载 chunk）`)
  lines.push(
    `判定规则：主包原始字节 **>** \`BUNDLE_MAX_KB × 1024\` 才失败；等于上限按通过处理。单位 KB = 1024 B。`,
  )
  lines.push('')
  lines.push('### 主包（首屏 JS）')
  lines.push('')
  lines.push('| chunk | 原始体积 | gzip 后 |')
  lines.push('| --- | --- | --- |')
  for (const item of mainFiles) {
    lines.push(`| \`${item.file}\` | ${formatBytes(item.bytes)} | ${formatBytes(item.gzipBytes)} |`)
  }
  lines.push(`| **合计** | **${formatBytes(mainBytes)}** | **${formatBytes(mainGzipBytes)}** |`)
  lines.push('')
  lines.push('### 懒加载 chunk（不计入主包）')
  lines.push('')
  if (lazyFiles.length === 0) {
    lines.push('无：本工程无动态 import。')
  } else {
    lines.push('| chunk | 原始体积 | gzip 后 |')
    lines.push('| --- | --- | --- |')
    for (const item of lazyFiles) {
      lines.push(`| \`${item.file}\` | ${formatBytes(item.bytes)} | ${formatBytes(item.gzipBytes)} |`)
    }
  }
  lines.push('')
  lines.push('### 样式与静态资源（不计入主包）')
  lines.push('')
  if (styleFiles.length === 0) {
    lines.push('无：本工程没有产出 CSS 或其它静态资源。')
  } else {
    lines.push('| 资源 | 原始体积 |')
    lines.push('| --- | --- |')
    for (const item of styleFiles) {
      lines.push(`| \`${item.file}\` | ${formatBytes(item.bytes)} |`)
    }
    lines.push(`| **合计** | **${formatBytes(styleBytes)}** |`)
  }
  lines.push('')
  lines.push(`阈值 BUNDLE_MAX_KB=${maxKb} KB（${maxKb * 1024} B）；实际主包 ${formatBytes(mainBytes)}（占阈值 ${ratio}%）`)
  lines.push('')

  const summary = [
    '',
    `主包 ${formatBytes(mainBytes)} / 上限 ${maxKb} KB → ${overLimit ? 'FAIL（超限）' : 'PASS'}`,
    `主包内 chunk 数 ${mainFiles.length}；gzip 后合计 ${formatBytes(mainGzipBytes)}`,
    `样式与静态资源（不计入主包）合计 ${formatBytes(styleBytes)}`,
    '',
  ].join('\n')

  return {
    entryKey,
    mainFiles,
    lazyFiles,
    styleFiles,
    mainBytes,
    mainGzipBytes,
    styleBytes,
    overLimit,
    report: lines.join('\n'),
    summary,
  }
}
