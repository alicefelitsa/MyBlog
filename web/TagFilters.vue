<script setup>
import { ref, watch } from "vue";
import { ChevronDown } from "lucide-vue-next";
const props = defineProps({ tags: Array, styles: Map, selected: String });
defineEmits(["select"]);

const list = ref(null);
const expanded = defineModel("expanded", { default: false });
const foldedHeight = ref(0);
const fullHeight = ref(0);

// Measure the full flex layout even when its parent clips the extra rows.
watch([list, () => props.selected, () => props.tags], ([el], _, onCleanup) => {
  if (!el) return;
  function measure() {
    const buttons = Array.from(el.children);
    const rows = [...new Set(buttons.map(button => button.offsetTop))].sort((a, b) => a - b);
    fullHeight.value = el.offsetHeight;
    if (rows.length <= 2) expanded.value = false;
    foldedHeight.value = rows.length > 2 ? rows[2] - parseFloat(getComputedStyle(el).rowGap) : 0;
    const extra = buttons.filter(button => rows.length > 2 && button.offsetTop >= rows[2]);
    const hidden = new Set(extra);
    for (const button of buttons) button.classList.toggle("extra-tag", hidden.has(button));
  }
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(el);
  for (const button of el.children) observer.observe(button);
  onCleanup(() => observer.disconnect());
}, { flush: "post" });
</script>

<template>
  <div v-if="tags.length || selected" class="tag-panel" :class="{ folded: !expanded && foldedHeight }">
    <div class="tag-window" :style="{ maxHeight: foldedHeight ? (expanded ? fullHeight : foldedHeight) + 'px' : undefined }">
      <div ref="list" id="article-tags" class="taglist tag-filters" role="group" aria-label="按标签筛选">
        <button :aria-pressed="!selected" @click="$emit('select', '')">全部标签</button>
        <button
          v-for="tag in tags"
          :key="tag"
          :style="styles.get(tag)"
          :aria-pressed="selected === tag"
          @click="$emit('select', selected === tag ? '' : tag)"
        >
          <span aria-hidden="true">#</span> {{ tag }}
        </button>
      </div>
    </div>
    <button v-if="foldedHeight" class="tag-toggle" aria-controls="article-tags"
      :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? "收起" : "展开全部标签" }} <ChevronDown :size="16" />
    </button>
  </div>
</template>
