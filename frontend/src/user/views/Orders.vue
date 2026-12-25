<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbBadge from '../../shared/components/PbBadge.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import PbSheet from '../../shared/components/PbSheet.vue'
import PbTimeline from '../../shared/components/PbTimeline.vue'
import { api } from '../../shared/api'
import { CLOSE_TYPE } from '../../shared/constants'
import { calcFee, fmtDateTime, fmtDuration, fmtHMS, fmtMoney, isActiveOrder, toDate } from '../../shared/format'
import { useUserStore } from '../stores/user'
import { useMetaStore } from '../../shared/stores/meta'

const user = useUserStore()
const meta = useMetaStore()

const FILTERS = [['ALL', '全部'], ['ACTIVE', '进行中'], ['FINISHED', '已完成'], ['CLOSED', '已关闭']]

const loading = ref(true)
const error = ref('')
const orders = ref([])
const filter = ref('ALL')
const now = ref(Date.now())
const detail = ref(null)
const detailOpen = ref(false)

let timer = null

const filtered = computed(() => {
    const list = orders.value
    switch (filter.value) {
        case 'ACTIVE': return list.filter(isActiveOrder)
        case 'FINISHED': return list.filter(o => o.status === 'FINISHED')
        case 'CLOSED': return list.filter(o => o.status === 'CLOSED')
        default: return list
    }
})

const emptyDesc = computed(() => {
    if (filter.value === 'ACTIVE') return '当前没有租借中或待归还确认的订单'
    if (filter.value === 'FINISHED') return '归还并结单后的订单会出现在这里'
    if (filter.value === 'CLOSED') return '超时未还或对账关闭的订单会出现在这里'
    return '借出充电宝后，订单会出现在这里'
})

const showGoBorrow = computed(() => orders.value.length === 0 && filter.value === 'ALL')

const detailFee = computed(() => {
    const o = detail.value
    if (!o) return null
    const original = calcFee(o.startTime, o.endTime || new Date())
    const discount = Math.max(0, Math.round((original - Number(o.amount || 0)) * 100) / 100)
    return {
        original,
        discount,
        duration: fmtDuration((toDate(o.endTime) || new Date()) - toDate(o.startTime)),
        finished: o.status === 'FINISHED' || o.status === 'CLOSED'
    }
})

const detailRows = computed(() => {
    const o = detail.value
    if (!o) return []
    return [
        ['订单号', o.orderNo, 'mono'],
        ['充电宝', o.baoId, 'mono'],
        ['用户 ID', o.userId],
        ['借出柜机', `${meta.name(o.outCabinetNo)}（${o.outCabinetNo} · ${o.outSlotNo} 号槽）`],
        ['归还柜机', o.inCabinetNo ? `${meta.name(o.inCabinetNo)}（${o.inCabinetNo} · ${o.inSlotNo} 号槽）` : '—'],
        ['开始时间', fmtDateTime(o.startTime)],
        ['结束时间', o.endTime ? fmtDateTime(o.endTime) : '—'],
        ['优惠券', o.couponRecordId ? '记录 #' + o.couponRecordId : '未使用'],
        ['关闭方式', o.closeType ? (CLOSE_TYPE[o.closeType] || o.closeType) : '—'],
        ['最后心跳', fmtDateTime(o.lastHeartbeat)]
    ]
})

function elapsed(startTime) {
    const s = toDate(startTime)
    return s ? fmtHMS(now.value - s.getTime()) : '00:00:00'
}

function liveFee(startTime) {
    return fmtMoney(calcFee(startTime, new Date(now.value)))
}

