import { describe, expect, it } from 'vitest'
import { MOCK_MEMBERS, centsToYuan, filterMembers, summarize } from '../src/lib/members'

describe('member workbench business rules', () => {
  it('金额以整数分存储，只在展示层换算成元', () => {
    expect(MOCK_MEMBERS.every((m) => Number.isInteger(m.receivableCents))).toBe(true)
    expect(centsToYuan(1_280_000_00)).toBe('1280000.00')
    expect(centsToYuan(56_800_00)).toBe('56800.00')
    expect(centsToYuan(0)).toBe('0.00')
  })

  it('关键词对名称、行业、园区生效且大小写不敏感', () => {
    expect(filterMembers(MOCK_MEMBERS, '临港').map((m) => m.id)).toEqual(['m-003', 'm-004'])
    expect(filterMembers(MOCK_MEMBERS, '生物医药').map((m) => m.id)).toEqual(['m-002'])
    expect(filterMembers(MOCK_MEMBERS, '  新能源  ').map((m) => m.id)).toEqual(['m-004'])
  })

  it('空关键词返回全部，且不共享可变引用', () => {
    const all = filterMembers(MOCK_MEMBERS, '   ')
    expect(all).toHaveLength(MOCK_MEMBERS.length)
    expect(all).not.toBe(MOCK_MEMBERS)
  })

  it('汇总按卡等级计数，应收合计用分相加', () => {
    expect(summarize(MOCK_MEMBERS)).toEqual({
      total: 5,
      gold: 2,
      silver: 2,
      bronze: 1,
      receivableCents: 1_280_000_00 + 960_000_00 + 480_500_00 + 320_000_00 + 56_800_00,
    })
  })

  it('无匹配时汇总为零而不是抛错', () => {
    expect(summarize(filterMembers(MOCK_MEMBERS, '不存在的关键词'))).toEqual({
      total: 0,
      gold: 0,
      silver: 0,
      bronze: 0,
      receivableCents: 0,
    })
  })
})
