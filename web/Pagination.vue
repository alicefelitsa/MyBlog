<script setup>
import { computed } from "vue";
import { ArrowLeft, ArrowRight } from "lucide-vue-next";
const props = defineProps({ page: Number, pages: Number, label: String });
defineEmits(["change"]);
const numbers = computed(() => {
  const start = Math.max(1, Math.min(props.page - 2, props.pages - 4));
  return Array.from({ length: Math.min(5, props.pages) }, (_, i) => start + i);
});
</script>
<template>
  <div v-if="pages > 1" class="post-pages" role="navigation" :aria-label="label">
    <button aria-label="上一页" :disabled="page <= 1" @click="$emit('change', page - 1)"><ArrowLeft :size="18" /></button>
    <button v-for="n in numbers" :key="n" :aria-label="'第 ' + n + ' 页'"
      :aria-current="n === page ? 'page' : undefined" @click="$emit('change', n)">{{ n }}</button>
    <button aria-label="下一页" :disabled="page >= pages" @click="$emit('change', page + 1)"><ArrowRight :size="18" /></button>
    <span aria-live="polite"><slot />第 {{ page }} / {{ pages }} 页</span>
  </div>
</template>
