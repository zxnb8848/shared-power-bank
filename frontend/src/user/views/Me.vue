<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbSheet from '../../shared/components/PbSheet.vue'
import { api } from '../../shared/api'
import { fmtMoney, isActiveOrder, toDate } from '../../shared/format'
import { useUserStore } from '../stores/user'
import { useUiStore } from '../stores/ui'

const user = useUserStore()
const ui = useUiStore()

const orders = ref([])
const mine = ref([])
const coupons = ref([])
const loading = ref(true)

const helpOpen = ref(false)
const ruleOpen = ref(false)

const FAQS = [
    ['怎么借充电宝？', '在「首页」选一台有可借充电宝的柜机，进入柜机详情后点选一个槽位（也可以选一张时长券），点底部「确认借出」，对应槽位弹出充电宝后取走即可。'],
    ['怎么归还？', '在「订单」里点「去归还」，选一台有空槽的柜机并确认，页面会显示分配到的槽位号；把充电宝插入该槽位后，点「模拟柜机确认入柜」完成结单。'],
    ['费用怎么算？', '前 30 分钟 2.00 元，之后每 30 分钟加收 1.50 元（不足 30 分钟按 30 分钟计），单笔封顶 20.00 元。'],
    ['优惠券怎么用？', '在「领券中心」领取时长券；借出时选择该券即锁定，结单时自动抵扣，一单限用一张。订单被超时关单时，未使用的券会自动退回。'],
    ['怎么切换用户？', '点击右上角的用户标识，输入任意数字用户 ID 即可切换。身份保存在浏览器本地，用于区分订单和优惠券。'],
    ['订单一直停在「待归还确认」？', '说明柜机回调没有送达。可以到运营后台的「兜底对账」执行「超时关单」或「快照对账」，再回到订单页刷新状态。']
]

const stats = computed(() => {
    const now = new Date()
    const couponMap = {}
    coupons.value.forEach(c => { couponMap[String(c.id)] = c })
    let usedCount = 0
    let saved = 0
    mine.value.forEach(r => {
        if (r.status === 'USED') {
            usedCount++
            const c = couponMap[String(r.couponId)]
            if (c) saved += Number(c.discountAmount || 0)
        }
    })
    return {
        active: orders.value.filter(isActiveOrder).length,
        usable: mine.value.filter(r => r.status === 'UNUSED' && (!r.expireAt || toDate(r.expireAt) > now)).length,
        total: orders.value.length,
        finished: orders.value.filter(o => o.status === 'FINISHED').length,
        usedCount,
        saved
    }
})

async function load() {
    loading.value = true
    try {
        const [o, m, c] = await Promise.all([
            api.orders(user.uid).catch(() => []),
            api.myCoupons(user.uid).catch(() => []),
            api.couponList().catch(() => [])
        ])
        orders.value = o || []
        mine.value = m || []
        coupons.value = c || []
    } finally {
        loading.value = false
    }
}

onMounted(load)
watch(() => user.uid, load)
</script>

