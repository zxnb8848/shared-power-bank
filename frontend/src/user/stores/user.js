import { defineStore } from 'pinia'
import { api } from '../../shared/api'
import { isActiveOrder } from '../../shared/format'

const UID_KEY = 'pb.uid'
const FAV_KEY = 'pb.favs'

function readUid() {
    const v = localStorage.getItem(UID_KEY)
    return /^\d+$/.test(v || '') ? v : '2001'
}

function readFavs() {
    try {
        const arr = JSON.parse(localStorage.getItem(FAV_KEY) || '[]')
        return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : []
    } catch (e) {
        return []
    }
}

/** 用户端全局状态：身份（pb.uid）、收藏柜机（pb.favs）、进行中订单 */
export const useUserStore = defineStore('user', {
    state: () => ({
        uid: readUid(),
        favs: readFavs(),
        activeOrder: null
    }),
    actions: {
        switchUser(raw) {
            const clean = String(raw || '').replace(/\D/g, '')
            if (!clean) return false
            localStorage.setItem(UID_KEY, clean)
            this.uid = clean
            this.activeOrder = null
            return true
        },
        isFav(cabinetNo) {
            return this.favs.includes(cabinetNo)
        },
        /** 返回 true 表示本次是“收藏”，false 表示“取消收藏” */
        toggleFav(cabinetNo) {
            const i = this.favs.indexOf(cabinetNo)
            if (i >= 0) this.favs.splice(i, 1)
            else this.favs.push(cabinetNo)
            try {
                localStorage.setItem(FAV_KEY, JSON.stringify(this.favs))
            } catch (e) {
                /* 本地存储不可用时只影响本次会话 */
            }
            return i < 0
        },
        async refreshActive() {
            try {
                const list = await api.orders(this.uid)
                this.activeOrder = (list || []).find(isActiveOrder) || null
            } catch (e) {
                /* 进行中订单提示属于增强信息，失败时静默 */
            }
            return this.activeOrder
        }
    }
})
