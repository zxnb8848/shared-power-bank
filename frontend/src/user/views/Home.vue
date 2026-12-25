<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import PbEmpty from '../../shared/components/PbEmpty.vue'
import { api } from '../../shared/api'
import { CITY_CENTER } from '../../shared/constants'
import { fmtDistance, fmtTime } from '../../shared/format'
import { useUserStore } from '../stores/user'

const user = useUserStore()

const RADII = [300, 500, 800, 1500]
const radius = ref(800)
const keyword = ref('')
const view = ref('list')
const list = ref(null)
const loading = ref(true)
const error = ref('')
const updatedAt = ref('')
const mapSel = ref(null)

const stats = computed(() => {
    const l = list.value || []
    return {
        cab: l.filter(c => c.occupied > 0).length,
        bao: l.reduce((s, c) => s + (c.occupied || 0), 0),
        empty: l.reduce((s, c) => s + (c.empty || 0), 0)
    }
})

// 关键字过滤（名称或编号包含即可）；收藏的柜机排在前面，其余保持按距离排序
const filtered = computed(() => {
    const kw = keyword.value.trim().toLowerCase()
    return (list.value || [])
        .filter(c => !kw || String(c.name || '').toLowerCase().includes(kw) || String(c.cabinetNo || '').toLowerCase().includes(kw))
        .slice()
        .sort((a, b) => (user.isFav(b.cabinetNo) ? 1 : 0) - (user.isFav(a.cabinetNo) ? 1 : 0))
})

function occ(c) {
    return c.occupied == null ? Math.max(0, c.slotTotal - c.empty) : c.occupied
}

function cabTone(c) {
    const o = occ(c)
    if (o <= 0) return 'full'
    if (o <= 4) return 'low'
    return 'ok'
}

function distNum(d) {
    return fmtDistance(d).replace(/ (m|km)$/, '')
}

function distUnit(d) {
    return fmtDistance(d).endsWith('km') ? 'km' : 'm'
}

async function load(showSkeleton = true) {
    if (showSkeleton) loading.value = true
    error.value = ''
    try {
        const nearby = await api.nearby(radius.value, true)
        const arr = nearby || []
        const details = await Promise.all(arr.map(c => api.cabinet(c.cabinetNo).catch(() => null)))
        const dmap = {}
        details.forEach(d => { if (d) dmap[d.cabinetNo] = d })
        list.value = arr.map(c => {
            const d = dmap[c.cabinetNo]
            const slots = d ? d.slots : null
            const occupied = slots ? slots.filter(s => !s.empty).length : null
            return {
                ...c,
                slots,
                occupied,
                slotTotal: d ? d.slotTotal : (slots ? slots.length : 12),
                empty: d ? d.emptySlots : c.emptySlots,
                lastHeartbeat: d ? d.lastHeartbeat : null
            }
        })
        updatedAt.value = fmtTime(new Date())
    } catch (e) {
        error.value = e.message || '未知错误'
    } finally {
        loading.value = false
    }
}

function setRadius(r) {
    radius.value = r
    load(true)
}

function onFav(cabinetNo) {
    const added = user.toggleFav(cabinetNo)
    ElMessage({ message: added ? '已收藏，会排在列表前面' : '已取消收藏', type: 'success', duration: 1800 })
}

/* ---------- 示意地图（按经纬度相对位置摆放） ---------- */
const mapData = computed(() => {
    const l = filtered.value
    if (!l.length) return null
    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity
    l.forEach(c => {
        minLng = Math.min(minLng, Number(c.lng)); maxLng = Math.max(maxLng, Number(c.lng))
        minLat = Math.min(minLat, Number(c.lat)); maxLat = Math.max(maxLat, Number(c.lat))
    })
    const spanLng = (maxLng - minLng) || 0.004
    const spanLat = (maxLat - minLat) || 0.004
    const pos = (lng, lat) => ({ x: 12 + 76 * ((Number(lng) - minLng) / spanLng), y: 14 + 58 * (1 - (Number(lat) - minLat) / spanLat) })
    const pins = l.map(c => {
        const p = pos(c.lng, c.lat)
        return { c, x: p.x, y: p.y, tone: cabTone(c), occ: occ(c) }
    })
    const me = pos(CITY_CENTER.lng, CITY_CENTER.lat)
    const sel = l.find(c => c.cabinetNo === mapSel.value) || l[0]
    return { pins, me, sel, selOcc: occ(sel) }
})