<template>
    <div>
        <div class="profile-card">
            <div class="profile-ava">{{ user.uid.slice(-2) }}</div>
            <div class="profile-main"><b>用户 {{ user.uid }}</b><span>本地身份 · 用于区分订单与优惠券</span></div>
            <button id="btnSwitchUser" class="btn btn-sm" type="button" @click="ui.sheetUser = true"><PbIcon name="swap" :size="14"/> 切换</button>
        </div>

        <div class="stat-tiles">
            <div class="stat-tile"><b id="meActive" class="num">{{ loading ? '—' : stats.active }}</b><span>进行中订单</span></div>
            <div class="stat-tile"><b id="meCoupons" class="num">{{ loading ? '—' : stats.usable }}</b><span>可用优惠券</span></div>
            <div class="stat-tile"><b id="meOrders" class="num">{{ loading ? '—' : stats.total }}</b><span>累计订单</span></div>
        </div>

        <div id="meSave" class="save-card">
            累计完成 <b id="meFinished">{{ loading ? '—' : stats.finished }}</b> 笔订单，使用时长券 <b id="meUsed">{{ loading ? '—' : stats.usedCount }}</b> 张，共节省 <b>¥<span id="meSaved">{{ fmtMoney(stats.saved) }}</span></b>
        </div>

        <div class="menu-card">
            <router-link class="menu-item" to="/orders">
                <span class="mi-ico"><PbIcon name="orders" :size="18"/></span>
                <span class="mi-main"><b>我的订单</b><span>租借记录、实时计费与费用明细</span></span>
                <PbIcon name="right" :size="16"/>
            </router-link>
            <router-link class="menu-item" to="/coupons">
                <span class="mi-ico amber"><PbIcon name="gift" :size="18"/></span>
                <span class="mi-main"><b>领券中心</b><span>领取 2 元时长券，结单自动抵扣</span></span>
                <PbIcon name="right" :size="16"/>
            </router-link>
            <button id="menuRule" class="menu-item" type="button" @click="ruleOpen = true">
                <span class="mi-ico violet"><PbIcon name="doc" :size="18"/></span>
                <span class="mi-main"><b>计费规则</b><span>2 元 / 30 分钟，封顶 20 元</span></span>
                <PbIcon name="right" :size="16"/>
            </button>
            <button id="menuHelp" class="menu-item" type="button" @click="helpOpen = true">
                <span class="mi-ico blue"><PbIcon name="info" :size="18"/></span>
                <span class="mi-main"><b>帮助中心</b><span>常见问题：怎么借、怎么还、券怎么用</span></span>
                <PbIcon name="right" :size="16"/>
            </button>
        </div>

        <div class="menu-card">
            <a class="menu-item" href="admin.html">
                <span class="mi-ico blue"><PbIcon name="chart" :size="18"/></span>
                <span class="mi-main"><b>运营后台</b><span>数据总览 · 柜机监控 · 对账兜底</span></span>
                <PbIcon name="right" :size="16"/>
            </a>
            <a class="menu-item" href="debug.html">
                <span class="mi-ico"><PbIcon name="tool" :size="18"/></span>
                <span class="mi-main"><b>联调台</b><span>原始接口调试面板</span></span>
                <PbIcon name="right" :size="16"/>
            </a>
        </div>

        <p class="foot-note">满电 · 共享充电宝演示前端<br>Vue 3 · Vue Router · Pinia · Element Plus · Vite<br>Spring Boot 3.2.5 · MySQL 8 · Redis · Lua</p>

        <PbSheet v-model="helpOpen" title="帮助中心">
            <div class="help-list">
                <div v-for="f in FAQS" :key="f[0]" class="help-item"><b>{{ f[0] }}</b><p>{{ f[1] }}</p></div>
            </div>
            <div class="pb-dialog-actions">
                <el-button size="large" @click="helpOpen = false">知道了</el-button>
            </div>
        </PbSheet>

        <PbSheet v-model="ruleOpen" title="计费与用券规则">
            <div class="fee-box" style="margin-top:0">
                <div class="kv"><span>起步价（前 30 分钟）</span><b>¥2.00</b></div>
                <div class="kv"><span>超出部分</span><b>每 30 分钟 +¥1.50</b></div>
                <div class="kv"><span>不足 30 分钟</span><b>按 30 分钟计</b></div>
                <div class="kv"><span>单笔封顶</span><b>¥20.00</b></div>
            </div>
            <p class="sheet-note">时长券在借出时锁定、结单时自动抵扣，一单限用一张；订单被超时关单时，未使用的券会自动退回。</p>
            <div class="pb-dialog-actions">
                <el-button type="primary" size="large" @click="ruleOpen = false">知道了</el-button>
            </div>
        </PbSheet>
    </div>
</template>
