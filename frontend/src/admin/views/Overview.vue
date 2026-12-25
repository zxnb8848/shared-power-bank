<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import PbIcon from '../../shared/components/PbIcon.vue'
import EChart from '../../shared/components/EChart.vue'
import { api } from '../../shared/api'
import { useAdminStore } from '../stores/admin'

const store = useAdminStore()

const loading = ref(true)
const error = ref('')
const s = ref(null)
const quickLoading = ref('')

const QUICK = [
    { key: 'close', label: '执行超时关单', desc: '关闭超时未还订单', cls: 'amber', icon: 'clock' },
    { key: 'reconcile', label: '执行快照对账', desc: '以柜机快照为准结单', cls: '', icon: 'shield' },
    { key: 'rebuild', label: '重建缓存', desc: 'GEO + 槽位 Hash', cls: 'blue', icon: 'refresh' },
    { key: 'expire', label: '过期券清理', desc: '标记过期的未用券', cls: 'violet', icon: 'ticket' }
]

const orderSegs = computed(() => {
    const v = s.value || {}
    return [
        { label: '租借中', value: Number(v.renting || 0), color: '#2563eb' },
        { label: '待归还确认', value: Number(v.waitReturn || 0), color: '#b26a00' },
        { label: '已完成', value: Number(v.finished || 0), color: '#2e7d32' },
        { label: '已关闭', value: Number(v.closed || 0), color: '#aaaaaa' }
    ]
})
const orderTotal = computed(() => orderSegs.value.reduce((a, b) => a + b.value, 0))
const finishRate = computed(() => orderTotal.value ? (Number(s.value.finished || 0) * 100 / orderTotal.value).toFixed(1) : '0.0')

const couponItems = computed(() => {
    const v = s.value || {}
    return [
        { label: '未使用', value: Number(v.couponUnused || 0), color: '#2e7d32' },
        { label: '锁定中', value: Number(v.couponLocked || 0), color: '#b26a00' },
        { label: '已使用', value: Number(v.couponUsed || 0), color: '#aaaaaa' }
    ]
})
const couponTotal = computed(() => couponItems.value.reduce((a, b) => a + b.value, 0))

const kpis = computed(() => {
    const v = s.value || {}
    return [
        { label: '累计订单', val: v.totalOrders, icon: 'orders', color: 'var(--blue)', soft: 'var(--blue-soft)', sub: `租借中 <b>${v.renting}</b> · 待归还 <b>${v.waitReturn}</b>` },
        { label: '已完成订单', val: v.finished, icon: 'check', color: 'var(--green)', soft: 'var(--green-soft)', sub: `完结率 <b>${finishRate.value}%</b> · 已关闭 <b>${v.closed}</b>` },
        { label: '卡单订单', val: v.stuckOrders, icon: 'alert', color: Number(v.stuckOrders) > 0 ? 'var(--red)' : 'var(--amber)', soft: 'var(--amber-soft)', sub: `卡单率 <b>${v.stuckRate}%</b> · 超过 ${v.stuckMinutes} 分钟无心跳` },
        { label: '券已领取', val: v.couponClaimed, icon: 'ticket', color: 'var(--violet)', soft: 'var(--violet-soft)', sub: `未用 <b>${v.couponUnused}</b> · 锁定 <b>${v.couponLocked}</b> · 已用 <b>${v.couponUsed}</b>` }
    ]
})

// ECharts：订单状态环形图
const orderOption = computed(() => ({
    tooltip: { trigger: 'item', formatter: '{b}：{c} 单（{d}%）' },
    title: {
        text: String(orderTotal.value),
        subtext: '订单总数',
        left: 'center',
        top: '35%',
        textStyle: { fontSize: 24, fontWeight: 700, color: '#222' },
        subtextStyle: { fontSize: 11, color: '#888' }
    },
    legend: { show: false },
    series: [{
        name: '订单状态',
        type: 'pie',
        radius: ['60%', '82%'],
        center: ['50%', '46%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: '#fff', borderWidth: 2 },
        label: { show: false },
        labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 4 },
        data: orderSegs.value.map(x => ({ name: x.label, value: x.value, itemStyle: { color: x.color } }))
    }]
}))

