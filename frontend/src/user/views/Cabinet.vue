<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbSheet from '../../shared/components/PbSheet.vue'
import { api } from '../../shared/api'
import { CITY_CENTER, FEE } from '../../shared/constants'
import { distanceM, fmtDistance, fmtDateTime, fmtMoney, fmtTime, toDate, timeAgo, isOnline, isActiveOrder, couponAmt } from '../../shared/format'
import { useUserStore } from '../stores/user'

const route = useRoute()
const router = useRouter()
const user = useUserStore()

const loading = ref(true)
const error = ref('')
const detail = ref(null)
const mine = ref([])
const coupons = ref([])
const activeOrder = ref(null)
const selectedSlot = ref(null)
const selectedCoupon = ref(null)
const busy = ref(false)
const success = ref(null)
const successOpen = ref(false)

const occupiedSlots = computed(() => (detail.value ? detail.value.slots.filter(s => !s.empty) : []))
const occupied = computed(() => occupiedSlots.value.length)
const dist = computed(() => detail.value ? distanceM(CITY_CENTER.lng, CITY_CENTER.lat, Number(detail.value.lng), Number(detail.value.lat)) : 0)
const online = computed(() => detail.value ? isOnline(detail.value.lastHeartbeat) : false)
const usableCoupons = computed(() => {
    const now = new Date()
    return mine.value.filter(r => r.status === 'UNUSED' && (!r.expireAt || toDate(r.expireAt) > now))
})
const couponName = id => {
    const c = coupons.value.find(x => String(x.id) === String(id))
    return c ? c.name : '时长券'
}
const couponAmtOf = id => {
    const c = coupons.value.find(x => String(x.id) === String(id))
    return c ? couponAmt(c) : '2'
}
const selectedSlotObj = computed(() => detail.value ? detail.value.slots.find(s => s.slotNo === selectedSlot.value) : null)
const canBorrow = computed(() => !!selectedSlotObj.value && !activeOrder.value && !busy.value)

