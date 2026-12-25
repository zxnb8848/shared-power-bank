import http from './http'
import { CITY_CENTER } from './constants'

const enc = encodeURIComponent

/** 用户端 + 后台 + 模拟柜机的全部接口（统一走 axios 实例） */
export const api = {
    /* ---------- 柜机 ---------- */
    nearby: (radius, includeFull = true) =>
        http.get(`/api/cabinet/nearby?lng=${CITY_CENTER.lng}&lat=${CITY_CENTER.lat}&radius=${radius}&includeFull=${includeFull}`),
    cabinet: cabinetNo => http.get('/api/cabinet/' + enc(cabinetNo)),

    /* ---------- 租借 ---------- */
    borrow: body => http.post('/api/rent/borrow', body),
    applyReturn: body => http.post('/api/rent/return', body),
    orders: userId => http.get('/api/rent/orders?userId=' + enc(userId)),
    order: orderNo => http.get('/api/rent/' + enc(orderNo)),

    /* ---------- 优惠券 ---------- */
    couponList: () => http.get('/api/coupon/list'),
    myCoupons: userId => http.get('/api/coupon/mine?userId=' + enc(userId)),
    claimCoupon: body => http.post('/api/coupon/claim', body),

    /* ---------- 模拟柜机 ---------- */
    returnCallback: body => http.post('/api/mock/cabinet/return-callback', body),
    mockHeartbeat: cabinetNo => http.post('/api/mock/cabinet/' + enc(cabinetNo) + '/heartbeat'),
    mockSlotReport: (cabinetNo, body) => http.post('/api/mock/cabinet/' + enc(cabinetNo) + '/slot-report', body),
    mockSnapshot: (cabinetNo, body) => http.post('/api/mock/cabinet/' + enc(cabinetNo) + '/snapshot', body),

    /* ---------- 运营后台 ---------- */
    adminStats: () => http.get('/api/admin/stats'),
    adminOrders: (params = {}) => http.get('/api/admin/orders', { params }),
    adminCloseOrders: () => http.post('/api/admin/close-orders'),
    adminReconcile: () => http.post('/api/admin/reconcile'),
    adminRebuildCache: () => http.post('/api/admin/cache/rebuild'),
    adminExpireCoupons: () => http.post('/api/admin/coupon/expire'),
    adminCouponCreate: body => http.post('/api/admin/coupon/create', body),
    adminCouponStatus: (couponId, status) => http.post('/api/admin/coupon/status', null, { params: { couponId, status } }),
    adminCouponReset: (couponId, stock) => http.post('/api/admin/coupon/reset', null, { params: { couponId, stock } })
}
