<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PbIcon from '../shared/components/PbIcon.vue'
import PbSheet from '../shared/components/PbSheet.vue'
import { USER_TABS } from '../shared/constants'
import { useUserStore } from './stores/user'
import { useUiStore } from './stores/ui'

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const ui = useUiStore()

const brandBar = computed(() => ['home', 'orders', 'coupons', 'me'].includes(route.name))
const hideTab = computed(() => !!route.meta.sub)

const uidDraft = ref('')
const uidPresets = ['2001', '3001', '4001', '5001']

function openUserSheet() {
    uidDraft.value = user.uid
    ui.sheetUser = true
}

function applyUser() {
    const clean = String(uidDraft.value || '').replace(/\D/g, '')
    if (!clean) {
        ElMessage.warning('请输入数字用户 ID')
        return
    }
    user.switchUser(clean)
    ui.sheetUser = false
    ElMessage.success('已切换为用户 ' + clean)
}

function goBack() {
    if (window.history.state && window.history.state.back) router.back()
    else router.push('/home')
}

// 每次路由变化刷新「是否有进行中订单」，用于底部订单 tab 的小红点
watch(() => route.fullPath, () => { user.refreshActive() }, { immediate: true })
</script>

<template>
    <div class="app" :class="{ 'no-tab': hideTab }">
        <header class="topbar">
            <template v-if="brandBar">
                <div class="brand">
                    <div class="brand-mark"><PbIcon name="bolt" :size="20"/></div>
                    <div class="brand-text"><b>满电</b><span>共享充电宝 · 随借随还</span></div>
                </div>
                <button class="user-chip" id="userChip" type="button" @click="openUserSheet">
                    <span class="ava">{{ user.uid.slice(-2) }}</span>ID {{ user.uid }}<PbIcon name="swap" :size="13"/>
                </button>
            </template>
            <template v-else>
                <button class="icon-btn" id="backBtn" type="button" aria-label="返回" @click="goBack"><PbIcon name="back" :size="18"/></button>
                <div class="sub-title">{{ route.meta.title }}<small v-if="route.meta.subtitle">{{ route.meta.subtitle }}</small></div>
                <div style="display:flex;justify-content:flex-end;width:36px"></div>
            </template>
        </header>

        <main class="view" id="view">
            <router-view v-slot="{ Component }">
                <component :is="Component" :key="route.fullPath"/>
            </router-view>
        </main>

        <nav v-show="!hideTab" class="tabbar" id="tabbar" aria-label="主导航">
            <router-link v-for="t in USER_TABS" :key="t.key" class="tab" :class="{ on: route.name === t.key }" :to="t.to">
                <span class="tab-ico"><PbIcon :name="t.icon" :size="21"/></span>{{ t.label }}
                <i v-if="t.key === 'orders' && user.activeOrder" class="tab-dot"></i>
            </router-link>
        </nav>

        <PbSheet v-model="ui.sheetUser" title="切换用户身份">
            <p class="sheet-note" style="margin-top:0">本项目未接入登录，用户身份用本地保存的 userId 区分。切换后，订单、优惠券都会按新用户重新加载。</p>
            <div class="field" style="margin-top:12px">
                <label>用户 ID（仅数字）</label>
                <el-input id="uidInput" v-model="uidDraft" inputmode="numeric" autocomplete="off" placeholder="例如 2001" @keyup.enter="applyUser"/>
            </div>
            <div class="uid-presets">
                <button v-for="id in uidPresets" :key="id" class="chip" :class="{ on: uidDraft === id }" type="button" @click="uidDraft = id">{{ id }}</button>
            </div>
            <div class="pb-dialog-actions">
                <el-button @click="ui.sheetUser = false">取消</el-button>
                <el-button type="primary" data-act="ok" @click="applyUser">切换用户</el-button>
            </div>
        </PbSheet>
    </div>
</template>
