import { defineStore } from 'pinia'
import { api } from '../api'

/** 柜机编号 → 柜机信息（名称、坐标）的全局索引，用户端与后台共用 */
export const useMetaStore = defineStore('meta', {
    state: () => ({ index: {}, loaded: false }),
    actions: {
        async loadIndex(force = false) {
            if (this.loaded && !force) return this.index
            const list = await api.nearby(50000, true)
            const map = {}
            ;(list || []).forEach(c => { map[c.cabinetNo] = c })
            this.index = map
            this.loaded = true
            return map
        },
        name(no) {
            if (!no) return '—'
            return this.index[no] ? this.index[no].name : no
        }
    }
})
