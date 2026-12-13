import { useMemo, useState } from 'react'
import { Button, Card, Input, Tag } from 'tdesign-react'
import {
  MOCK_MEMBERS,
  centsToYuan,
  filterMembers,
  summarize,
  type MemberTier,
} from '../lib/members'

const TIER_LABEL: Record<MemberTier, string> = {
  gold: '金卡',
  silver: '银卡',
  bronze: '普通',
}

const TIER_THEME: Record<MemberTier, 'warning' | 'primary' | 'default'> = {
  gold: 'warning',
  silver: 'primary',
  bronze: 'default',
}

export function Workbench() {
  const [keyword, setKeyword] = useState('')

  const visibleMembers = useMemo(() => filterMembers(MOCK_MEMBERS, keyword), [keyword])
  const stats = useMemo(() => summarize(visibleMembers), [visibleMembers])

  return (
    <div className="workbench">
      <div className="workbench__toolbar">
        <Input
          data-testid="member-search"
          placeholder="按企业名 / 行业 / 园区搜索"
          clearable
          value={keyword}
          onChange={(value) => setKeyword(String(value ?? ''))}
        />
        <Button theme="primary" variant="outline" onClick={() => setKeyword('')}>
          重置
        </Button>
      </div>

      <div className="workbench__stats" data-testid="member-stats">
        <span>
          会员企业 <strong>{stats.total}</strong> 家
        </span>
        <span>
          金卡 <strong>{stats.gold}</strong>
        </span>
        <span>
          银卡 <strong>{stats.silver}</strong>
        </span>
        <span>
          应收合计（元）<strong>{centsToYuan(stats.receivableCents)}</strong>
        </span>
      </div>

      <p className="workbench__note">数据为虚构样例，仅用于演示工作台页面。</p>

      <div className="workbench__cards">
        {visibleMembers.map((member) => (
          <Card key={member.id} title={member.name} bordered hoverShadow>
            <p className="workbench__meta">
              <Tag theme={TIER_THEME[member.tier]} variant="light">
                {TIER_LABEL[member.tier]}
              </Tag>
              <span>{member.industry}</span>
              <span>{member.siteName}</span>
              <span>应收（元）{centsToYuan(member.receivableCents)}</span>
            </p>
          </Card>
        ))}
      </div>

      {visibleMembers.length === 0 ? (
        <p data-testid="empty-hint">没有匹配的会员企业，换个关键词试试。</p>
      ) : null}
    </div>
  )
}
