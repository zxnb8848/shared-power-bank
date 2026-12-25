import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import { api } from '../../shared/api'

/** 运维兜底动作（总览页快捷操作 / 对账页 / 券管理共用） */
export const ACTIONS = {
    close: {
        label: '超时关单',
        run: () => api.adminCloseOrders(),
        desc: r => '关闭超时订单 ' + r.closed + ' 单'
    },
    reconcile: {
        label: '快照对账',
        run: () => api.adminReconcile(),
        desc: r => '核对 ' + r.cabinets + ' 台柜机 · 自动结单 ' + r.autoHandled + ' 条 · 转人工 ' + r.manualHandled + ' 条'
    },
    rebuild: {
        label: '重建缓存',
        run: () => api.adminRebuildCache(),
        desc: r => '重建 ' + r.cabinets + ' 台柜机的 GEO 索引与 ' + r.slots + ' 个槽位缓存'
    },
    expire: {
        label: '过期券清理',
        run: () => api.adminExpireCoupons(),
        desc: r => '标记过期券 ' + r.expired + ' 张'
    }
}

export const useAdminStore = defineStore('admin', {
    state: () => ({
        stats: null,
        busy: false,
        lastResult: null,
        log: [],
        refreshKey: 0
    }),
    actions: {
        addLog(label, ok, msg) {
            this.log.unshift({ t: new Date(), label, ok, msg })
            if (this.log.length > 40) this.log.length = 40
        },
        /** 统一执行运维动作：记录最近一次结果与操作日志，并用 ElMessage 提示 */
        async execAction(label, runFn, descFn) {
            if (this.busy) return null
            this.busy = true
            try {
                const res = await runFn()
                const msg = descFn ? descFn(res) : '执行成功'
                this.lastResult = { label, ok: true, res, msg, at: new Date() }
                this.addLog(label, true, msg)
                ElMessage({ message: label + '：' + msg, type: 'success', duration: 3000 })
                return res
            } catch (e) {
                const msg = e.message || '执行失败'
                this.lastResult = { label, ok: false, res: { code: e.code, message: msg }, msg, at: new Date() }
                this.addLog(label, false, msg)
                ElMessage({ message: label + '失败：' + msg, type: 'error', duration: 3200 })
                return null
            } finally {
                this.busy = false
            }
        },
        runAction(kind) {
            const def = ACTIONS[kind]
            if (!def) return Promise.resolve(null)
            return this.execAction(def.label, def.run, def.desc)
        },
        bumpRefresh() {
            this.refreshKey++
        }
    }
})
