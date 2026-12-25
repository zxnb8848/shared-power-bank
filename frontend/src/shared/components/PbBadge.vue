<script setup>
import { computed } from 'vue'
import { ORDER_STATUS, COUPON_STATUS } from '../constants'

const props = defineProps({
    /** order | coupon */
    type: { type: String, default: 'order' },
    status: { type: String, default: '' }
})

const info = computed(() => {
    const map = props.type === 'coupon' ? COUPON_STATUS : ORDER_STATUS
    return map[props.status] || { label: props.status || '未知', cls: 'badge-gray' }
})
</script>

<template>
    <span class="badge" :class="info.cls">{{ info.label }}</span>
</template>
