<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbBadge from '../../shared/components/PbBadge.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import { api } from '../../shared/api'
import { CLOSE_TYPE } from '../../shared/constants'
import { calcFee, fmtDateTime, fmtDistance, fmtDuration, fmtHMS, fmtMoney, isActiveOrder, toDate } from '../../shared/format'
import { useUserStore } from '../stores/user'
import { useMetaStore } from '../../shared/stores/meta'

const user = useUserStore()
const meta = useMetaStore()

const STEPS = ['选择归还柜机', '放入充电宝', '结算完成']

const stage = ref('loading') // loading | empty | pick | ticket | done | dropped | error
const error = ref('')
const order = ref(null)
const ticket = ref(null)
const cabs = ref([])
const selectedCab = ref('')
const busy = ref(false)
const now = ref(Date.now())
let timer = null

const stepNo = computed(() => (stage.value === 'pick' ? 1 : stage.value === 'ticket' ? 2 : stage.value === 'done' ? 3 : 0))
const selectedCabObj = computed(() => cabs.value.find(c => c.cabinetNo === selectedCab.value) || null)
const elapsedText = computed(() => (order.value ? fmtHMS(now.value - (toDate(order.value.startTime)?.getTime() || now.value)) : '00:00:00'))
const estFee = computed(() => (order.value ? fmtMoney(calcFee(order.value.startTime, new Date(now.value))) : '0.00'))
const doneFee = computed(() => {
    const o = order.value
    if (!o) return null
    const start = toDate(o.startTime)
    const end = toDate(o.endTime) || new Date()
    const original = calcFee(start, end)
    const paid = Number(o.amount || 0)
    return { duration: fmtDuration(end - start), original, discount: Math.max(0, Math.round((original - paid) * 100) / 100), paid }
})

async function load() {
    stage.value = 'loading'
    error.value = ''
    ticket.value = null
    selectedCab.value = ''
    try {
        const [orders] = await Promise.all([api.orders(user.uid), meta.loadIndex().catch(() => null)])
        const active = (orders || []).find(isActiveOrder) || null
        order.value = active
        if (!active) {
            stage.value = 'empty'
            return
        }
        if (active.status === 'WAIT_RETURN') {
            ticket.value = { orderNo: active.orderNo, cabinetNo: active.inCabinetNo, slotNo: active.inSlotNo, status: 'WAIT_RETURN' }
            stage.value = 'ticket'
            return
        }
        const nearby = await api.nearby(1500, true)
        cabs.value = nearby || []
        stage.value = 'pick'
    } catch (e) {
        error.value = e.message || '未知错误'
        stage.value = 'error'
    }
}

function pickCab(c) {
    if (c.emptySlots <= 0) return
    selectedCab.value = c.cabinetNo
}

async function confirmReturn() {
    if (busy.value || !selectedCab.value) return
    busy.value = true
    try {
        const t = await api.applyReturn({ userId: Number(user.uid), cabinetNo: selectedCab.value })
        ticket.value = t
        order.value = { ...order.value, status: t.status, inCabinetNo: t.cabinetNo, inSlotNo: t.slotNo }
        stage.value = 'ticket'
        window.scrollTo(0, 0)
    } catch (e) {
        ElMessage.error(e.message || '申请归还失败')
        load()
    } finally {
        busy.value = false
    }
}

async function sendCallback() {
    if (busy.value || !order.value || !ticket.value) return
    busy.value = true
    try {
        const res = await api.returnCallback({
            orderNo: ticket.value.orderNo,
            cabinetNo: ticket.value.cabinetNo,
            slotNo: ticket.value.slotNo,
            baoId: order.value.baoId
        })
        if (res && res.dropped) {
            stage.value = 'dropped'
        } else {
            const fresh = await api.order(ticket.value.orderNo)
            order.value = fresh
            stage.value = 'done'
            user.refreshActive()
            window.scrollTo(0, 0)
        }
    } catch (e) {
        ElMessage.error(e.message || '回调失败')
    } finally {
        busy.value = false
    }
}