watch(filtered, l => {
    if (l.length && (!mapSel.value || !l.some(c => c.cabinetNo === mapSel.value))) {
        mapSel.value = l[0].cabinetNo
    }
}, { immediate: true })

onMounted(() => {
    load(true)
    user.refreshActive()
})
</script>

<template>
    <div>
        <section class="hero">
            <div class="hero-eyebrow"><i></i>{{ CITY_CENTER.name }} · 免押金</div>
            <h1>随借随还<br><em>满电出发</em></h1>
            <p class="hero-sub">2 元 / 30 分钟 · 时长券立减 · 封顶 20 元</p>
            <div class="hero-visual"><div class="battery"><i></i><i></i><i></i><i></i></div><div class="bolt-float"><PbIcon name="bolt" :size="18"/></div></div>
            <div class="hero-stats">
                <div class="hstat"><b>{{ list ? stats.cab : '—' }}</b><span>可借柜机</span></div>
                <div class="hstat"><b>{{ list ? stats.bao : '—' }}</b><span>可借充电宝</span></div>
                <div class="hstat"><b>{{ list ? stats.empty : '—' }}</b><span>可还空槽</span></div>
            </div>
        </section>

        <router-link v-if="user.activeOrder" class="notice ok" to="/return" style="text-decoration:none">
            <PbIcon name="bolt" :size="16"/>
            <span style="flex:1">有进行中的订单（{{ user.activeOrder.status === 'RENTING' ? '租借中' : '待归还确认' }}）· 充电宝 {{ user.activeOrder.baoId }}</span>
            <b>去归还 →</b>
        </router-link>

        <div class="loc-row">
            <div class="loc"><PbIcon name="pin" :size="15"/> {{ CITY_CENTER.name }}<small>· 国贸地铁站附近</small></div>
            <span class="updated">{{ updatedAt ? '更新于 ' + updatedAt : '' }}</span>
        </div>

        <div class="search-row">
            <input id="homeSearch" v-model="keyword" class="search-input" type="search" autocomplete="off" placeholder="搜索柜机名称或编号，例如 银泰 / C003">
        </div>

        <div class="chips">
            <button v-for="r in RADII" :key="r" class="chip" :class="{ on: radius === r }" type="button" @click="setRadius(r)">
                {{ r < 1000 ? r + ' m 内' : (r / 1000) + ' km 内' }}
            </button>
        </div>

        <div class="home-tools">
            <div class="seg">
                <button type="button" :class="{ on: view === 'list' }" @click="view = 'list'"><PbIcon name="list" :size="13"/>列表</button>
                <button type="button" :class="{ on: view === 'map' }" @click="view = 'map'"><PbIcon name="map" :size="13"/>地图</button>
            </div>
            <button class="link-btn" type="button" @click="load(false)"><PbIcon name="refresh" :size="13"/>刷新</button>
        </div>

        <div id="homeBody">
            <template v-if="loading">
                <div v-for="i in 3" :key="i" class="skeleton" style="height:118px;margin-bottom:10px;border-radius:6px"></div>
            </template>

            <div v-else-if="error" class="conn-error">
                <b>加载失败</b><p>{{ error }}</p>
                <button class="btn btn-primary btn-sm" type="button" @click="load(true)">重新加载</button>
            </div>

            <PbEmpty v-else-if="!(list || []).length" icon="pin" title="该范围内暂无柜机" desc="把搜索半径调大一些试试，或者点右上角刷新">
                <button class="btn btn-ghost btn-sm" type="button" @click="setRadius(1500)">扩大到 1.5 km</button>
            </PbEmpty>

            <PbEmpty v-else-if="!filtered.length" icon="search" title="没有找到匹配的柜机" :desc="'当前范围共 ' + list.length + ' 台柜机，换个名称或编号试试，例如 C003'">
                <button id="clearKeyword" class="btn btn-outline btn-sm" type="button" @click="keyword = ''">清空搜索</button>
            </PbEmpty>

            <template v-else-if="view === 'map' && mapData">
                <div class="map-card">
                    <div class="map-grid"></div>
                    <div class="map-road r1"></div>
                    <div class="map-road r2"></div>
                    <div class="map-road r3"></div>
                    <div class="map-me" :style="{ left: mapData.me.x + '%', top: mapData.me.y + '%' }" title="我的位置"></div>
                    <button
                        v-for="p in mapData.pins" :key="p.c.cabinetNo"
                        class="map-pin" :class="[p.tone, { on: p.c.cabinetNo === mapSel }]"
                        type="button" :data-pin="p.c.cabinetNo"
                        :style="{ left: p.x + '%', top: p.y + '%' }"
                        @click="mapSel = p.c.cabinetNo"
                    >
                        <span class="pin-body"><PbIcon name="bolt" :size="12"/><span class="num">{{ p.occ }}</span></span>
                        <span class="pin-label">{{ p.c.name }}</span>
                    </button>
                    <div class="map-tip">
                        <div>
                            <b>{{ mapData.sel.name }}</b>
                            <span>{{ mapData.sel.cabinetNo }} · 距你 {{ fmtDistance(mapData.sel.distance) }} · 可借 {{ mapData.selOcc }} · 可还 {{ mapData.sel.empty }}</span>
                        </div>
                        <router-link class="btn btn-dark btn-sm" :to="'/cabinet/' + mapData.sel.cabinetNo">查看 <PbIcon name="right" :size="13"/></router-link>
                    </div>
                </div>
                <p class="sheet-note" style="margin:8px 2px 0">示意图按柜机经纬度相对位置绘制，圆点内数字为该柜机当前可借充电宝数量。</p>
            </template>

            <div v-else class="cab-list">
                <router-link v-for="c in filtered" :key="c.cabinetNo" class="cab-card" :to="'/cabinet/' + c.cabinetNo">
                    <div class="cab-main">
                        <div class="cab-ico"><PbIcon name="cabinet" :size="22"/></div>
                        <div class="cab-info">
                            <div class="cab-name">{{ c.name }}<span class="cab-no">{{ c.cabinetNo }}</span></div>
                            <div class="cab-sub">距你 {{ fmtDistance(c.distance) }} · 共 {{ c.slotTotal }} 个槽位</div>
                        </div>
                        <div class="cab-dist"><b class="num">{{ distNum(c.distance) }}</b><span>{{ distUnit(c.distance) }}</span></div>
                    </div>
                    <div class="mini-slots" title="槽位占用示意">
                        <template v-if="c.slots && c.slots.length">
                            <i v-for="s in c.slots" :key="s.slotNo" :class="{ has: !s.empty }"></i>
                        </template>
                        <template v-else>
                            <i v-for="i in c.slotTotal" :key="i" :class="{ has: i <= occ(c) }"></i>
                        </template>
                    </div>
                    <div class="cab-foot">
                        <div class="cab-tags">
                            <span v-if="occ(c) > 0" class="tag ok">可借 {{ occ(c) }} 个</span>
                            <span v-else class="tag off">暂无余宝</span>
                            <span v-if="c.empty > 0" class="tag">可还 {{ c.empty }} 槽</span>
                            <span v-else class="tag warn">已满 · 暂不可还</span>
                        </div>
                        <div class="cab-ops">
                            <span class="cab-fav" :class="{ on: user.isFav(c.cabinetNo) }" :data-fav="c.cabinetNo" role="button" @click.prevent.stop="onFav(c.cabinetNo)">
                                {{ user.isFav(c.cabinetNo) ? '★ 已收藏' : '☆ 收藏' }}
                            </span>
                            <span v-if="occ(c) > 0" class="cab-go">去借宝 <PbIcon name="right" :size="13"/></span>
                            <span v-else class="cab-go disabled">查看柜机 <PbIcon name="right" :size="13"/></span>
                        </div>
                    </div>
                </router-link>
            </div>
        </div>
    </div>
</template>
