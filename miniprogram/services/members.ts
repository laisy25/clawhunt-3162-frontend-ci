export type MemberTier = 'gold' | 'silver' | 'bronze'

export interface MemberItem {
  id: string
  name: string
  industry: string
  siteName: string
  tier: MemberTier
  /** 应收账款，单位：分（业务约定：金额一律以分存整数） */
  receivableCents: number
}

/**
 * 接口桩：会员中台的「会员企业列表」接口由后续工单提供。
 * 对接点见 README「与其它工单的对接点」：拿到真实接口后只替换本函数体，
 * 页面与类型不动。当前返回虚构数据，不含任何真实企业信息。
 */
export function fetchMembers(): Promise<MemberItem[]> {
  return Promise.resolve([
    { id: 'mp-001', name: '示例智造科技', industry: '高端装备', siteName: '东湖园区', tier: 'gold', receivableCents: 1_280_000_00 },
    { id: 'mp-002', name: '示例生物医药', industry: '生物医药', siteName: '东湖园区', tier: 'gold', receivableCents: 960_000_00 },
    { id: 'mp-003', name: '示例供应链', industry: '现代物流', siteName: '临港园区', tier: 'silver', receivableCents: 480_500_00 },
    { id: 'mp-004', name: '示例新能源', industry: '新能源', siteName: '临港园区', tier: 'silver', receivableCents: 320_000_00 },
  ])
}

/** 关键词过滤（企业名 / 行业 / 园区），空关键词返回全部。 */
export function filterMembers(members: readonly MemberItem[], keyword: string): MemberItem[] {
  const needle = keyword.trim().toLowerCase()
  if (needle === '') return [...members]
  return members.filter((member) =>
    [member.name, member.industry, member.siteName].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  )
}

/** 分 → 元，仅展示层使用。 */
export function formatYuan(cents: number): string {
  return (cents / 100).toFixed(2)
}
