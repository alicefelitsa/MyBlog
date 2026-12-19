<script setup>
import { ref, computed, watch, h } from "vue";
import { Search, X, ArrowRight, History } from "lucide-vue-next";
import Pagination from "./Pagination.vue";
const props = defineProps({ quick: Boolean });
defineEmits(["close"]);
const params = new URLSearchParams(location.search);
const original = props.quick ? "" : (params.get("q") || "").trim();
const input = ref(original);
const keyword = computed(() => props.quick ? input.value.trim() : original);
const category = props.quick ? 0 : Number(params.get("category")) || 0;
const page = props.quick ? 1 : Number(params.get("page")) || 1;
const data = ref(null), failed = ref(false);
const recent = ref([]);
const key = "blog.search.history";
try {
  const list = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(list)) recent.value = list.filter(item => typeof item === "string").slice(0, 5);
} catch {}
function save(term) {
  recent.value = term ? [term, ...recent.value.filter(s => s !== term)].slice(0, 5) : [];
  try { localStorage.setItem(key, JSON.stringify(recent.value)); } catch {}
}
function url(q, id = 0, n = 1) {
  const search = new URLSearchParams({ q, page: n });
  if (id) search.set("category", id);
  return "/search?" + search;
}
function submit() {
  const term = input.value.trim();
  if (!term) return;
  save(term);
  location.assign(url(term));
}
function navigate(id, n) {
  location.assign(url(keyword.value, id, n));
}
watch(keyword, (term, _, cleanup) => {
  data.value = null;
  failed.value = false;
  if (!term) return;
  const controller = new AbortController();
  const timer = setTimeout(async () => {
    try {
      const endpoint = "/api" + url(term, category, page) + (props.quick ? "&quick=1" : "");
      const response = await fetch(endpoint, { signal: controller.signal });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (controller.signal.aborted) return;
      data.value = result;
      if (!props.quick && page !== result.Page)
        history.replaceState(null, "", url(term, category, result.Page));
    } catch {
      if (!controller.signal.aborted) failed.value = true;
    }
  }, props.quick ? 180 : 0);
  cleanup(() => { clearTimeout(timer); controller.abort(); });
}, { immediate: true });

function Highlight({ text }) {
  const q = keyword.value.toLowerCase(), lower = text.toLowerCase();
  const pieces = [];
  let start = 0, i;
  while (q && (i = lower.indexOf(q, start)) >= 0) {
    pieces.push(text.slice(start, i), h("mark", text.slice(i, i + q.length)));
    start = i + q.length;
  }
  return [...pieces, text.slice(start)];
}
</script>
<template>
  <section class="finder" :class="quick ? 'quick' : 'inner'">
    <h1 v-if="!quick">搜索文章</h1>
    <form role="search" @submit.prevent="submit">
      <Search :size="21" />
      <input :type="quick ? 'text' : 'search'" v-model="input" :autofocus="quick || !original" aria-label="搜索关键词"
        maxlength="100" placeholder="搜索标题、标签、分类或正文" />
      <button v-if="quick" type="button" aria-label="关闭搜索" @click="$emit('close')"><X :size="22"/></button>
      <button v-else class="go" :disabled="!input.trim()">搜索</button>
    </form>
    <template v-if="!input.trim()">
      <div v-if="recent.length" class="history">
        <small><History :size="16"/>最近搜索<button @click="save('')">清空记录</button></small>
        <button v-for="term in recent" :key="term" @click="input = term; submit()">{{ term }}</button>
      </div>
      <small v-else>输入关键词查找文章</small>
    </template>
    <small v-else-if="!keyword">按回车查看搜索结果</small>
    <small v-else-if="failed" role="alert">搜索失败，请稍后重试。</small>
    <small v-else-if="!data" role="status">正在搜索…</small>
    <template v-else>
      <div v-if="!quick && (category || data.Categories.length)" class="filters">
        <button :class="{ selected: !category }" @click="navigate(0, 1)">全部</button>
        <button v-for="c in data.Categories" :key="c.ID" :class="{ selected: category === c.ID }"
          @click="navigate(c.ID, 1)">{{ c.Name }} · {{ c.Count }}</button>
      </div>
      <small v-if="!data.Total" role="status">没有找到相关文章{{ data.Items.length ? '，看看最近发布的文章' : '' }}</small>
      <small v-else-if="!quick" role="status">“{{ keyword }}” 共找到 {{ data.Total }} 篇文章</small>
      <div class="hits">
        <a v-for="post in data.Items" :key="post.ID" :href="'/post/' + post.ID" @click="save(keyword)">
          <strong><Highlight :text="post.Title" /></strong>
          <ArrowRight v-if="quick" :size="18"/>
          <template v-else>
            <small>{{ post.Date }} · {{ post.Category }}</small>
            <span><Highlight :text="post.Snippet.replace(/(^|\s)(?:#{1,6}|>)\s+/g, ' ')" /></span>
          </template>
        </a>
      </div>
      <a v-if="quick && data.Total" class="all" :href="url(keyword)" @click="save(keyword)">查看全部 {{ data.Total }} 条结果 <ArrowRight :size="17"/></a>
      <Pagination v-if="!quick" :page="data.Page" :pages="data.Pages" label="搜索分页" @change="navigate(category, $event)" />
    </template>
  </section>
</template>
<style scoped>
.finder { line-height: 1.6; }
.quick { padding: 16px 20px; display: flex; flex-direction: column; max-height: min(72dvh, 540px); }
form, .quick .hits a, .all { display: flex; align-items: center; gap: 10px; }
form { flex-shrink: 0; padding: 8px 0; }
.inner form { padding: 8px 12px; border-radius: 18px; border: 2px solid var(--ink); background: var(--card); }
form:focus-within { border-color: #e47e98; }
.go { background: #ffbfd1; color: #231f22; font-size: 16px; font-weight: bold; padding: 6px 18px; border-radius: 24px; }
small, .filters { margin-top: 16px; }
.history small button { margin-left: auto; }
.history > button { padding: 6px 12px; margin: 10px 8px 0 0; border: 1px solid var(--line); border-radius: 20px; max-width: 100%; }
.hits a { display: grid; gap: 6px; padding: 18px 0; border-bottom: 1px solid var(--line); }
.hits small { margin: 0; }
.hits span { color: var(--muted); font-size: 15px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.quick .hits { overflow: auto; overscroll-behavior: contain; }
.quick .hits a { justify-content: space-between; padding: 12px 0; }
.quick strong { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.quick svg { flex-shrink: 0; }
.all { justify-content: center; padding-top: 12px; font-weight: bold; font-size: 15px; }
a:hover, .history button:hover { color: #df5577; }
:deep(mark) { background: #ffe690; color: #231f22; border-radius: 3px; }
</style>
