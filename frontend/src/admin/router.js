import { createRouter, createWebHashHistory } from 'vue-router'

/** 侧栏导航即路由表：/#/overview  /#/cabinets  /#/orders  /#/coupons  /#/reconcile  /#/mock */
export const NAV = [
    { name: 'overview', path: '/overview', meta: { title: '数据总览', sub: '订单、优惠券、对账与设备的实时概览', icon: 'chart' }, component: () => import('./views/Overview.vue') },
    { name: 'cabinets', path: '/cabinets', meta: { title: '柜机监控', sub: '10 台柜机的槽位状态、心跳与可用资源', icon: 'cabinet' }, component: () => import('./views/Cabinets.vue') },
    { name: 'orders', path: '/orders', meta: { title: '订单查询', sub: '按用户、订单号、柜机或状态查询租借记录', icon: 'orders' }, component: () => import('./views/Orders.vue') },
    { name: 'coupons', path: '/coupons', meta: { title: '优惠券管理', sub: '活动库存、领取统计与压测复位', icon: 'ticket' }, component: () => import('./views/Coupons.vue') },
    { name: 'reconcile', path: '/reconcile', meta: { title: '兜底对账', sub: '超时关单、快照对账与缓存重建', icon: 'shield' }, component: () => import('./views/Reconcile.vue') },
    { name: 'mock', path: '/mock', meta: { title: '柜机模拟', sub: '模拟心跳、槽位上报、全量快照与还宝回调', icon: 'plug' }, component: () => import('./views/Mock.vue') }
]

const routes = [
    { path: '/', redirect: '/overview' },
    ...NAV,
    { path: '/:pathMatch(.*)*', redirect: '/overview' }
]

export default createRouter({
    history: createWebHashHistory(),
    routes
})
