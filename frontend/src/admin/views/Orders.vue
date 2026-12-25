<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbBadge from '../../shared/components/PbBadge.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import PbTimeline from '../../shared/components/PbTimeline.vue'
import { api } from '../../shared/api'
import { CLOSE_TYPE } from '../../shared/constants'
import { calcFee, fmtDateTime, fmtDuration, fmtMoney, isActiveOrder, toDate } from '../../shared/format'
import { useMetaStore } from '../../shared/stores/meta'
import { useAdminStore } from '../stores/admin'

const meta = useMetaStore()
const store = useAdminStore()

const FILTERS = [['ALL', '全部'], ['ACTIVE', '进行中'], ['FINISHED', '已完成'], ['CLOSED', '已关闭']]
const PRESETS = [['', '全部'], ['1001', '1001'], ['2001', '2001'], ['3001', '3001'], ['4001', '4001']]

const userId = ref('')
const keyword = ref('')
const filter = ref('ALL')
const orders = ref([])
const loading = ref(true)
const error = ref('')
const searched = ref(false)
const detailOpen = ref(false)
const detail = ref(null)

const emptyDesc = computed(() => {
    const scope = (userId.value ? '用户 ' + userId.value : '全部用户') + (keyword.value ? ' · 关键字「' + keyword.value + '」' : '')
    return '查询范围：' + scope + '，可以换个条件再试'
})

const detailFee = computed(() => {
    const o = detail.value
    if (!o) return null
    const original = calcFee(o.startTime, o.endTime || new Date())
    const paid = Number(o.amount || 0)
    return {
        original,
        discount: Math.max(0, Math.round((original - paid) * 100) / 100),
        duration: fmtDuration((toDate(o.endTime) || new Date()) - toDate(o.startTime)),
        finished: o.status === 'FINISHED' || o.status === 'CLOSED'
    }
})

const detailRows = computed(() => {
    const o = detail.value
    if (!o) return []
    return [
        ['订单号', o.orderNo, 'mono'],
        ['用户 ID', o.userId],
        ['充电宝', o.baoId, 'mono'],
        ['借出柜机', `${meta.name(o.outCabinetNo)}（${o.outCabinetNo} · ${o.outSlotNo} 号槽）`],
        ['归还柜机', o.inCabinetNo ? `${meta.name(o.inCabinetNo)}（${o.inCabinetNo} · ${o.inSlotNo} 号槽）` : '—'],
        ['开始时间', fmtDateTime(o.startTime)],
        ['结束时间', o.endTime ? fmtDateTime(o.endTime) : '—'],
        ['优惠券记录', o.couponRecordId ? '#' + o.couponRecordId : '未使用'],
        ['关闭方式', o.closeType ? (CLOSE_TYPE[o.closeType] || o.closeType) : '—'],
        ['最后心跳', fmtDateTime(o.lastHeartbeat)]
    ]
})

