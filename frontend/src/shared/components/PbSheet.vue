<script setup>
import { ElDialog } from 'element-plus'

const open = defineModel({ type: Boolean, default: false })
defineProps({
    title: { type: String, default: '' }
})
</script>

<template>
    <el-dialog
        v-model="open"
        :title="title"
        class="pb-sheet"
        modal-class="overlay-sheet"
        width="min(100%, 460px)"
        append-to-body
        destroy-on-close
    >
        <slot/>
    </el-dialog>
</template>
