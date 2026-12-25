<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PbIcon from '../shared/components/PbIcon.vue'
import { fmtTime } from '../shared/format'
import { NAV } from './router'
import { useAdminStore } from './stores/admin'

const route = useRoute()
const store = useAdminStore()

const nav = NAV.map(r => ({ name: r.name, path: r.path, title: r.meta.title, icon: r.meta.icon }))
const updated = ref('')

watch(() => route.fullPath, () => {
    updated.value = '更新于 ' + fmtTime(new Date())
}, { immediate: true })

function refresh() {
    store.bumpRefresh()
}
</script>

<template>
    <div class="admin-shell">
        <aside class="sidebar">
            <router-link class="side-brand" to="/overview">
                <span class="side-logo"><PbIcon name="bolt" :size="20"/></span>
                <span><b>满电运营后台</b><small>POWERBANK CONSOLE</small></span>
            </router-link>
            <nav id="sideNav" class="side-nav" aria-label="后台导航">
                <router-link v-for="n in nav" :key="n.name" :to="n.path" :data-nav="n.name" :class="{ on: route.name === n.name }">
                    <PbIcon :name="n.icon" :size="18"/> {{ n.title }}
                </router-link>
            </nav>
            <div class="side-foot">
                <a class="side-link" href="index.html"><PbIcon name="user" :size="15"/>用户端 H5</a>
                <a class="side-link" href="debug.html"><PbIcon name="tool" :size="15"/>联调台</a>
                <p>Vue 3 · Element Plus · ECharts<br>Spring Boot 3.2.5 · MySQL 8 · Redis</p>
            </div>
        </aside>

        <div class="main">
            <header class="admin-top">
                <div>
                    <h1 id="pageTitle">{{ route.meta.title }}</h1>
                    <p id="pageSub">{{ route.meta.sub }}</p>
                </div>
                <div class="top-actions">
                    <span id="lastUpdated" class="updated">{{ updated }}</span>
                    <el-button id="btnRefresh" size="small" @click="refresh"><PbIcon name="refresh" :size="15"/> 刷新</el-button>
                </div>
            </header>
            <main id="content" class="content">
                <router-view v-slot="{ Component }">
                    <component :is="Component" :key="route.name"/>
                </router-view>
            </main>
        </div>
    </div>
</template>