async function load() {
    loading.value = true
    error.value = ''
    try {
        const cabinetNo = route.params.no
        const [d, m, o, c] = await Promise.all([
            api.cabinet(cabinetNo),
            api.myCoupons(user.uid).catch(() => []),
            api.orders(user.uid).catch(() => []),
            api.couponList().catch(() => [])
        ])
        detail.value = d
        mine.value = m || []
        coupons.value = c || []
        activeOrder.value = (o || []).find(isActiveOrder) || null
        selectedSlot.value = null
        selectedCoupon.value = null
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

function selectSlot(s) {
    if (s.empty) return
    if (activeOrder.value) {
        ElMessage.warning('有进行中的订单，请先归还')
        return
    }
    selectedSlot.value = s.slotNo
}

async function doBorrow() {
    if (!canBorrow.value) return
    busy.value = true
    try {
        const order = await api.borrow({
            userId: Number(user.uid),
            cabinetNo: detail.value.cabinetNo,
            slotNo: selectedSlot.value,
            couponRecordId: selectedCoupon.value
        })
        success.value = order
        successOpen.value = true
        user.refreshActive()
    } catch (e) {
        ElMessage.error(e.message || '借出失败')
        if (/槽位|状态已变更|未完成|不可用|没有可借/.test(e.message || '')) load()
    } finally {
        busy.value = false
    }
}

function goOrders() {
    successOpen.value = false
    router.push('/orders')
}

function continueBrowse() {
    successOpen.value = false
    load()
}

onMounted(load)
</script>

<template>
    <div>
        <template v-if="loading">
            <div class="skeleton" style="height:164px;border-radius:22px"></div>
            <div class="skeleton" style="height:250px;margin-top:12px"></div>
        </template>

        <div v-else-if="error" class="conn-error">
            <b>加载失败</b><p>{{ error }}</p>
            <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
        </div>

        <template v-else-if="detail">
            <div class="detail-hero">
                <div class="dh-top">
                    <div>
                        <h2>{{ detail.name }}</h2>
                        <div class="dh-sub">{{ detail.cabinetNo }} · 距你 {{ fmtDistance(dist) }} · 坐标 {{ Number(detail.lng).toFixed(4) }}, {{ Number(detail.lat).toFixed(4) }}</div>
                    </div>
                    <span class="dh-online" :class="{ off: !online }">
                        <i class="dot" :class="{ 'dot-pulse': online }"></i>{{ online ? '在线' : '心跳 ' + timeAgo(detail.lastHeartbeat) }}
                    </span>
                </div>
                <div class="dh-stats">
                    <div class="dh-stat"><b class="num">{{ occupied }}</b><span>可借充电宝</span></div>
                    <div class="dh-stat"><b class="num">{{ detail.emptySlots }}</b><span>可还空槽</span></div>
                    <div class="dh-stat"><b class="num">{{ detail.slotTotal }}</b><span>槽位总数</span></div>
                </div>
            </div>

            <div v-if="activeOrder" class="notice">
                <PbIcon name="alert" :size="16"/>
                <span style="flex:1">你有进行中的订单，归还后才能再次借出</span>
                <router-link to="/return">去归还 →</router-link>
            </div>

            <div class="card slot-card">
                <div class="slot-head">
                    <h3>选择槽位</h3>
                    <div class="slot-legend"><span><i></i>有宝可借</span><span><i class="void"></i>空槽</span></div>
                </div>
                <div v-if="occupied > 0" class="slot-grid">
                    <template v-for="s in detail.slots" :key="s.slotNo">
                        <div v-if="s.empty" class="slot empty" aria-disabled="true">
                            <span class="slot-bat"><PbIcon name="battery" :size="18"/></span>
                            <span class="slot-no">{{ s.slotNo }} 号槽</span><span class="slot-bao">空槽</span>
                        </div>
                        <button v-else class="slot occupied" :class="{ on: selectedSlot === s.slotNo }" type="button" :data-slot="s.slotNo" @click="selectSlot(s)">
                            <span class="slot-bat"><PbIcon name="battery" :size="18"/></span>
                            <span class="slot-no">{{ s.slotNo }} 号槽</span><span class="slot-bao">{{ s.baoId }}</span>
                        </button>
                    </template>
                </div>
                <PbEmpty v-else icon="battery" title="这个柜机暂时没有可借的充电宝" desc="换一台柜机试试，或者过一会儿再来"/>
            </div>

            <div class="card pick-card">
                <h3>使用优惠券 <small>一单限用一张</small></h3>
                <template v-if="usableCoupons.length">
                    <button class="cp-opt" :class="{ on: selectedCoupon === null }" type="button" data-coupon="" @click="selectedCoupon = null">
                        <span class="radio"></span>
                        <span class="cp-main"><span class="cp-title">不使用优惠券</span><span class="cp-sub">按标准计费，结单时直接支付</span></span>
                        <span class="cp-amt" style="color:var(--muted)">¥0</span>
                    </button>
                    <button v-for="r in usableCoupons" :key="r.id" class="cp-opt" :class="{ on: selectedCoupon === r.id }" type="button" :data-coupon="r.id" @click="selectedCoupon = r.id">
                        <span class="radio"></span>
                        <span class="cp-main">
                            <span class="cp-title">{{ couponName(r.couponId) }}</span>
                            <span class="cp-sub">记录 #{{ r.id }} · 有效期至 {{ fmtDateTime(r.expireAt) }}</span>
                        </span>
                        <span class="cp-amt">-¥{{ couponAmtOf(r.couponId) }}</span>
                    </button>
                </template>
                <div v-else class="cp-empty"><span>暂无可用时长券，领一张可抵扣 2 元</span><router-link to="/coupons">去领券 →</router-link></div>
            </div>

            <div class="rule-card">
                <h4><PbIcon name="info" :size="15"/> 计费规则</h4>
                <p>前 30 分钟 2.00 元；超出后每 30 分钟加收 1.50 元（不足 30 分钟按 30 分钟计）；单笔封顶 20.00 元。时长券在结单时自动抵扣，借出时锁定、归还后退回未使用的券。</p>
            </div>
            <div style="height:8px"></div>

            <div class="action-bar">
                <div class="ab-info">
                    <template v-if="selectedSlotObj">
                        <b>预计 ¥{{ fmtMoney(FEE.baseAmount) }} 起</b>
                        <span>已选 {{ selectedSlotObj.slotNo }} 号槽 · 充电宝 {{ selectedSlotObj.baoId }}{{ selectedCoupon !== null ? ' · 已选时长券' : '' }}</span>
                    </template>
                    <template v-else>
                        <b>¥{{ fmtMoney(FEE.baseAmount) }} 起</b>
                        <span>{{ activeOrder ? '有进行中的订单，暂不可借' : '请选择一个有充电宝的槽位' }}</span>
                    </template>
                </div>
                <button id="btnBorrow" class="btn btn-primary" :disabled="!canBorrow" type="button" @click="doBorrow">
                    <span v-if="busy" class="spinner"></span>{{ busy ? ' 弹出中' : '确认借出' }}
                </button>
            </div>
        </template>

        <PbSheet v-model="successOpen" title="订单已创建">
            <div v-if="success" class="success-sheet">
                <div class="ss-ico"><PbIcon name="check" :size="30"/></div>
                <h3>借出成功</h3>
                <p class="ss-sub">充电宝已从 {{ success.slotNo || selectedSlot }} 号槽弹出，请取走</p>
                <div class="ss-info">
                    <div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">{{ success.orderNo }}</b></div>
                    <div class="kv"><span>充电宝</span><b class="mono">{{ success.baoId }}</b></div>
                    <div class="kv"><span>借出柜机</span><b>{{ detail && detail.name }} · {{ success.slotNo || selectedSlot }} 号槽</b></div>
                    <div class="kv"><span>开始时间</span><b>{{ fmtDateTime(success.startTime) }}</b></div>
                    <div class="kv"><span>计费</span><b>2 元 / 30 分钟，封顶 20 元</b></div>
                </div>
                <div class="pb-dialog-actions" style="flex-direction:column">
                    <el-button type="primary" size="large" @click="goOrders">查看订单</el-button>
                    <el-button size="large" @click="continueBrowse">继续看看</el-button>
                </div>
            </div>
        </PbSheet>
    </div>
</template>
