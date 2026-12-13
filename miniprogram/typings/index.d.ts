/// <reference types="miniprogram-api-typings" />

interface IAppOption {
  globalData: {
    /** 冷启动时间戳（毫秒），仅用于示例页展示 */
    launchedAt: number
  }
}

/** 小程序 input 事件的 detail 形状（不依赖 typings 内部类型名） */
interface WxInputEvent {
  detail: {
    value: string
  }
}
