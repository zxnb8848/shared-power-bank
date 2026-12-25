<script setup>
import { computed } from 'vue'
import { CLOSE_TYPE } from '../constants'
import { fmtDateTime, fmtMoney } from '../format'
import { useMetaStore } from '../stores/meta'

const props = defineProps({
    order: { type: Object, required: true }
})
const meta = useMetaStore()

const steps = computed(() => {
    const o = props.order
    const list = []
    list.push({ t: fmtDateTime(o.startTime), title: '借出成功', desc: `从 ${meta.name(o.outCabinetNo)} ${o.outSlotNo} 号槽取出充电宝 ${o.baoId}`, cls: 'done' })
    if (o.status === 'WAIT_RETURN') {
        list.push({ t: fmtDateTime(o.lastHeartbeat), title: '已申请归还', desc: `已分配 ${meta.name(o.inCabinetNo)} ${o.inSlotNo} 号槽，等待柜机确认入柜`, cls: 'on' })
    }
    if (o.status === 'FINISHED') {
        list.push({ t: fmtDateTime(o.endTime), title: '归还入柜', desc: `已放入 ${meta.name(o.inCabinetNo)} ${o.inSlotNo} 号槽`, cls: 'done' })
        list.push({ t: fmtDateTime(o.endTime), title: '结单完成', desc: `实付 ¥${fmtMoney(o.amount)} · ${CLOSE_TYPE[o.closeType] || o.closeType || '用户归还'}`, cls: 'done' })
    }
    if (o.status === 'CLOSED') {
        list.push({ t: fmtDateTime(o.endTime), title: '订单关闭', desc: (CLOSE_TYPE[o.closeType] || o.closeType || '系统关闭') + ' · 充电宝转为待核对' + (o.couponRecordId ? '，时长券已退回' : ''), cls: 'off' })
    }
    return list
})
</script>

<template>
    <div class="timeline">
        <div v-for="(s, i) in steps" :key="i" class="tl-item" :class="s.cls">
            <i></i>
            <div>
                <b>{{ s.title }}</b>
                <span>{{ s.t }}</span>
                <p>{{ s.desc }}</p>
            </div>
        </div>
    </div>
</template>