async function load() {
    loading.value = true
    error.value = ''
    try {
        const params = { limit: 100 }
        if (userId.value) params.userId = userId.value
        if (keyword.value) params.keyword = keyword.value
        if (filter.value !== 'ALL') params.status = filter.value
        const [list] = await Promise.all([api.adminOrders(params), meta.loadIndex().catch(() => null)])
        orders.value = list || []
        searched.value = true
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

function doSearch() {
    userId.value = String(userId.value || '').replace(/\D/g, '')
    keyword.value = String(keyword.value || '').trim()
    load()
}

function pickPreset(p) {
    userId.value = p
    doSearch()
}

function openDetail(o) {
    detail.value = o
    detailOpen.value = true
}

function amountText(o) {
    return isActiveOrder(o) ? '预估 ¥' + fmtMoney(calcFee(o.startTime, new Date())) : '¥' + fmtMoney(o.amount)
}

onMounted(load)
watch(() => store.refreshKey, load)
</script>

<template>
    <div>
        <div class="toolbar">
            <div class="search-box">
                <input id="orderUserInput" v-model="userId" class="input num" inputmode="numeric" placeholder="用户 ID（可空）" @keyup.enter="doSearch">
                <input id="orderKeywordInput" v-model="keyword" class="input wide" autocomplete="off" placeholder="订单号 / 柜机编号 / 充电宝 ID" @keyup.enter="doSearch">
                <el-button id="btnOrderSearch" type="primary" size="small" @click="doSearch"><PbIcon name="search" :size="14"/> 查询</el-button>
            </div>
            <div class="preset-row">
                用户：
                <button v-for="p in PRESETS" :key="p[0]" class="chip" :class="{ on: userId === p[0] }" type="button" :data-uid="p[0]" @click="pickPreset(p[0])">{{ p[1] }}</button>
            </div>
            <div class="spacer"></div>
            <div class="seg">
                <button v-for="f in FILTERS" :key="f[0]" type="button" :data-filter="f[0]" :class="{ on: filter === f[0] }" @click="filter = f[0]; load()">{{ f[1] }}</button>
            </div>
        </div>

        <div class="hint-line">
            <PbIcon name="info" :size="15"/>
            <span>调用 <b class="mono">GET /api/admin/orders</b> 查询，最多返回最近 100 条；用户 ID 留空表示全部用户，关键字匹配订单号、柜机编号，纯数字时同时匹配充电宝 ID；状态筛选由后端完成。</span>
        </div>

        <div id="ordersTableWrap">
            <div v-if="error" class="conn-error" style="margin:0">
                <b>查询失败</b><p>{{ error }}</p>
                <button class="btn btn-primary btn-sm" type="button" @click="load">重试</button>
            </div>
            <el-table v-else v-loading="loading" :data="orders" size="small" border stripe style="width:100%">
                <el-table-column label="订单号" min-width="180">
                    <template #default="{ row }"><span class="mono" style="font-size:12px">{{ row.orderNo }}</span></template>
                </el-table-column>
                <el-table-column label="用户" width="72" align="center">
                    <template #default="{ row }"><span class="num">{{ row.userId }}</span></template>
                </el-table-column>
                <el-table-column label="充电宝" width="80">
                    <template #default="{ row }"><span class="mono">{{ row.baoId }}</span></template>
                </el-table-column>
                <el-table-column label="借出" min-width="170">
                    <template #default="{ row }">
                        {{ row.outCabinetNo }} · {{ row.outSlotNo }} 号槽
                        <span class="cell-sub">{{ meta.name(row.outCabinetNo) }}</span>
                    </template>
                </el-table-column>
                <el-table-column label="归还" min-width="170">
                    <template #default="{ row }">
                        <template v-if="row.inCabinetNo">
                            {{ row.inCabinetNo }} · {{ row.inSlotNo }} 号槽
                            <span class="cell-sub">{{ meta.name(row.inCabinetNo) }}</span>
                        </template>
                        <template v-else>—</template>
                    </template>
                </el-table-column>
                <el-table-column label="状态" width="104" align="center">
                    <template #default="{ row }"><PbBadge type="order" :status="row.status"/></template>
                </el-table-column>
                <el-table-column label="金额" width="112" align="right">
                    <template #default="{ row }"><span class="num">{{ amountText(row) }}</span></template>
                </el-table-column>
                <el-table-column label="借出时间" width="140">
                    <template #default="{ row }">{{ fmtDateTime(row.startTime) }}</template>
                </el-table-column>
                <el-table-column label="" width="72" align="center" fixed="right">
                    <template #default="{ row }">
                        <button class="btn btn-outline btn-sm" type="button" :data-order="row.orderNo" @click="openDetail(row)">详情</button>
                    </template>
                </el-table-column>
                <template #empty>
                    <PbEmpty v-if="searched && !loading" icon="orders" title="没有符合条件的订单" :desc="emptyDesc"/>
                    <div v-else style="height:60px"></div>
                </template>
            </el-table>
        </div>

        <el-dialog v-model="detailOpen" title="订单详情" width="660px" append-to-body destroy-on-close>
            <template v-if="detail && detailFee">
                <div v-if="detailFee.finished" class="fee-box" style="margin-top:0;margin-bottom:14px">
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
        </el-dialog>
    </div>
</template>
