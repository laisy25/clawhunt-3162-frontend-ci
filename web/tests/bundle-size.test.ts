import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAX_KB,
  buildSizeReport,
  findEntryKey,
  formatBytes,
  isOverLimit,
  resolveMaxKb,
  type Manifest,
} from '../scripts/lib/bundle-size.mjs'

/**
 * 体积门禁的口径与边界，用测试锁死：
 * - 主包只算「入口 + 静态 import 图」的 JS，懒加载 chunk 与 CSS 不计入；
 * - manifest 多个 key 指向同一文件时按文件去重，不能重复累加；
 * - 严格大于上限才失败，刚好等于上限算通过（工单原文是「超过 BUNDLE_MAX_KB 时失败」）；
 * - 单位 KB = 1024 B，比较原始字节而不是 gzip。
 */

const SIZES: Record<string, number> = {
  'assets/index-aaa.js': 1000,
  'assets/vendor-bbb.js': 2000,
  'assets/lazy-ccc.js': 4000,
  'assets/index-ddd.css': 500,
}

const statFile = (file: string) => ({
  bytes: SIZES[file] ?? 0,
  gzipBytes: Math.floor((SIZES[file] ?? 0) / 3),
})

const manifest: Manifest = {
  // 入口：静态 import 一个 vendor chunk，带一个 CSS，另有一个动态 import
  'index.html': {
    file: 'assets/index-aaa.js',
    isEntry: true,
    imports: ['src/vendor.ts'],
    css: ['assets/index-ddd.css'],
    dynamicImports: ['src/lazy.tsx'],
  },
  'src/vendor.ts': { file: 'assets/vendor-bbb.js' },
  'src/lazy.tsx': { file: 'assets/lazy-ccc.js', isDynamicEntry: true },
  // Vite 常见的重复 key：同一输出文件被 index.html 与源文件各登记一次
  'src/main.tsx': { file: 'assets/index-aaa.js' },
}

describe('主包体积口径', () => {
  it('入口 + 静态 import 图求和，且按文件去重（同一文件不重复累加）', () => {
    const result = buildSizeReport({ manifest, maxKb: 800, statFile })
    expect(result.entryKey).toBe('index.html')
    expect(result.mainFiles.map((item) => item.file)).toEqual([
      'assets/vendor-bbb.js',
      'assets/index-aaa.js',
    ])
    // 1000 + 2000；如果重复登记被算两次会变成 4000
    expect(result.mainBytes).toBe(3000)
  })

  it('懒加载 chunk 与 CSS 都不计入主包，但都要单列出来', () => {
    const result = buildSizeReport({ manifest, maxKb: 800, statFile })
    expect(result.lazyFiles.map((item) => item.file)).toEqual(['assets/lazy-ccc.js'])
    expect(result.styleFiles.map((item) => item.file)).toEqual(['assets/index-ddd.css'])
    expect(result.styleBytes).toBe(500)
    expect(result.mainBytes).toBe(3000)
    expect(result.report).toContain('### 样式与静态资源（不计入主包）')
    expect(result.report).toContain('`assets/index-ddd.css`')
    expect(result.report).toContain('| **合计** | **0.5 KB (500 B)** |')
    expect(result.summary).toContain('样式与静态资源（不计入主包）合计 0.5 KB (500 B)')
  })

  it('判定规则写进报告：等于上限算通过', () => {
    const result = buildSizeReport({ manifest, maxKb: 800, statFile })
    expect(result.report).toContain('等于上限按通过处理')
    expect(result.summary).toContain('主包 2.9 KB (3000 B) / 上限 800 KB → PASS')
  })

  it('超过上限时 overLimit=true，报告里给 FAIL 与实际体积', () => {
    const result = buildSizeReport({ manifest, maxKb: 2, statFile })
    expect(result.overLimit).toBe(true)
    expect(result.summary).toContain('FAIL（超限）')
  })

  it('入口产物不是 .js（统计不到字节）时抛错，不允许以 0 B 静默通过', () => {
    expect(() =>
      buildSizeReport({
        manifest: { 'index.html': { file: 'assets/index-aaa.mjs', isEntry: true } },
        maxKb: 800,
        statFile,
      }),
    ).toThrow(/没有 \.js 产物/)
  })

  it('找不到入口 chunk 时抛错（由命令行转成退出码 2）', () => {
    expect(() => buildSizeReport({ manifest: { 'a.js': { file: 'a.js' } }, maxKb: 800, statFile })).toThrow(
      /isEntry/,
    )
    expect(findEntryKey({ 'a.js': { file: 'a.js' } })).toBeUndefined()
  })
})

describe('阈值边界与解析', () => {
  it('严格大于才失败：1000 B 与上限 1000 B 相等时通过，多 1 B 失败', () => {
    expect(isOverLimit(1000, 1000 / 1024)).toBe(false)
    expect(isOverLimit(1001, 1000 / 1024)).toBe(true)
  })

  it('默认上限 800 KB，等于 819200 B 通过，819201 B 失败', () => {
    expect(DEFAULT_MAX_KB).toBe(800)
    expect(isOverLimit(800 * 1024, 800)).toBe(false)
    expect(isOverLimit(800 * 1024 + 1, 800)).toBe(true)
  })

  it('BUNDLE_MAX_KB 未设置/空串取默认值，非数字交给调用方报错', () => {
    expect(resolveMaxKb(undefined)).toBe(800)
    expect(resolveMaxKb('')).toBe(800)
    expect(resolveMaxKb('200')).toBe(200)
    expect(Number.isNaN(resolveMaxKb('200KB'))).toBe(true)
  })

  it('体积格式化统一按 1024 进制', () => {
    expect(formatBytes(243687)).toBe('238.0 KB (243687 B)')
    expect(formatBytes(1508414)).toBe('1473.1 KB (1508414 B)')
  })
})
