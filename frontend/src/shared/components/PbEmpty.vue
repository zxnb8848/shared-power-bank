<script setup>
import PbIcon from './PbIcon.vue'

defineProps({
    icon: { type: String, default: 'info' },
    title: { type: String, default: '' },
    desc: { type: String, default: '' }
})
</script>

<template>
    <div class="empty">
        <div class="empty-ico"><PbIcon :name="icon" :size="30"/></div>
        <b>{{ title }}</b>
        <p v-if="desc">{{ desc }}</p>
        <slot/>
    </div>
</template>
