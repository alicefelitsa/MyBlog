<script setup>
import { BookOpen } from "lucide-vue-next";
defineProps({ posts: Array });
</script>

<template>
  <aside class="related" aria-label="相关文章">
    <strong><BookOpen :size="19" />相关文章</strong>
    <div>
      <a v-for="post in posts" :key="post.ID" :href="'/post/' + post.ID">{{ post.Title }}</a>
    </div>
  </aside>
</template>

<style scoped>
.related {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 18px 16px;
  border: 2px solid var(--ink);
  border-radius: 18px;
  background: var(--card);
  box-shadow: 4px 4px var(--ink);
  font-size: 16px;
  line-height: 1.5;
}
strong { display: flex; align-items: center; gap: 9px; margin: 0 0 6px 4px; }
.related div { overflow-y: auto; scrollbar-width: thin; }
a { display: block; padding: 10px 4px; font-size: 14px; }
a + a { border-top: 1px solid var(--line); }
a:hover, a:focus-visible { color: #f35372; }
@media (max-width: 900px) {
  .related { margin-top: 28px; box-shadow: 2px 2px var(--ink); }
}
</style>