async function refreshState() {
    if (!order.value) return
    try {
        const fresh = await api.order(order.value.orderNo)
        order.value = fresh
        if (fresh.status === 'FINISHED' || fresh.status === 'CLOSED') {
            stage.value = 'done'
            user.refreshActive()
        } else {
            ElMessage({ message: '柜机尚未确认入柜，订单仍为「待归还确认」', type: 'warning' })
        }
    } catch (e) {
        ElMessage.error(e.message || '刷新失败')
    }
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
        <template v-if="stage === 'loading'">
            <div class="skeleton" style="height:96px;border-radius:16px"></div>
            <div class="skeleton" style="height:150px;margin-top:12px"></div>
        </template>

        <div v-else-if="stage === 'error'" class="conn-error">
            <b>加载失败</b><p>{{ error }}</p>
            <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
        </div>

        <PbEmpty v-else-if="stage === 'empty'" icon="plug" title="没有进行中的订单" desc="借出充电宝后，可以在这里选择柜机归还">
            <router-link class="btn btn-primary btn-sm" to="/home">去借宝</router-link>
        </PbEmpty>

        <template v-else>
            <!-- 步骤条 -->
            <div class="steps">
                <template v-for="(l, i) in STEPS" :key="l">
                    <div class="step" :class="{ done: i + 1 < stepNo, on: i + 1 === stepNo }">
                        <i>{{ i + 1 < stepNo ? '✓' : i + 1 }}</i>{{ l }}
                    </div>
                    <span v-if="i < STEPS.length - 1" class="step-line"></span>
                </template>
            </div>

            <!-- 当前订单摘要 -->
            <div v-if="order" class="card ret-summary">
                <div class="rs-top"><span class="rs-title">当前订单</span><PbBadge type="order" :status="order.status"/></div>
                <div class="rs-no"><span>订单号</span><b>{{ order.orderNo }}</b></div>
                <div class="rs-grid">
                    <div class="rs-item"><span>充电宝</span><b class="mono">{{ order.baoId }}</b></div>
                    <div class="rs-item"><span>已租借</span><b class="num">{{ elapsedText }}</b></div>
                    <div class="rs-item">
                        <span>预估费用</span><b>¥<span class="num">{{ estFee }}</span></b>
                        <small v-if="order.couponRecordId">券已锁定</small>
                    </div>
                </div>
            </div>

            <!-- 第 1 步：选择归还柜机 -->
            <template v-if="stage === 'pick'">
                <div class="section-title">选择归还柜机 <small>按距离排序 · 仅空槽可归还</small></div>
                <div id="retCabs">
                    <template v-if="cabs.length">
                        <button
                            v-for="c in cabs" :key="c.cabinetNo" class="ret-cab"
                            :class="{ disabled: c.emptySlots <= 0, on: selectedCab === c.cabinetNo }"
                            type="button" :data-cab="c.cabinetNo" :disabled="c.emptySlots <= 0"
                            @click="pickCab(c)"
                        >
                            <span class="radio"></span>
                            <span class="rc-main">
                                <span class="rc-name">{{ c.name }}</span>
                                <span class="rc-sub">{{ c.cabinetNo }} · 距你 {{ fmtDistance(c.distance) }}</span>
                            </span>
                            <span class="rc-empty">{{ c.emptySlots <= 0 ? '已满' : '空槽 ' + c.emptySlots }}</span>
                        </button>
                    </template>
                    <PbEmpty v-else icon="pin" title="附近没有可用柜机" desc="请稍后刷新重试"/>
                </div>
                <div class="action-bar">
                    <div class="ab-info">
                        <template v-if="selectedCabObj">
                            <b>{{ selectedCabObj.name }}</b>
                            <span>距你 {{ fmtDistance(selectedCabObj.distance) }} · 可还空槽 {{ selectedCabObj.emptySlots }} 个</span>
                        </template>
                        <template v-else>
                            <b>请选择归还柜机</b>
                            <span>优先推荐离你最近且有空槽的柜机</span>
                        </template>
                    </div>
                    <button id="btnConfirmReturn" class="btn btn-primary" :disabled="!selectedCab || busy" type="button" @click="confirmReturn">
                        <span v-if="busy" class="spinner"></span>{{ busy ? ' 分配槽位中' : '确认归还' }}
                    </button>
                </div>
            </template>

            <!-- 第 2 步：槽位票据 -->
            <template v-else-if="stage === 'ticket' && ticket">
                <div class="ticket-card">
                    <div class="tk-eyebrow">请将充电宝插入</div>
                    <div class="tk-slot"><b>{{ ticket.slotNo }}</b><span>号槽</span></div>
                    <div class="tk-cab">{{ meta.name(ticket.cabinetNo) }} · {{ ticket.cabinetNo }}</div>
                    <div class="tk-sub">槽位已为你预留，放入后柜机会自动识别充电宝</div>
                    <div class="tk-divider"></div>
                    <div class="tk-meta">
                        <div>订单号<b>{{ ticket.orderNo }}</b></div>
                        <div style="text-align:right">充电宝<b>{{ order ? order.baoId : '—' }}</b></div>
                    </div>
                </div>
                <div class="ticket-actions">
                    <button id="btnCallback" class="btn btn-primary btn-lg btn-block" :disabled="busy" type="button" @click="sendCallback">
                        <span v-if="busy" class="spinner"></span><PbIcon v-else name="plug" :size="18"/> {{ busy ? ' 等待柜机响应' : '模拟柜机确认入柜' }}
                    </button>
                    <button id="btnRefreshTicket" class="btn btn-outline btn-block" type="button" @click="refreshState">
                        <PbIcon name="refresh" :size="16"/> 刷新订单状态
                    </button>
                </div>
                <p class="sheet-note" style="text-align:center;margin:12px 4px 0">演示环境没有真实柜机：点击上方按钮模拟柜机识别并上报「已入柜」回调。若后端开启故障注入（powerbank.mock.drop-rate），回调会被丢弃并进入兜底流程。</p>
            </template>

            <!-- 回调被丢弃 -->
            <template v-else-if="stage === 'dropped'">
                <div class="warn-card">
                    <div class="wc-ico"><PbIcon name="alert" :size="26"/></div>
                    <h3>回调被丢弃（dropped = true）</h3>
                    <p>柜机已识别充电宝，但回调因故障注入没有送达平台。订单会停留在「待归还确认」，等待兜底任务处理：</p>
                    <ul>
                        <li>到运营后台「兜底对账」执行「快照对账」，DEVICE_HAS_BAO 的订单会自动结单；</li>
                        <li>或等待「超时关单」任务把超时订单关闭，充电宝转为待核对、时长券自动退回。</li>
                    </ul>
                    <div class="wc-actions">
                        <button class="btn btn-primary btn-block" type="button" @click="refreshState"><PbIcon name="refresh" :size="15"/> 刷新订单状态</button>
                        <a class="btn btn-outline btn-block" href="admin.html#/reconcile">去运营后台对账</a>
                    </div>
                </div>
            </template>

            <!-- 第 3 步：结算完成 -->
            <template v-else-if="stage === 'done' && order && doneFee">
                <div class="done-card">
                    <div class="done-check" :style="order.status === 'CLOSED' ? 'background:var(--muted);box-shadow:none' : ''">
                        <PbIcon :name="order.status === 'CLOSED' ? 'shield' : 'check'" :size="30"/>
                    </div>
                    <h2>{{ order.status === 'CLOSED' ? '订单已关闭' : '归还成功' }}</h2>
                    <p class="done-sub">{{ order.status === 'CLOSED' ? (CLOSE_TYPE[order.closeType] || order.closeType || '系统关闭') + ' · 充电宝已转为待核对' : '费用已结算，感谢使用满电' }}</p>
                    <div class="fee-box">
                        <div class="kv"><span>租借时长</span><b>{{ doneFee.duration }}</b></div>
                        <div class="kv"><span>应付金额</span><b>¥{{ fmtMoney(doneFee.original) }}</b></div>
                        <div v-if="doneFee.discount > 0" class="kv"><span>时长券抵扣</span><b class="cut">-¥{{ fmtMoney(doneFee.discount) }}</b></div>
                        <div class="kv total"><span>实付金额</span><b><small>¥</small>{{ fmtMoney(doneFee.paid) }}</b></div>
                    </div>
                    <div style="margin-top:14px">
                        <div class="kv"><span>订单号</span><b class="mono" style="font-size:12px">{{ order.orderNo }}</b></div>
                        <div class="kv"><span>归还柜机</span><b>{{ meta.name(order.inCabinetNo) }} · {{ order.inSlotNo }} 号槽</b></div>
                        <div class="kv"><span>结单方式</span><b>{{ CLOSE_TYPE[order.closeType] || order.closeType || '用户归还' }}</b></div>
                        <div class="kv"><span>结束时间</span><b>{{ fmtDateTime(order.endTime) }}</b></div>
                    </div>
                    <div class="pb-dialog-actions" style="flex-direction:column">
                        <router-link class="btn btn-primary btn-lg btn-block" to="/orders" style="text-align:center">查看我的订单</router-link>
                        <router-link class="btn btn-outline btn-block" to="/home" style="text-align:center">返回首页</router-link>
                    </div>
                </div>
            </template>
        </template>
    </div>
</template>
