/* 与后端 powerbank.fee 配置保持一致（application.yml） */
export const FEE = { baseAmount: 2, baseMinutes: 30, stepAmount: 1.5, stepMinutes: 30, maxAmount: 20 }

export const CITY_CENTER = { lng: 116.4612, lat: 39.9085, name: '北京 · 国贸' }

export const ORDER_STATUS = {
    RENTING: { label: '租借中', cls: 'badge-blue' },
    WAIT_RETURN: { label: '待归还确认', cls: 'badge-amber' },
    FINISHED: { label: '已完成', cls: 'badge-green' },
    CLOSED: { label: '已关闭', cls: 'badge-gray' }
}

export const CLOSE_TYPE = { USER: '用户归还', AUTO: '超时关单', RECON: '对账结单', MANUAL: '人工处理' }

export const COUPON_STATUS = {
    UNUSED: { label: '可使用', cls: 'badge-green' },
    LOCKED: { label: '租借中锁定', cls: 'badge-amber' },
    USED: { label: '已使用', cls: 'badge-gray' },
    EXPIRED: { label: '已过期', cls: 'badge-gray' }
}

export const PB_STATUS = { 0: '在柜', 1: '借出中', 2: '待核对' }

export const USER_TABS = [
    { key: 'home', to: '/home', label: '首页', icon: 'home' },
    { key: 'orders', to: '/orders', label: '订单', icon: 'orders' },
    { key: 'coupons', to: '/coupons', label: '优惠券', icon: 'ticket' },
    { key: 'me', to: '/me', label: '我的', icon: 'user' }
]
