<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import PbIcon from '../../shared/components/PbIcon.vue'
import { api } from '../../shared/api'
import { fmtDateTime } from '../../shared/format'
import { useMetaStore } from '../../shared/stores/meta'
import { useAdminStore } from '../stores/admin'

const meta = useMetaStore()
const store = useAdminStore()

const loading = ref(true)
const cabs = ref([])
const busy = ref('')

const form = reactive({ cab: '', slot: 0, bao: '' })
const cb = reactive({ orderNo: '', cab: '', slot: '', bao: '' })

const cabOptions = computed(() => cabs.value.map(c => ({ value: c.cabinetNo, label: c.cabinetNo + ' · ' + c.name })))

async function load() {
    loading.value = true
    try {
        const index = await meta.loadIndex(true).catch(() => null)
        cabs.value = index ? Object.values(index).sort((a, b) => a.cabinetNo.localeCompare(b.cabinetNo)) : []
        if (cabs.value.length) {
            if (!form.cab) form.cab = cabs.value[0].cabinetNo
            if (!cb.cab) cb.cab = cabs.value[0].cabinetNo
        }
    } finally {
        loading.value = false
    }
}

async function slotReport() {
    const slot = Number(form.slot)
    if (!Number.isInteger(slot) || slot < 0) return ElMessage.warning('槽位号需为非负整数')
    const baoRaw = String(form.bao || '').trim()
    busy.value = 'slot'
    const no = form.cab
    const res = await store.execAction('上报单槽',
        () => api.mockSlotReport(no, { slotNo: slot, baoId: baoRaw ? Number(baoRaw) : null }),
        r => '柜机 ' + no + ' 已上报单槽（reported=' + r.reported + '）')
    busy.value = ''
    if (res) ElMessage.success('已上报：' + no + ' 槽位 ' + slot + (baoRaw ? ' · 充电宝 ' + baoRaw : ' · 空槽'))
}

async function heartbeat() {
    busy.value = 'heartbeat'
    const no = form.cab
    await store.execAction('上报心跳', () => api.mockHeartbeat(no), r => '柜机 ' + r.cabinetNo + ' 心跳时间已更新')
    busy.value = ''
}

async function snapshot() {
    busy.value = 'snapshot'
    const no = form.cab
    await store.execAction('上报全量快照',
        async () => {
            const d = await api.cabinet(no)
            const slots = d.slots.map(s => ({ slotNo: s.slotNo, baoId: s.baoId }))
            return api.mockSnapshot(no, { slots })
        },
        r => '已上报 ' + r.reported + ' 个槽位')
    busy.value = ''
}

async function sendCallback() {
    const orderNo = String(cb.orderNo || '').trim()
    if (!orderNo) return ElMessage.warning('请输入订单号')
    const slotRaw = String(cb.slot || '').trim()
    const baoRaw = String(cb.bao || '').trim()
    const body = { orderNo, cabinetNo: cb.cab, slotNo: slotRaw ? Number(slotRaw) : null, baoId: baoRaw ? Number(baoRaw) : null }
    busy.value = 'callback'
    const res = await store.execAction('还宝回调', () => api.returnCallback(body),
        r => r.dropped ? 'dropped=true：回调被故障注入丢弃，订单停在 WAIT_RETURN' : 'dropped=false：订单已结单，状态 ' + (r.ticket && r.ticket.status))
    busy.value = ''
    if (res && res.dropped) ElMessage({ message: '回调被丢弃（dropped=true），订单会停在「待归还确认」', type: 'warning', duration: 3200 })
}

onMounted(load)
</script>

<template>
    <div>
        <div class="hint-line">
            <PbIcon name="info" :size="15"/>
            <span>本页直接调用 <b class="mono">/api/mock/cabinet/**</b> 模拟柜机侧行为：心跳、单槽 / 全量快照上报、还宝回调，用于演示兜底对账与故障注入。</span>
        </div>

        <div class="mock-grid">
            <div class="panel">
                <div class="panel-head"><h3><PbIcon name="cabinet" :size="16"/> 柜机上报</h3><span class="ph-sub">/api/mock/cabinet/{no}/*</span></div>
                <div class="panel-body">
                    <div class="form-grid">
                        <div class="field">
                            <label>柜机</label>
                            <el-select id="mockCab" v-model="form.cab" :disabled="loading" style="width:100%">
                                <el-option v-for="o in cabOptions" :key="o.value" :label="o.label" :value="o.value"/>
                            </el-select>
                        </div>
                        <div class="field">
                            <label>槽位号（0-11）</label>
                            <el-input id="mockSlot" v-model="form.slot" inputmode="numeric"/>
                        </div>
                        <div class="field full">
                            <label>充电宝 ID（留空表示空槽）</label>
                            <el-input id="mockBao" v-model="form.bao" inputmode="numeric" placeholder="例如 1001"/>
                        </div>
                    </div>
                    <div class="form-actions">
                        <el-button id="btnSlotReport" type="primary" size="small" :loading="busy === 'slot'" @click="slotReport">上报单槽</el-button>
                        <el-button id="btnHeartbeat" size="small" :loading="busy === 'heartbeat'" @click="heartbeat">上报心跳</el-button>
                        <el-button id="btnSnapshot" size="small" :loading="busy === 'snapshot'" @click="snapshot">上报全量快照</el-button>
                    </div>
                    <p class="sheet-note">「上报全量快照」会读取该柜机当前槽位明细并整体上报，供「快照对账」使用。</p>
                </div>
            </div>

            <div class="panel">
                <div class="panel-head"><h3><PbIcon name="plug" :size="16"/> 还宝回调模拟</h3><span class="ph-sub">/api/mock/cabinet/return-callback</span></div>
                <div class="panel-body">
                    <div class="form-grid">
                        <div class="field full">
                            <label>订单号</label>
                            <el-input id="cbOrderNo" v-model="cb.orderNo" class="mono" placeholder="R2026..."/>
                        </div>
                        <div class="field">
                            <label>柜机</label>
                            <el-select id="cbCab" v-model="cb.cab" :disabled="loading" style="width:100%">
                                <el-option v-for="o in cabOptions" :key="o.value" :label="o.label" :value="o.value"/>
                            </el-select>
                        </div>
                        <div class="field">
                            <label>槽位号（可空）</label>
                            <el-input id="cbSlot" v-model="cb.slot" inputmode="numeric" placeholder="留空按订单已分配槽位"/>
                        </div>
                        <div class="field full">
                            <label>充电宝 ID（可空）</label>
                            <el-input id="cbBao" v-model="cb.bao" inputmode="numeric" placeholder="回调被丢弃时用于上报槽位"/>
                        </div>
                    </div>
                    <div class="form-actions">
                        <el-button id="btnCallback" type="primary" size="small" :loading="busy === 'callback'" @click="sendCallback">发送还宝回调</el-button>
                    </div>
                    <p class="sheet-note">故障注入由后端 <b class="mono">application.yml</b> 的 <b class="mono">powerbank.mock.drop-rate</b> 控制（默认 0）。设为 0.3 重启后，约 30% 回调被丢弃，订单停在 WAIT_RETURN，可到「兜底对账」体验自动结单。</p>
                </div>
            </div>
        </div>

        <div class="panel result-panel">
            <div class="panel-head"><h3><PbIcon name="doc" :size="16"/> 最近一次执行结果</h3></div>
            <div id="mockResult" class="panel-body">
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
    </div>
</template>
