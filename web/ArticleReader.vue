<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { ChevronDown, List } from "lucide-vue-next";
import { md } from "./markdown.js";
import RelatedPosts from "./RelatedPosts.vue";

const props = defineProps({ body: String, related: Array });
const mobile = window.matchMedia("(max-width: 900px)");
const narrow = ref(mobile.matches);
const resize = () => { narrow.value = mobile.matches; };
mobile.addEventListener("change", resize);
onUnmounted(() => mobile.removeEventListener("change", resize));
const html = computed(() => md.render(props.body));
const content = ref(null);
const list = ref(null);
const entries = ref([]);
const active = ref(0);
const open = ref(false);
let headings = [];
let frame, observer;

function update() {
  frame = null;
  // Use the last heading above the reading line, even between widely spaced sections.
  const line = Math.max(90, Math.min(160, innerHeight * 0.2));
  let low = 0, high = headings.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (headings[mid].getBoundingClientRect().top <= line) low = mid + 1;
    else high = mid;
  }
  active.value = Math.max(0, low - 1);
}
function schedule() {
  if (frame == null) frame = requestAnimationFrame(update);
}
watch([active, open], () => {
  const box = list.value;
  const item = box?.children[active.value];
  if (!item || !box.clientHeight) return;
  const delta = item.getBoundingClientRect().top - box.getBoundingClientRect().top;
  if (delta < 0) box.scrollTop += delta;
  else if (delta + item.offsetHeight > box.clientHeight)
    box.scrollTop += delta + item.offsetHeight - box.clientHeight;
}, { flush: "post" });

onMounted(async () => {
  headings = [...content.value.querySelectorAll("h1,h2,h3,h4,h5,h6")]
    .filter(el => el.textContent.trim());
  if (!headings.length) return;
  const base = Math.min(...headings.map(el => Number(el.tagName[1])));
  entries.value = headings.map((el, index) => {
    el.id = "section-" + (index + 1);
    return { id: el.id, title: el.textContent.trim(), depth: Number(el.tagName[1]) - base };
  });
  await nextTick();
  if (history.state?.top == null)
    headings.find(el => "#" + el.id === location.hash)?.scrollIntoView();
  observer = new ResizeObserver(schedule);
  observer.observe(content.value);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  update();
});
onUnmounted(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
  window.removeEventListener("scroll", schedule);
  window.removeEventListener("resize", schedule);
});
</script>

<template>
  <div :class="{ reader: entries.length || related.length }">
    <div class="reader-side" v-if="entries.length || (!narrow && related.length)">
      <aside v-if="entries.length" class="outline" aria-label="文章目录" @keydown.esc="open = false">
        <strong><List :size="19" />文章目录</strong>
        <button :aria-expanded="open" aria-controls="sections" @click="open = !open">
          <List :size="18" />目录<span>{{ entries[active].title }}</span><ChevronDown :size="18" />
        </button>
        <div id="sections" ref="list" :class="{ expanded: open }">
          <a v-for="(entry, index) in entries" :key="entry.id"
            :href="'#' + entry.id" :aria-current="index === active ? 'location' : undefined"
            :style="{ paddingLeft: 14 + entry.depth * 12 + 'px' }" @click="open = false"
          >{{ entry.title }}</a>
        </div>
      </aside>
      <RelatedPosts v-if="!narrow && related.length" :posts="related" />
    </div>
    <div class="inner">
      <div class="body" ref="content" v-html="html" />
      <RelatedPosts v-if="narrow && related.length" :posts="related" />
      <slot />
    </div>
  </div>
</template>

<style scoped>
.reader {
  display: grid;
  grid-template-columns: minmax(0, 760px) minmax(205px, 250px);
  gap: 5%;
  margin: var(--section-space) auto 0;
  align-items: start;
}
.reader > .inner { grid-area: 1 / 1; width: 100%; min-width: 0; margin: 0 auto; }
.reader .body, .reader .body :deep(> :first-child) { margin-top: 0; }
.body :deep(:is(h1,h2,h3,h4,h5,h6)) { scroll-margin-top: 76px; }
.reader-side {
  grid-area: 1 / 2;
  position: sticky;
  top: 28px;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-height: calc(100dvh - 56px);
}
.outline {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 18px 16px;
  border: 2px solid var(--ink);
  border-radius: 18px;
  background: var(--card);
  box-shadow: 4px 4px var(--ink);
}
.outline strong, .outline button { display: flex; gap: 9px; align-items: center; }
.outline strong { margin: 0 0 14px 4px; }
.outline button { display: none; }
#sections { max-height: calc(100dvh - 140px); overflow-y: auto; scrollbar-width: thin; }
.outline a {
  display: block;
  padding: 9px 8px;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
  border-left: 3px solid var(--line);
}
.outline a:hover { color: var(--ink); }
.outline a[aria-current] {
  border-color: #ef7998;
  background: #ef799821;
  border-radius: 0 9px 9px 0;
  color: var(--ink);
  font-weight: bold;
}
@media (max-width: 900px) {
  .reader { display: block; max-width: 760px; margin-top: 24px; }
  .reader-side { top: 8px; margin-bottom: 24px; max-height: none; }
  .outline { padding: 0; border-radius: 14px; box-shadow: 2px 2px var(--ink); }
  .outline strong, #sections { display: none; }
  .outline button { display: flex; width: 100%; padding: 12px; white-space: nowrap; }
  .outline button span { flex: 1; text-align: left; overflow: hidden; text-overflow: ellipsis; font-size: 14px; color: var(--muted); }
  #sections.expanded {
    display: block;
    position: absolute;
    inset: calc(100% + 6px) -2px auto;
    padding: 12px;
    border: inherit;
    border-radius: inherit;
    background: inherit;
    box-shadow: inherit;
  }
}
</style>
