<script setup>
import { computed } from 'vue'
import { PATHS } from '../icons'

const props = defineProps({
    name: { type: String, required: true },
    size: { type: [Number, String], default: 18 }
})

const html = computed(() =>
    `<svg viewBox="0 0 24 24" width="${props.size}" height="${props.size}" fill="none" stroke="currentColor" `
    + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + (PATHS[props.name] || '') + '</svg>'
)
</script>

<template>
    <span class="pb-ico" v-html="html"></span>
</template>
