<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { PieChart, BarChart } from 'echarts/charts'
import { TitleComponent, TooltipComponent, LegendComponent, GridComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([PieChart, BarChart, TitleComponent, TooltipComponent, LegendComponent, GridComponent, CanvasRenderer])

const props = defineProps({
    option: { type: Object, required: true },
    height: { type: String, default: '220px' }
})

const el = ref(null)
let chart = null
let ro = null

function render() {
    if (!el.value) return
    if (!chart) chart = echarts.init(el.value)
    chart.setOption(props.option, true)
}

onMounted(() => {
    render()
    ro = new ResizeObserver(() => { if (chart) chart.resize() })
    ro.observe(el.value)
})

watch(() => props.option, render, { deep: true })

onBeforeUnmount(() => {
    if (ro) ro.disconnect()
    if (chart) { chart.dispose(); chart = null }
})
</script>

<template>
    <div ref="el" :style="{ height, width: '100%' }"></div>
</template>
