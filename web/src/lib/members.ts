export type MemberTier = 'gold' | 'silver' | 'bronze'

export interface MemberEnterprise {
  id: string
  name: string
  industry: string
  tier: MemberTier
  siteName: string
  /** 应收账款，单位：分（业务约定：金额一律以分存整数） */
  receivableCents: number
}

/** 虚构测试数据，不含任何真实企业或个人身份信息。 */
export const MOCK_MEMBERS: readonly MemberEnterprise[] = [
  { id: 'm-001', name: '示例智造科技', industry: '高端装备', tier: 'gold', siteName: '东湖园区', receivableCents: 1_280_000_00 },
  { id: 'm-002', name: '示例生物医药', industry: '生物医药', tier: 'gold', siteName: '东湖园区', receivableCents: 960_000_00 },
  { id: 'm-003', name: '示例供应链', industry: '现代物流', tier: 'silver', siteName: '临港园区', receivableCents: 480_500_00 },
  { id: 'm-004', name: '示例新能源', industry: '新能源', tier: 'silver', siteName: '临港园区', receivableCents: 320_000_00 },
  { id: 'm-005', name: '示例文创设计', industry: '文化创意', tier: 'bronze', siteName: '东湖园区', receivableCents: 56_800_00 },
]

export interface MemberStats {
  total: number
  gold: number
  silver: number
  bronze: number
  receivableCents: number
}

/** 按关键词过滤（企业名/行业/园区，大小写不敏感，空关键词返回全部）。 */
export function filterMembers(
  members: readonly MemberEnterprise[],
  keyword: string,
): MemberEnterprise[] {
  const needle = keyword.trim().toLowerCase()
  if (needle === '') return [...members]
  return members.filter((member) =>
    [member.name, member.industry, member.siteName].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  )
}

export function summarize(members: readonly MemberEnterprise[]): MemberStats {
  const stats: MemberStats = { total: members.length, gold: 0, silver: 0, bronze: 0, receivableCents: 0 }
  for (const member of members) {
    stats[member.tier] += 1
    stats.receivableCents += member.receivableCents
  }
  return stats
}

/** 分 → 元，保留两位小数（只在展示层做除法，存储与计算始终用整数分）。 */
export function centsToYuan(cents: number): string {
  return (cents / 100).toFixed(2)
}
