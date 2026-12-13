import { fetchMembers, filterMembers, formatYuan, type MemberItem } from '../../services/members'

interface MemberView extends MemberItem {
  receivableYuan: string
}

const toView = (member: MemberItem): MemberView => ({
  ...member,
  receivableYuan: formatYuan(member.receivableCents),
})

Page({
  data: {
    keyword: '',
    loading: true,
    members: [] as MemberView[],
  },

  onLoad() {
    fetchMembers().then((members) => {
      this.setData({ members: members.map(toView), loading: false })
    })
  },

  onKeywordInput(event: WxInputEvent) {
    const keyword = event.detail.value
    fetchMembers().then((members) => {
      this.setData({ keyword, members: filterMembers(members, keyword).map(toView) })
    })
  },

  onTapConnect() {
    wx.showToast({ title: '资源对接需求已记录', icon: 'none' })
  },
})
