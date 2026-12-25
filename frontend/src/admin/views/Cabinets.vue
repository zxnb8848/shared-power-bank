<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import { api } from '../../shared/api'
import { fmtDistance, isOnline, timeAgo } from '../../shared/format'
import { useMetaStore } from '../../shared/stores/meta'
import { useAdminStore } from '../stores/admin'

const meta = useMetaStore()
const store = useAdminStore()

const FILTERS = [['all', '全部'], ['available', '可借'], ['returnable', '可还'], ['full', '已满'], ['offline', '离线']]

const loading = ref(true)
const error = ref('')
const list = ref([])
const search = ref('')
const filter = ref('all')
const drawerOpen = ref(false)
const currentNo = ref('')
const acting = ref('')

const current = computed(() => list.value.find(c => c.cabinetNo === currentNo.value) || null)
const currentDetail = computed(() => (current.value ? current.value.detail : null))
const currentOnline = computed(() => isOnline(currentDetail.value && currentDetail.value.lastHeartbeat))

const onlineCount = computed(() => list.value.filter(c => isOnline(c.detail && c.detail.lastHeartbeat)).length)
const borrowable = computed(() => list.value.reduce((s, c) => s + (occ(c) || 0), 0))
const emptySlots = computed(() => list.value.reduce((s, c) => s + (c.detail ? c.detail.emptySlots : 0), 0))

function occ(cab) {
    const d = cab.detail
    return d ? d.slots.filter(s => !s.empty).length : null
}

const filtered = computed(() => {
    const kw = search.value.trim().toLowerCase()
    return list.value.filter(c => {
        const d = c.detail
        const o = occ(c)
        const empty = d ? d.emptySlots : c.emptySlots
        const online = isOnline(d && d.lastHeartbeat)
        if (kw && !((c.name || '').toLowerCase().includes(kw) || (c.cabinetNo || '').toLowerCase().includes(kw))) return false
        if (filter.value === 'available') return o > 0
        if (filter.value === 'returnable') return empty > 0
        if (filter.value === 'full') return empty === 0
        if (filter.value === 'offline') return !online
        return true
    })
})

