import { defineStore } from 'pinia'

/** 用户端弹层状态（切换用户底部抽屉在 App.vue 中统一挂载） */
export const useUiStore = defineStore('ui', {
    state: () => ({
        sheetUser: false
    })
})
