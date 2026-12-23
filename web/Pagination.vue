<script setup>
import { computed, ref, onUnmounted } from "vue";
import { ArrowLeft, ArrowRight } from "lucide-vue-next";
const props = defineProps({ page: Number, pages: Number, label: String, expanded: Boolean });
defineEmits(["change"]);
const desktop = window.matchMedia("(min-width: 920px)");
const wide = ref(desktop.matches);
const resize = () => { wide.value = desktop.matches; };
desktop.addEventListener("change", resize);
onUnmounted(() => desktop.removeEventListener("change", resize));
const extended = computed(() => props.expanded && wide.value);
const numbers = computed(() => {
  const radius = extended.value ? 5 : 2;
  const length = Math.min(radius * 2 + 1, props.pages);
  const start = Math.max(1, Math.min(props.page - radius, props.pages - length + 1));
  return Array.from({ length }, (_, i) => start + i);
});
</script>
<template>
  <div v-if="pages > 1" class="post-pages" role="navigation" :aria-label="label">
    <button v-if="extended" class="page-edge" :disabled="page <= 1" @click="$emit('change', 1)">首页</button>
    <button aria-label="上一页" :disabled="page <= 1" @click="$emit('change', page - 1)"><ArrowLeft :size="18" /></button>
    <button v-for="n in numbers" :key="n" :aria-label="'第 ' + n + ' 页'"
      :aria-current="n === page ? 'page' : undefined" @click="$emit('change', n)">{{ n }}</button>
    <button aria-label="下一页" :disabled="page >= pages" @click="$emit('change', page + 1)"><ArrowRight :size="18" /></button>
    <button v-if="extended" class="page-edge" :disabled="page >= pages" @click="$emit('change', pages)">尾页</button>
    <span aria-live="polite"><slot />第 {{ page }} / {{ pages }} 页</span>
  </div>
</template>
