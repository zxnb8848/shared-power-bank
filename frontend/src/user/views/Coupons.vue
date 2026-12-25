<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbBadge from '../../shared/components/PbBadge.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import { api } from '../../shared/api'
import { COUPON_STATUS } from '../../shared/constants'
import { couponAmt, fmtDateTime, shortDay, toDate } from '../../shared/format'
import { useUserStore } from '../stores/user'

const user = useUserStore()

const loading = ref(true)
const error = ref('')
const coupons = ref([])
const mine = ref([])
const claimingId = ref(null)

const mineCount = computed(() => (mine.value.length ? '共 ' + mine.value.length + ' 张' : ''))

function findCoupon(couponId) {
    return coupons.value.find(x => String(x.id) === String(couponId))
}

function isClaimed(c) {
    return mine.value.some(r => String(r.couponId) === String(c.id))
}

function stockPct(c) {
    const total = Number(c.totalStock || 0)
    return total > 0 ? Math.max(0, Math.min(100, Number(c.remainStock) / total * 100)) : 0
}

function mineState(r) {
    const expired = r.status === 'UNUSED' && r.expireAt && toDate(r.expireAt) < new Date()
    return expired ? 'EXPIRED' : r.status
}

async function load() {
    loading.value = true
    error.value = ''
    try {
        const [cs, ms] = await Promise.all([api.couponList(), api.myCoupons(user.uid)])
        coupons.value = cs || []
        mine.value = ms || []
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

async function claim(c) {
    if (claimingId.value != null) return
    claimingId.value = c.id
    try {
        const res = await api.claimCoupon({ userId: Number(user.uid), couponId: Number(c.id) })
        if (res && res.firstClaim === false) ElMessage({ message: '您已领取过该券，已放入「我的券」', type: 'warning' })
        else ElMessage.success('领取成功，已放入「我的券」')
        await load()
    } catch (e) {
        ElMessage.error(e.message || '领取失败')
        load()
    } finally {
        claimingId.value = null
    }
}

onMounted(load)
watch(() => user.uid, load)
</script>

<template>
    <div>
        <div id="couponTop">
            <template v-if="loading">
                <div class="skeleton" style="height:128px;border-radius:6px"></div>
            </template>
            <div v-else-if="error" class="conn-error">
                <b>加载失败</b><p>{{ error }}</p>
                <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
            </div>
            <PbEmpty v-else-if="!coupons.length" icon="ticket" title="暂无领券活动" desc="活动上线后会展示在这里"/>
            <template v-else>
                <div v-for="c in coupons" :key="c.id" class="coupon-ticket">
                    <div class="ct-left">
                        <div class="ct-amt"><small>¥</small>{{ couponAmt(c) }}</div>
                        <div class="ct-cond">结单立减</div>
                    </div>
                    <div class="ct-right">
                        <div class="ct-name">{{ c.name }}</div>
                        <div class="ct-desc">领取后 {{ c.validHours }} 小时内有效 · 一单限用一张</div>
                        <div class="ct-stock">
                            <div class="bar"><i :style="{ width: stockPct(c) + '%' }"></i></div>
                            <span class="num">剩 {{ c.remainStock }} / {{ c.totalStock }}</span>
                        </div>
                        <div class="ct-foot">
                            <span class="ct-time" :title="fmtDateTime(c.beginTime) + ' 至 ' + fmtDateTime(c.endTime)">活动 {{ shortDay(c.beginTime) }} - {{ shortDay(c.endTime) }}</span>
                            <span v-if="isClaimed(c)" class="ct-got"><PbIcon name="check" :size="14"/> 已领取</span>
                            <button v-else-if="Number(c.status) !== 1" class="btn btn-outline btn-sm" type="button" disabled>已下线</button>
                            <button v-else-if="Number(c.remainStock) <= 0" class="btn btn-outline btn-sm" type="button" disabled>已抢完</button>
                            <button v-else class="btn btn-primary btn-sm" type="button" :data-claim="c.id" :disabled="claimingId === c.id" @click="claim(c)">
                                <span v-if="claimingId === c.id" class="spinner" style="width:14px;height:14px"></span>{{ claimingId === c.id ? ' 领取中' : '立即领取' }}
                            </button>
                        </div>
                    </div>
                </div>
            </template>
        </div>

        <div class="section-title">我的券 <small id="mineCount">{{ mineCount }}</small></div>
        <div id="mineList">
            <template v-if="loading">
                <div v-for="i in 2" :key="i" class="skeleton" style="height:78px;margin-bottom:10px;border-radius:6px"></div>
            </template>
            <template v-else-if="!mine.length">
                <div class="cp-empty" style="padding:16px;background:#fff;border:1px dashed var(--line)"><span>还没有优惠券，领取后借宝可抵扣租金</span></div>
            </template>
            <template v-else>
                <div v-for="r in mine" :key="r.id" class="my-coupon" :class="{ dim: mineState(r) !== 'UNUSED' }">
                    <div class="mc-amt"><b>{{ findCoupon(r.couponId) ? couponAmt(findCoupon(r.couponId)) : '—' }}</b><span>元</span></div>
                    <div class="mc-main">
                        <div class="mc-name">
                            {{ findCoupon(r.couponId) ? findCoupon(r.couponId).name : '券 #' + r.couponId }}
                            <PbBadge type="coupon" :status="mineState(r)"/>
                        </div>
                        <div class="mc-sub">
                            记录 #{{ r.id }} · 有效期至 {{ fmtDateTime(r.expireAt) }}
                            <template v-if="r.orderNo"><br>订单 <b>{{ r.orderNo }}</b></template>
                        </div>
                    </div>
                    <router-link v-if="mineState(r) === 'UNUSED'" class="btn btn-ghost btn-sm" to="/home">去使用</router-link>
                    <router-link v-else-if="mineState(r) === 'LOCKED'" class="btn btn-outline btn-sm" to="/orders">查看订单</router-link>
                </div>
            </template>
        </div>

        <div class="rule-card">
            <h4><PbIcon name="info" :size="15"/> 用券规则</h4>
            <p>每个活动每人限领 1 张；借出充电宝时选择时长券即锁定，结单时自动抵扣租金；超时关单会把未使用的券退回「可使用」；券过期后自动失效。</p>
        </div>
    </div>
</template>
