import { createRouter, createWebHashHistory } from 'vue-router'

// 用户端 H5 路由（hash 模式）：#/home  #/cabinet/{no}  #/orders  #/return  #/coupons  #/me
const routes = [
    { path: '/', redirect: '/home' },
    { path: '/home', name: 'home', component: () => import('./views/Home.vue') },
    { path: '/cabinet/:no', name: 'cabinet', component: () => import('./views/Cabinet.vue'), meta: { sub: true, title: '柜机详情', subtitle: '选择槽位 · 弹出充电宝' } },
    { path: '/orders', name: 'orders', component: () => import('./views/Orders.vue') },
    { path: '/return', name: 'return', component: () => import('./views/Return.vue'), meta: { sub: true, title: '归还充电宝', subtitle: '选择柜机 · 放入充电宝 · 自动结算' } },
    { path: '/coupons', name: 'coupons', component: () => import('./views/Coupons.vue') },
    { path: '/me', name: 'me', component: () => import('./views/Me.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/home' }
]

export default createRouter({
    history: createWebHashHistory(),
    routes,
    scrollBehavior: () => ({ top: 0 })
})