async function load() {
    loading.value = true
    error.value = ''
    try {
        const [nearby] = await Promise.all([
            api.nearby(50000, true),
            meta.loadIndex(true).catch(() => null)
        ])
        const arr = nearby || []
        const details = await Promise.all(arr.map(c => api.cabinet(c.cabinetNo).catch(() => null)))
        const dm = {}
        details.forEach(d => { if (d) dm[d.cabinetNo] = d })
        list.value = arr.slice().sort((a, b) => a.cabinetNo.localeCompare(b.cabinetNo))
            .map(c => ({ ...c, detail: dm[c.cabinetNo] || null }))
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

function openDrawer(c) {
    currentNo.value = c.cabinetNo
    drawerOpen.value = true
}

async function heartbeat() {
    if (!current.value || acting.value) return
    acting.value = 'heartbeat'
    const res = await store.execAction('上报心跳', () => api.mockHeartbeat(current.value.cabinetNo), r => '柜机 ' + r.cabinetNo + ' 心跳时间已更新')
    acting.value = ''
    if (res) { drawerOpen.value = false; load() }
}

async function snapshot() {
    if (!current.value || acting.value) return
    acting.value = 'snapshot'
    const slots = (currentDetail.value ? currentDetail.value.slots : []).map(s => ({ slotNo: s.slotNo, baoId: s.baoId }))
    const res = await store.execAction('上报全量快照', () => api.mockSnapshot(current.value.cabinetNo, { slots }), r => '已上报 ' + r.reported + ' 个槽位')
    acting.value = ''
    if (res) { drawerOpen.value = false; load() }
}

onMounted(load)
watch(() => store.refreshKey, load)
</script>

<template>
    <div>
        <div class="toolbar">
            <div class="search-box">
                <input v-model="search" class="input" placeholder="搜索柜机名称或编号">
            </div>
            <div class="seg">
                <button v-for="f in FILTERS" :key="f[0]" type="button" :data-filter="f[0]" :class="{ on: filter === f[0] }" @click="filter = f[0]">{{ f[1] }}</button>
            </div>
            <div class="spacer"></div>
            <span class="updated">柜机 {{ list.length }} 台 · 在线 {{ onlineCount }} · 可借充电宝 {{ borrowable }} 个 · 空槽 {{ emptySlots }} 个</span>
        </div>

        <template v-if="loading && !list.length">
            <div class="skeleton" style="height:180px"></div>
            <div class="skeleton" style="height:260px;margin-top:14px"></div>
        </template>

        <div v-else-if="error && !list.length" class="conn-error" style="margin:0">
            <b>加载失败</b><p>{{ error }}</p>
            <button class="btn btn-primary btn-sm" type="button" @click="load">重新加载</button>
        </div>

        <div v-else id="cabGrid" class="cab-grid">
            <div v-if="!filtered.length" class="panel" style="grid-column:1/-1">
                <PbEmpty icon="cabinet" title="没有符合条件的柜机" desc="换个关键词或筛选条件试试"/>
            </div>
            <div v-for="c in filtered" :key="c.cabinetNo" class="cab-mon" :data-cab="c.cabinetNo" @click="openDrawer(c)">
                <div class="cm-head">
                    <div>
                        <b>{{ c.name }}</b>
                        <span class="cm-no">{{ c.cabinetNo }} · 距中心 {{ fmtDistance(c.distance) }}</span>
                    </div>
                    <span class="badge" :class="isOnline(c.detail && c.detail.lastHeartbeat) ? 'badge-green' : 'badge-gray'">
                        <i class="dot" :class="{ 'dot-pulse': isOnline(c.detail && c.detail.lastHeartbeat) }"></i>{{ isOnline(c.detail && c.detail.lastHeartbeat) ? '在线' : '离线' }}
                    </span>
                </div>
                <div class="cm-slots">
                    <template v-if="c.detail">
                        <i v-for="s in c.detail.slots" :key="s.slotNo" :class="{ has: !s.empty }" :title="s.slotNo + ' 号槽' + (s.empty ? ' · 空槽' : ' · 充电宝 ' + s.baoId)">{{ s.slotNo }}</i>
                    </template>
                </div>
                <div class="cm-foot">
                    <span>可借 <b>{{ occ(c) == null ? '—' : occ(c) }}</b></span>
                    <span>空槽 <b>{{ c.detail ? c.detail.emptySlots : c.emptySlots }}</b></span>
                    <span>心跳 <b>{{ c.detail && c.detail.lastHeartbeat ? timeAgo(c.detail.lastHeartbeat) : '—' }}</b></span>
                    <span class="link-btn">查看详情 <PbIcon name="right" :size="13"/></span>
                </div>
            </div>
        </div>

        <el-drawer v-model="drawerOpen" :title="'柜机详情 · ' + currentNo" size="560px" destroy-on-close>
            <template v-if="current">
                <template v-if="!currentDetail">
                    <PbEmpty icon="alert" title="柜机详情加载失败" desc="请刷新页面后重试"/>
                </template>
                <template v-else>
                    <div class="drawer-head">
                        <div>
                            <h2>{{ currentDetail.name }}</h2>
                            <p>{{ currentDetail.cabinetNo }} · 坐标 {{ Number(currentDetail.lng).toFixed(4) }}, {{ Number(currentDetail.lat).toFixed(4) }} · 距国贸中心 {{ fmtDistance(current.distance) }}</p>
                        </div>
                        <span class="badge" :class="currentOnline ? 'badge-green' : 'badge-gray'">
                            <i class="dot" :class="{ 'dot-pulse': currentOnline }"></i>{{ currentOnline ? '在线' : '离线 / 心跳超时' }}
                        </span>
                    </div>
                    <div class="detail-metrics">
                        <div class="dm-item"><span>可借充电宝</span><b class="num">{{ occ(current) }}</b></div>
                        <div class="dm-item"><span>可还空槽</span><b class="num">{{ currentDetail.emptySlots }}</b></div>
                        <div class="dm-item"><span>槽位总数</span><b class="num">{{ currentDetail.slotTotal }}</b></div>
                        <div class="dm-item"><span>最后心跳</span><b style="font-size:13px">{{ currentDetail.lastHeartbeat ? timeAgo(currentDetail.lastHeartbeat) : '—' }}</b></div>
                    </div>
                    <div class="panel-head" style="padding:0 0 10px">
                        <h3><PbIcon name="cabinet" :size="16"/> 槽位明细</h3>
                        <span class="ph-sub">Redis Hash cab:slots:{{ currentDetail.cabinetNo }}</span>
                    </div>
                    <div class="slot-table">
                        <div v-for="s in currentDetail.slots" :key="s.slotNo" class="slot-cell" :class="s.empty ? 'empty' : 'has'">
                            <span class="sc-no">{{ s.slotNo }} 号槽</span>
                            <span class="sc-bao">{{ s.empty ? '空槽' : s.baoId }}</span>
                        </div>
                    </div>
                    <div class="form-actions">
                        <el-button type="primary" size="small" :loading="acting === 'heartbeat'" @click="heartbeat"><PbIcon v-if="acting !== 'heartbeat'" name="clock" :size="15"/> 上报心跳</el-button>
                        <el-button size="small" :loading="acting === 'snapshot'" @click="snapshot"><PbIcon v-if="acting !== 'snapshot'" name="server" :size="15"/> 上报全量快照</el-button>
                    </div>
                    <p class="sheet-note">「上报全量快照」取当前槽位明细整体上报，随后可在「兜底对账」里执行对账。</p>
                </template>
            </template>
        </el-drawer>
    </div>
</template>