async function load() {
    loading.value = true
    error.value = ''
    try {
        const [list] = await Promise.all([api.orders(user.uid), meta.loadIndex().catch(() => null)])
        orders.value = list || []
        user.refreshActive()
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

async function openDetail(orderNo) {
    let o = orders.value.find(x => x.orderNo === orderNo)
    if (!o) {
        try {
            o = await api.order(orderNo)
        } catch (e) {
            ElMessage.error(e.message || '订单不存在')
            return
        }
    }
    detail.value = o
    detailOpen.value = true
}

onMounted(() => {
    load()
    timer = setInterval(() => { now.value = Date.now() }, 1000)
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
watch(() => user.uid, load)
</script>

<template>
    <div>
        <div class="seg-row">
            <div class="seg" id="orderSeg">
                <button v-for="f in FILTERS" :key="f[0]" type="button" :data-filter="f[0]" :class="{ on: filter === f[0] }" @click="filter = f[0]">{{ f[1] }}</button>
            </div>
        </div>

        <div id="orderList">
            <template v-if="loading">
                <div v-for="i in 3" :key="i" class="skeleton" style="height:150px;margin-bottom:10px;border-radius:6px"></div>
            </template>

            <div v-else-if="error" class="conn-error">
                <b>加载失败</b><p>{{ error }}</p>
                <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
            </div>

            <PbEmpty v-else-if="!filtered.length" icon="orders" title="暂无订单" :desc="emptyDesc">
                <router-link v-if="showGoBorrow" class="btn btn-primary btn-sm" to="/home">去借宝</router-link>
            </PbEmpty>

            <template v-else>
                <div v-for="o in filtered" :key="o.orderNo" class="order-card" :class="{ active: isActiveOrder(o) }">
                    <div class="order-top">
                        <span class="order-no">{{ o.orderNo }}</span>
                        <PbBadge type="order" :status="o.status"/>
                    </div>
                    <div class="order-route">
                        <div class="route-node">
                            <div class="rn-label"><i></i>借出柜机</div>
                            <b>{{ meta.name(o.outCabinetNo) }}</b>
                            <span>{{ o.outCabinetNo }} · {{ o.outSlotNo }} 号槽</span>
                        </div>
                        <span class="route-arrow"><PbIcon name="arrow" :size="18"/></span>
                        <div class="route-node to">
                            <div class="rn-label"><i></i>归还柜机</div>
                            <template v-if="o.status === 'RENTING'">
                                <b>待归还</b><span>尚未选择归还柜机</span>
                            </template>
                            <template v-else-if="o.status === 'WAIT_RETURN'">
                                <b>{{ meta.name(o.inCabinetNo) || o.inCabinetNo }}</b><span>已分配 {{ o.inSlotNo }} 号槽 · 等待入柜确认</span>
                            </template>
                            <template v-else-if="o.inCabinetNo">
                                <b>{{ meta.name(o.inCabinetNo) || o.inCabinetNo }}</b><span>{{ o.inSlotNo }} 号槽</span>
                            </template>
                            <template v-else>
                                <b>未入柜</b><span>{{ o.status === 'CLOSED' ? '订单已关闭' : '—' }}</span>
                            </template>
                        </div>
                    </div>

                    <div v-if="isActiveOrder(o)" class="order-live">
                        <span class="dot dot-pulse"></span>
                        <span>{{ o.status === 'RENTING' ? '租借中' : '待归还确认' }}</span>
                        <span class="live-clock">{{ elapsed(o.startTime) }}</span>
                        <span class="live-fee">预估 ¥{{ liveFee(o.startTime) }}</span>
                    </div>

                    <div class="order-meta">
                        <span>
                            {{ fmtDateTime(o.startTime) }} 借出 · 充电宝 {{ o.baoId }}
                            <template v-if="o.couponRecordId"> · <span class="tag ok" style="height:18px">券#{{ o.couponRecordId }}</span></template>
                        </span>
                        <div v-if="isActiveOrder(o)" class="om-amount"><small>预估</small>¥<span class="num">{{ liveFee(o.startTime) }}</span></div>
                        <div v-else class="om-amount"><small>¥</small><span class="num">{{ fmtMoney(o.amount) }}</span></div>
                    </div>

                    <div class="order-actions">
                        <template v-if="o.status === 'RENTING'">
                            <router-link class="btn btn-primary btn-sm" to="/return">去归还</router-link>
                            <button class="btn btn-outline btn-sm" type="button" :data-detail="o.orderNo" @click="openDetail(o.orderNo)">订单详情</button>
                        </template>
                        <template v-else-if="o.status === 'WAIT_RETURN'">
                            <router-link class="btn btn-primary btn-sm" to="/return">继续归还确认</router-link>
                            <button class="btn btn-outline btn-sm" type="button" :data-detail="o.orderNo" @click="openDetail(o.orderNo)">订单详情</button>
                        </template>
                        <template v-else>
                            <button class="btn btn-outline btn-sm" type="button" :data-detail="o.orderNo" @click="openDetail(o.orderNo)">查看详情</button>
                        </template>
                    </div>
                </div>
            </template>
        </div>

        <PbSheet v-model="detailOpen" title="订单详情">
            <template v-if="detail">
                <div v-if="detailFee && detailFee.finished" class="fee-box" style="margin-top:0;margin-bottom:12px">
                    <div class="kv"><span>租借时长</span><b>{{ detailFee.duration }}</b></div>
                    <div class="kv"><span>按时长计算</span><b>¥{{ fmtMoney(detailFee.original) }}</b></div>
                    <div v-if="detailFee.discount > 0" class="kv"><span>时长券抵扣</span><b class="cut">-¥{{ fmtMoney(detailFee.discount) }}</b></div>
                    <div class="kv total"><span>{{ detail.status === 'FINISHED' ? '实付金额' : '订单金额' }}</span><b><small>¥</small>{{ fmtMoney(detail.amount) }}</b></div>
                </div>
                <PbTimeline :order="detail"/>
                <div style="margin-top:14px">
                    <div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">{{ detail.orderNo }}</b></div>
                    <div class="kv"><span>状态</span><b><PbBadge type="order" :status="detail.status"/></b></div>
                    <div v-for="r in detailRows.slice(1)" :key="r[0]" class="kv">
                        <span>{{ r[0] }}</span><b :class="r[2] === 'mono' ? 'mono' : ''">{{ r[1] }}</b>
                    </div>
                </div>
                <div class="pb-dialog-actions">
                    <el-button size="large" @click="detailOpen = false">关闭</el-button>
                </div>
            </template>
        </PbSheet>
    </div>
</template>
