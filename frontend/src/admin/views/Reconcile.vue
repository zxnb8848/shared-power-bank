<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import PbIcon from '../../shared/components/PbIcon.vue'
import { api } from '../../shared/api'
import { fmtDateTime, fmtTime } from '../../shared/format'
import { useAdminStore } from '../stores/admin'

const store = useAdminStore()

const loading = ref(true)
const error = ref('')
const s = ref(null)
const running = ref('')
const runningAll = ref(false)

const CARDS = [
    { key: 'close', cls: 'amber', icon: 'clock', title: '超时关单', path: 'POST /api/admin/close-orders', btn: '执行超时关单', desc: '扫描 RENTING / WAIT_RETURN 且超过阈值无心跳的订单，统一置为 CLOSED：充电宝转为「待核对」，已锁定的时长券自动退回。' },
    { key: 'reconcile', cls: '', icon: 'shield', title: '快照对账', path: 'POST /api/admin/reconcile', btn: '执行快照对账', desc: '以柜机最新快照为准核对本地槽位：DEVICE_HAS_BAO 自动结单，DEVICE_SLOT_EMPTY 转人工核对，SLOT_MISMATCH 自动修正或转人工，并留痕到 reconcile_log。' },
    { key: 'rebuild', cls: 'blue', icon: 'refresh', title: '重建缓存', path: 'POST /api/admin/cache/rebuild', btn: '重建缓存', desc: '重建柜机 GEO 地理索引（cab:geo）与全部柜机的槽位占用表（cab:slots:*）。Redis 数据丢失或压测复位后使用。' }
]

const kpis = computed(() => {
    const v = s.value || {}
    return [
        { label: '卡单订单', val: v.stuckOrders, color: Number(v.stuckOrders) > 0 ? 'var(--red)' : 'var(--green)', soft: 'var(--amber-soft)', icon: 'alert', sub: `超过 <b>${v.stuckMinutes}</b> 分钟无心跳` },
        { label: '卡单率', val: v.stuckRate + '%', color: 'var(--amber)', soft: 'var(--amber-soft)', icon: 'chart', sub: '卡单订单 / 累计订单' },
        { label: '对账自动结单', val: v.reconcileAuto, color: 'var(--green)', soft: 'var(--green-soft)', icon: 'shield', sub: 'DEVICE_HAS_BAO / SLOT_MISMATCH 自动处理' },
        { label: '对账转人工', val: v.reconcileManual, color: 'var(--violet)', soft: 'var(--violet-soft)', icon: 'user', sub: '需人工核实的差异' }
    ]
})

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

async function run(kind) {
    if (running.value || runningAll.value) return
    running.value = kind
    const res = await store.runAction(kind)
    running.value = ''
    if (res) load()
}

async function runAll() {
    if (runningAll.value || running.value) return
    runningAll.value = true
    for (const kind of ['close', 'reconcile', 'rebuild']) {
        await store.runAction(kind)
    }
    runningAll.value = false
    load()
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

            <div class="action-grid">
                <div v-for="c in CARDS" :key="c.key" class="action-card" :class="c.cls">
                    <div class="ac-ico"><PbIcon :name="c.icon" :size="22"/></div>
                    <h3>{{ c.title }}</h3>
                    <div class="ac-path">{{ c.path }}</div>
                    <p>{{ c.desc }}</p>
                    <el-button type="primary" style="width:100%" :loading="running === c.key" :data-act="c.key" @click="run(c.key)">
                        <PbIcon v-if="running !== c.key" name="play" :size="15"/> {{ c.btn }}
                    </el-button>
                </div>
            </div>

            <div class="toolbar" style="margin-top:14px">
                <div class="hint-line" style="margin:0;flex:1">
                    <PbIcon name="info" :size="15"/>
                    <span>典型顺序：先「超时关单」再「快照对账」，最后「重建缓存」把 Redis 槽位与数据库对齐。</span>
                </div>
                <el-button id="btnRunAll" type="primary" :loading="runningAll" @click="runAll"><PbIcon v-if="!runningAll" name="bolt" :size="15"/> 按顺序全部执行</el-button>
            </div>

            <div class="two-col even">
                <div class="panel result-panel" style="margin-top:0">
                    <div class="panel-head"><h3><PbIcon name="doc" :size="16"/> 最近一次执行结果</h3></div>
                    <div id="resultBody" class="panel-body">
                        <p v-if="!store.lastResult" class="mini-note" style="margin:0">点击上方操作后，接口返回结果会显示在这里。</p>
                        <template v-else>
                            <div class="kv" style="border-bottom:none;padding-top:0">
                                <span>{{ fmtDateTime(store.lastResult.at) }} · {{ store.lastResult.label }}</span>
                                <span class="badge" :class="store.lastResult.ok ? 'badge-green' : 'badge-red'">{{ store.lastResult.ok ? '成功' : '失败' }}</span>
                            </div>
                            <pre class="code-block">{{ JSON.stringify(store.lastResult.res, null, 2) }}</pre>
                        </template>
                    </div>
                </div>
                <div class="panel result-panel" style="margin-top:0">
                    <div class="panel-head"><h3><PbIcon name="clock" :size="16"/> 操作日志</h3><span class="ph-sub">本次会话</span></div>
                    <div class="panel-body">
                        <div id="logList" class="log-list">
                            <p v-if="!store.log.length" class="mini-note" style="margin:0">暂无操作记录。</p>
                            <div v-for="(l, i) in store.log" :key="i" class="log-item" :class="{ err: !l.ok }">
                                <span class="lt">{{ fmtTime(l.t) }}</span>
                                <span class="lm"><b>{{ l.label }}</b> · {{ l.msg }}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>
