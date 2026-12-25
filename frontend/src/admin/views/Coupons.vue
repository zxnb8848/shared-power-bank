<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import { api } from '../../shared/api'
import { fmtDateTime, fmtMoney } from '../../shared/format'
import { useAdminStore } from '../stores/admin'

const store = useAdminStore()

const loading = ref(true)
const error = ref('')
const coupons = ref([])
const stats = ref({})

const createOpen = ref(false)
const creating = ref(false)
const form = reactive({ name: '', amount: 2, stock: 1000, hours: 720, days: 30 })

const resetOpen = ref(false)
const resetTarget = ref(null)
const resetStock = ref(1000)
const resetting = ref(false)

const toggling = ref(null)
const expiring = ref(false)

const onlineCount = computed(() => coupons.value.filter(c => Number(c.status) === 1).length)

function pct(c) {
    const total = Number(c.totalStock || 0)
    const remain = Number(c.remainStock || 0)
    return total > 0 ? Math.max(0, Math.min(100, remain * 100 / total)) : 0
}

async function load() {
    loading.value = true
    error.value = ''
    try {
        const [cs, st] = await Promise.all([api.couponList(), api.adminStats()])
        coupons.value = cs || []
        stats.value = st || {}
        store.stats = st
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

function openCreate() {
    Object.assign(form, { name: '', amount: 2, stock: 1000, hours: 720, days: 30 })
    createOpen.value = true
}

async function submitCreate() {
    const name = String(form.name || '').trim()
    const amount = Number(form.amount)
    const stock = Number(form.stock)
    const hours = Number(form.hours)
    const days = Number(form.days)
    if (!name) return ElMessage.warning('请输入活动名称')
    if (!(amount >= 0.01 && amount <= 20)) return ElMessage.warning('抵扣面额需在 0.01 ~ 20 元之间')
    if (!Number.isInteger(stock) || stock < 1 || stock > 100000) return ElMessage.warning('总库存需为 1 ~ 100000 的整数')
    if (!Number.isInteger(hours) || hours < 1 || hours > 2160) return ElMessage.warning('有效时长需为 1 ~ 2160 的整数小时')
    if (!Number.isInteger(days) || days < 1 || days > 365) return ElMessage.warning('活动天数需为 1 ~ 365 的整数')
    creating.value = true
    try {
        const r = await api.adminCouponCreate({ name, discountAmount: amount, totalStock: stock, validHours: hours, validDays: days })
        ElMessage.success(`已创建「${r.name}」（#${r.id}），库存 ${r.totalStock} 张`)
        store.addLog('新建券活动', true, `已创建「${r.name}」（#${r.id}），库存 ${r.totalStock} 张`)
        createOpen.value = false
        await load()
    } catch (e) {
        ElMessage.error('新建券活动失败：' + (e.message || '未知错误'))
    } finally {
        creating.value = false
    }
}

async function toggle(c) {
    if (toggling.value != null) return
    const next = Number(c.status) === 1 ? 0 : 1
    const title = next === 1 ? '上架券活动' : '下架券活动'
    const message = next === 1
        ? `上架后用户可以在领券中心领取「${c.name}」。`
        : `下架后用户不能再领取「${c.name}」，已领取的券不受影响，可以继续使用。`
    try {
        await ElMessageBox.confirm(message, title, {
            confirmButtonText: next === 1 ? '确认上架' : '确认下架',
            cancelButtonText: '取消',
            type: 'warning'
        })
    } catch (e) {
        return
    }
    toggling.value = c.id
    try {
        const r = await api.adminCouponStatus(c.id, next)
        ElMessage.success(`券 #${r.couponId} ${Number(r.status) === 1 ? '已上架' : '已下架'}`)
        store.addLog(next === 1 ? '上架活动' : '下架活动', true, `券 #${r.couponId} ${Number(r.status) === 1 ? '已上架' : '已下架'}`)
        await load()
    } catch (e) {
        ElMessage.error((next === 1 ? '上架活动' : '下架活动') + '失败：' + (e.message || '未知错误'))
    } finally {
        toggling.value = null
    }
}

function openReset(c) {
    resetTarget.value = c
    resetStock.value = c.totalStock || 1000
    resetOpen.value = true
}

async function confirmReset() {
    if (!resetTarget.value) return
    const stock = Number(resetStock.value)
    if (!Number.isInteger(stock) || stock < 0) return ElMessage.warning('请输入非负整数库存')
    resetting.value = true
    try {
        const r = await api.adminCouponReset(resetTarget.value.id, stock)
        ElMessage.success(`券 #${r.couponId} 库存复位为 ${r.stock}，清除领取记录 ${r.removedRecords} 条`)
        store.addLog('复位库存', true, `券 #${r.couponId} 库存复位为 ${r.stock}`)
        resetOpen.value = false
        await load()
    } catch (e) {
        ElMessage.error('复位库存失败：' + (e.message || '未知错误'))
    } finally {
        resetting.value = false
    }
}

async function expire() {
    if (expiring.value) return
    expiring.value = true
    const res = await store.runAction('expire')
    expiring.value = false
    if (res) load()
}

onMounted(load)
watch(() => store.refreshKey, load)
</script>

<template>
    <div>
        <div class="toolbar">
            <el-button id="btnCreateCoupon" type="primary" size="small" @click="openCreate"><PbIcon name="gift" :size="14"/> 新建券活动</el-button>
            <div class="spacer"></div>
            <span class="updated">共 {{ coupons.length }} 个活动 · 生效中 {{ onlineCount }} 个</span>
        </div>

        <div v-if="error && !coupons.length" class="conn-error" style="margin:0">
            <b>加载失败</b><p>{{ error }}</p>
            <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
        </div>

        <template v-else>
            <div class="panel">
                <div class="panel-head"><h3><PbIcon name="chart" :size="16"/> 领取概览</h3><span class="ph-sub">来自 /api/admin/stats</span></div>
                <div class="panel-body">
                    <div class="coupon-sum" style="margin-top:0">
                        <div class="cs-item"><span>已领取</span><b class="num">{{ stats.couponClaimed || 0 }}</b></div>
                        <div class="cs-item"><span>未使用</span><b class="num" style="color:var(--green)">{{ stats.couponUnused || 0 }}</b></div>
                        <div class="cs-item"><span>锁定中</span><b class="num" style="color:var(--amber)">{{ stats.couponLocked || 0 }}</b></div>
                        <div class="cs-item"><span>已使用</span><b class="num" style="color:var(--muted)">{{ stats.couponUsed || 0 }}</b></div>
                    </div>
                </div>
            </div>

            <div v-if="loading && !coupons.length" class="skeleton" style="height:220px;margin-top:14px"></div>
            <div v-else-if="coupons.length" class="coupon-grid">
                <div v-for="c in coupons" :key="c.id" class="coupon-admin">
                    <div class="ca-head">
                        <div>
                            <h3>{{ c.name }}</h3>
                            <div class="ca-id">COUPON #{{ c.id }} · 每人限领 1 张</div>
                        </div>
                        <span class="badge" :class="Number(c.status) === 1 ? 'badge-green' : 'badge-gray'">{{ Number(c.status) === 1 ? '生效中' : '已下线' }}</span>
                    </div>
                    <div class="ca-metrics">
                        <div class="ca-metric"><span>剩余库存</span><b class="num">{{ c.remainStock }}</b></div>
                        <div class="ca-metric"><span>总库存</span><b class="num">{{ c.totalStock }}</b></div>
                        <div class="ca-metric"><span>抵扣面额</span><b class="num"><small>¥</small>{{ fmtMoney(c.discountAmount) }}</b></div>
                        <div class="ca-metric"><span>有效时长</span><b class="num">{{ c.validHours }}<small>小时</small></b></div>
                    </div>
                    <div class="ca-progress">
                        <div class="bar"><i :style="{ width: pct(c) + '%' }"></i></div>
                        <span class="num">{{ c.remainStock }} / {{ c.totalStock }}</span>
                    </div>
                    <div class="ca-window">活动时间：{{ fmtDateTime(c.beginTime) }} 至 {{ fmtDateTime(c.endTime) }}</div>
                    <div class="ca-actions">
                        <el-button
                            size="small" :loading="toggling === c.id"
                            :data-toggle="c.id" :data-next="Number(c.status) === 1 ? 0 : 1"
                            @click="toggle(c)"
                        >
                            <PbIcon v-if="toggling !== c.id" :name="Number(c.status) === 1 ? 'close' : 'check'" :size="14"/>
                            {{ Number(c.status) === 1 ? ' 下架活动' : ' 上架活动' }}
                        </el-button>
                        <button class="btn btn-ghost btn-sm" type="button" :data-reset="c.id" @click="openReset(c)"><PbIcon name="refresh" :size="14"/> 复位库存</button>
                    </div>
                </div>
            </div>
            <div v-else class="panel" style="margin-top:14px">
                <PbEmpty icon="ticket" title="暂无优惠券活动" desc="点击上方「新建券活动」创建第一张时长券"/>
            </div>

            <div class="panel" style="margin-top:14px">
                <div class="panel-head"><h3><PbIcon name="clock" :size="16"/> 过期券清理</h3></div>
                <div class="panel-body">
                    <p class="mini-note" style="margin-top:0">把超过 <b>expireAt</b> 且仍为 UNUSED 的券批量标记为 EXPIRED（接口 <b class="mono">POST /api/admin/coupon/expire</b>）。</p>
                    <div class="form-actions">
                        <el-button size="small" :loading="expiring" @click="expire"><PbIcon v-if="!expiring" name="clock" :size="14"/> 清理过期券</el-button>
                    </div>
                </div>
            </div>
        </template>

        <!-- 新建券活动 -->
        <el-dialog v-model="createOpen" title="新建券活动" width="520px" append-to-body destroy-on-close>
            <div class="form-grid">
                <div class="field full">
                    <label>活动名称</label>
                    <el-input id="ccName" v-model="form.name" maxlength="30" placeholder="例如：周末骑行券 3 元"/>
                </div>
                <div class="field">
                    <label>抵扣面额（元）</label>
                    <el-input id="ccAmount" v-model="form.amount" inputmode="decimal"/>
                </div>
                <div class="field">
                    <label>总库存（张）</label>
                    <el-input id="ccStock" v-model="form.stock" inputmode="numeric"/>
                </div>
                <div class="field">
                    <label>领取后有效时长（小时）</label>
                    <el-input id="ccHours" v-model="form.hours" inputmode="numeric"/>
                </div>
                <div class="field">
                    <label>活动持续天数</label>
                    <el-input id="ccDays" v-model="form.days" inputmode="numeric"/>
                </div>
            </div>
            <p class="sheet-note">新建后立即上架并预热 Redis 库存；活动从当前时间开始计算，每个用户限领 1 张。</p>
            <div class="pb-dialog-actions">
                <el-button @click="createOpen = false">取消</el-button>
                <el-button id="btnCreateSubmit" type="primary" :loading="creating" @click="submitCreate">创建活动</el-button>
            </div>
        </el-dialog>

        <!-- 复位库存 -->
        <el-dialog v-model="resetOpen" :title="'复位库存 · ' + (resetTarget ? resetTarget.name : '')" width="480px" append-to-body destroy-on-close>
            <div class="hint-line" style="background:var(--red-soft);color:var(--red);margin-bottom:12px">
                <PbIcon name="alert" :size="15"/>
                <span>复位会清空该券的全部领取记录、重置库存并删除 Redis 前置缓存，仅用于压测或演示复位。</span>
            </div>
            <div class="field">
                <label>复位后的库存</label>
                <el-input id="resetStock" v-model="resetStock" inputmode="numeric"/>
            </div>
            <div class="pb-dialog-actions">
                <el-button @click="resetOpen = false">取消</el-button>
                <el-button id="btnResetSubmit" type="danger" :loading="resetting" @click="confirmReset">确认复位</el-button>
            </div>
        </el-dialog>
    </div>
</template>