// ECharts：优惠券使用情况柱状图
const couponOption = computed(() => ({
    grid: { left: 36, right: 12, top: 18, bottom: 26 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
        type: 'category',
        data: couponItems.value.map(x => x.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#dcdfe4' } },
        axisLabel: { color: '#555', fontSize: 12 }
    },
    yAxis: {
        type: 'value',
        minInterval: 1,
        splitLine: { lineStyle: { color: '#f0f1f3' } },
        axisLabel: { color: '#888', fontSize: 11 }
    },
    series: [{
        name: '券张数',
        type: 'bar',
        barWidth: 30,
        data: couponItems.value.map(x => ({ value: x.value, itemStyle: { color: x.color, borderRadius: [3, 3, 0, 0] } })),
        label: { show: true, position: 'top', color: '#555', fontSize: 12 }
    }]
}))

async function load() {
    loading.value = true
    error.value = ''
    try {
        s.value = await api.adminStats()
        store.stats = s.value
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

async function quick(kind) {
    if (quickLoading.value) return
    quickLoading.value = kind
    const res = await store.runAction(kind)
    quickLoading.value = ''
    if (res) load()
}

onMounted(load)
watch(() => store.refreshKey, load)
</script>

<template>
    <div>
        <template v-if="loading && !s">
            <div class="skeleton" style="height:118px"></div>
            <div class="skeleton" style="height:260px;margin-top:14px"></div>
        </template>

        <div v-else-if="error && !s" class="conn-error" style="margin:0">
            <b>加载失败</b><p>{{ error }}</p>
            <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
        </div>

        <template v-else-if="s">
            <div class="kpi-grid">
                <div v-for="k in kpis" :key="k.label" class="kpi" :style="{ '--kpi-color': k.color, '--kpi-soft': k.soft }">
                    <div class="kpi-top"><span class="kpi-label">{{ k.label }}</span><span class="kpi-ico"><PbIcon :name="k.icon" :size="18"/></span></div>
                    <div class="kpi-val num">{{ k.val }}</div>
                    <div class="kpi-sub" v-html="k.sub"></div>
                </div>
            </div>

            <div class="two-col even">
                <div class="panel">
                    <div class="panel-head"><h3><PbIcon name="chart" :size="16"/> 订单状态分布</h3><span class="ph-sub">rent_order.status</span></div>
                    <div class="panel-body">
                        <div class="donut-wrap">
                            <EChart :option="orderOption" height="200px" style="max-width:230px"/>
                            <div class="legend">
                                <div v-for="g in orderSegs" :key="g.label" class="lg-row">
                                    <i :style="{ background: g.color }"></i><span>{{ g.label }}</span>
                                    <b class="num">{{ g.value }}</b>
                                    <em>{{ orderTotal > 0 ? (g.value * 100 / orderTotal).toFixed(1) + '%' : '0%' }}</em>
                                </div>
                            </div>
                        </div>
                        <p class="mini-note">「卡单订单」指租借中 / 待归还确认且超过 {{ s.stuckMinutes }} 分钟没有心跳的订单，可在「兜底对账」里处理。</p>
                    </div>
                </div>

                <div class="panel">
                    <div class="panel-head"><h3><PbIcon name="ticket" :size="16"/> 优惠券领取与使用</h3><span class="ph-sub">coupon_record</span></div>
                    <div class="panel-body">
                        <EChart :option="couponOption" height="180px"/>
                        <div class="coupon-sum">
                            <div v-for="i in couponItems" :key="i.label" class="cs-item">
                                <span>{{ i.label }}</span><b class="num" :style="{ color: i.color }">{{ i.value }}</b>
                            </div>
                        </div>
                        <p v-if="couponTotal === 0" class="mini-note">还没有用户领券。到用户端「优惠券」页领取一张，这里会实时更新。</p>
                        <p class="mini-note">券在借出时由 UNUSED 变为 LOCKED，结单时变为 USED；超时关单会自动退回为 UNUSED。</p>
                    </div>
                </div>
            </div>

            <div class="two-col">
                <div class="panel">
                    <div class="panel-head"><h3><PbIcon name="shield" :size="16"/> 对账与兜底</h3><span class="ph-sub">reconcile_log</span></div>
                    <div class="panel-body">
                        <div class="stat-rows">
                            <div class="srow"><span class="sr-label"><i style="background:var(--red)"></i>卡单订单（超过 {{ s.stuckMinutes }} 分钟无心跳）</span><b class="num">{{ s.stuckOrders }}</b></div>
                            <div class="srow"><span class="sr-label"><i style="background:var(--amber)"></i>卡单率</span><b class="num">{{ s.stuckRate }}%</b></div>
                            <div class="srow"><span class="sr-label"><i style="background:var(--green)"></i>对账自动结单</span><b class="num">{{ s.reconcileAuto }}</b></div>
                            <div class="srow"><span class="sr-label"><i style="background:var(--muted-2)"></i>对账转人工</span><b class="num">{{ s.reconcileManual }}</b></div>
                        </div>
                    </div>
                </div>

                <div class="panel">
                    <div class="panel-head"><h3><PbIcon name="bolt" :size="16"/> 快捷操作</h3><span class="ph-sub">运维兜底</span></div>
                    <div class="panel-body">
                        <div class="quick-grid">
                            <button v-for="q in QUICK" :key="q.key" class="quick-btn" :class="q.cls" type="button" :disabled="!!quickLoading" @click="quick(q.key)">
                                <span class="qb-ico"><PbIcon :name="quickLoading === q.key ? 'refresh' : q.icon" :size="17"/></span>
                                <span><b>{{ q.label }}</b><span>{{ quickLoading === q.key ? '执行中…' : q.desc }}</span></span>
                            </button>
                        </div>
                        <p class="mini-note">设备资源：{{ s.cabinetCount }} 台柜机 · {{ s.powerbankCount }} 个充电宝。</p>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>
