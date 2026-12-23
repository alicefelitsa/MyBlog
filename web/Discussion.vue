<script setup>
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from "vue";
import { Heart, MessageCircle, Link2, X } from "lucide-vue-next";
import Pagination from "./Pagination.vue";
import { articleIndex, messageParts } from "./articleReference.js";
const props = defineProps({
  article: Object,
  activity: [Object, Boolean],
  social: Object,
  board: Boolean,
  posts: Array,
});
const target = ref(null),
  editor = ref(null);
const label = props.board ? "留言" : "评论";
const review = computed(() =>
  props.board ? props.social.BoardReview : props.social.Review,
);
const titles = computed(() => props.board ? articleIndex(props.posts) : null);
const threads = computed(() => {
  const groups = new Map(),
    roots = [];
  for (const c of [...props.activity.Comments].reverse()) {
    const group = groups.get(c.Parent) || [];
    if (!c.Parent) roots.push(group);
    groups.set(c.ID, group);
    group.push({ ...c, parts: messageParts(c.Body, titles.value) });
  }
  return roots.reverse();
});
const highlighted = ref("");
const boardPage = ref(1);
const perPage = 10;
const pageCount = computed(() => Math.max(1, Math.ceil(threads.value.length / perPage)));
const replies = computed(() => {
  if (!props.board) return threads.value.flat();
  const start = (boardPage.value - 1) * perPage;
  return threads.value.slice(start, start + perPage).flat();
});
function changePage(n) {
  const url = new URL(location.href);
  url.hash = "";
  if (n > 1) url.searchParams.set("page", n);
  else url.searchParams.delete("page");
  history.pushState(null, "", url);
  locateReply(true);
}
async function locateReply(scroll = false) {
  if (!props.activity) return;
  const id = location.hash.slice(1);
  if (props.board) {
    const savedTop = history.state?.top;
    const index = id ? threads.value.findIndex(group => group.some(c => "comment-" + c.ID === id)) : -1;
    const requested = Number(new URLSearchParams(location.search).get("page"));
    boardPage.value = index >= 0 ? Math.floor(index / perPage) + 1
      : Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pageCount.value)) : 1;
    await nextTick();
    // A returning reader may be well below the first reply or the original anchor.
    if (savedTop != null && scroll !== true) {
      highlighted.value = index >= 0 ? id : "";
      return;
    }
    if (!id && (scroll === true || boardPage.value > 1))
      document.querySelector(".discussion .reply")?.scrollIntoView();
  }
  const item = /^comment-[1-9]\d*$/.test(id) && document.getElementById(id);
  highlighted.value = item ? id : "";
  if (!props.board && history.state?.top != null && scroll === false) return;
  if (!item) return;
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: item.offsetHeight > window.innerHeight * 0.8 ? "start" : "center" });
}
watch(() => props.activity, () => locateReply(), { flush: "post" });
onMounted(() => {
  locateReply();
  window.addEventListener("hashchange", locateReply);
  window.addEventListener("popstate", locateReply);
});
onUnmounted(() => {
  window.removeEventListener("hashchange", locateReply);
  window.removeEventListener("popstate", locateReply);
});

async function reply(c) {
  target.value = c;
  message.value = "";
  await nextTick();
  editor.value.focus();
}
const name = ref(""),
  body = ref(""),
  sending = ref(false),
  liking = ref(false),
  message = ref(""),
  error = ref(""),
  result = ref(null);
async function send(action, method, data) {
  const r = await fetch(
    props.board
      ? "/api/guestbook"
      : "/api/posts/" + props.article.ID + "/" + action,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  const json = await r.json().catch(() => null);
  if (!r.ok) throw Error(json?.message || "操作失败，请刷新重试");
  return json;
}
async function like() {
  if (liking.value) return;
  liking.value = true;
  error.value = "";
  try {
    result.value = await send(
      "like",
      (result.value || props.activity).Liked ? "DELETE" : "PUT",
    );
  } catch (e) {
    error.value = e.message;
  } finally {
    liking.value = false;
  }
}
const picker = ref(null);
const options = ref(null);
const searchTitle = ref("");
function resetScroll() {
  if (options.value) options.value.scrollTop = 0;
}
watch(searchTitle, resetScroll, { flush: "post" });
const pickerError = ref("");
const matches = computed(() => {
  const query = searchTitle.value.trim().toLowerCase();
  return props.posts.filter(p => p.Published && p.Title.toLowerCase().includes(query));
});
function openPicker() {
  searchTitle.value = pickerError.value = "";
  picker.value.showModal();
  resetScroll();
}
function insertArticle(post) {
  const field = editor.value;
  const title = post.Title.replaceAll("]", "］").replace(/[\r\n]+/g, " ");
  const link = "[《" + title + "》](/post/" + post.ID + ")";
  const length = body.value.length - (field.selectionEnd - field.selectionStart) + link.length;
  if (length > field.maxLength) {
    pickerError.value = "插入后将超过 1000 字，请先精简留言。";
    return;
  }
  field.setRangeText(link, field.selectionStart, field.selectionEnd, "end");
  body.value = field.value;
  message.value = "";
  picker.value.close();
  field.focus();
}
async function submit() {
  if (sending.value) return;
  sending.value = true;
  message.value = "";
  try {
    const response = await send("comments", "POST", {
      Name: name.value,
      Body: body.value,
      Parent: target.value?.ID || 0,
    });
    if (response.status === "approved") {
      location.reload();
      return;
    }
    target.value = null;
    body.value = "";
    message.value = label + "已提交，审核通过后将公开显示。";
  } catch (e) {
    message.value = e.message;
  } finally {
    sending.value = false;
  }
}
</script>
<template>
  <section v-if="activity" class="discussion">
    <button
      v-if="!board"
      class="love"
      :aria-pressed="(result || activity).Liked"
      :disabled="liking"
      @click="like"
    >
      <Heart
        :fill="(result || activity).Liked ? 'currentColor' : 'none'"
        :size="20"
      />{{ (result || activity).Liked ? "已点赞" : "点赞" }} ·
      {{ (result || activity).Likes }}
    </button>
    <small role="status">{{ error }}</small>
    <h2><MessageCircle />{{ label }} · {{ activity.Comments.length }}</h2>
    <form @submit.prevent="submit">
      <div v-if="target" class="target">
        <span>回复 {{ target.Name }} · {{ target.Body.slice(0, 50) }}</span
        ><button type="button" @click="target = null">取消回复</button>
      </div>
      <input
        required
        v-model="name"
        maxlength="32"
        aria-label="昵称"
        placeholder="你的昵称"
      />
      <button v-if="board" type="button" class="pick-post" aria-haspopup="dialog" @click="openPicker">
        <Link2 :size="17" />选择文章
      </button>
      <textarea
        ref="editor"
        required
        v-model="body"
        maxlength="1000"
        rows="4"
        aria-label="评论"
        :placeholder="board ? '分享你的想法，可用《文章完整标题》引用本站文章' : '分享你的想法…'"
      ></textarea>
      <div>
        <small
          >{{ review ? "审核通过后公开" : "提交后直接公开" }} ·
          {{ body.length }} / 1000</small
        ><button
          class="cta"
          :disabled="sending || !name.trim() || !body.trim()"
        >
          提交{{ target ? "回复" : label }}
        </button>
      </div>
      <span role="status">{{ message }}</span>
    </form>
    <dialog v-if="board" ref="picker" aria-label="选择文章" @click.self="picker.close()">
      <section class="picker-panel">
        <div>
          <strong>选择文章</strong>
          <button type="button" aria-label="关闭文章选择" @click="picker.close()"><X :size="20" /></button>
        </div>
        <input v-model="searchTitle" autofocus type="search" aria-label="搜索文章标题"
          placeholder="搜索文章标题" @input="pickerError = ''" />
        <small v-if="pickerError" role="alert">{{ pickerError }}</small>
        <small v-if="!matches.length" role="status">没有找到匹配的文章</small>
        <section v-else ref="options" class="post-options">
          <button v-for="post in matches" :key="post.ID" type="button" @click="insertArticle(post)">
            {{ post.Title }}
            <small>{{ post.Date }} · {{ post.Category }} · ID {{ post.ID }}</small>
          </button>
        </section>
      </section>
    </dialog>
    <p v-if="!activity.Comments.length">
      暂无{{ label }}，欢迎留下第一条留言。
    </p>
    <section
      v-for="c in replies"
      :id="'comment-' + c.ID"
      tabindex="-1"
      :class="{ nested: c.Parent, highlighted: highlighted === 'comment-' + c.ID }"
      :key="c.ID"
      class="reply"
    >
      <div>
        <b
          >{{ c.Name }} <em v-if="c.Author">站长</em
          ><small v-if="c.Parent">回复 {{ c.Target }}</small></b
        ><small
          >{{ c.Date }}
          <button class="respond" v-if="social.Replies" @click="reply(c)">
            回复
          </button></small
        >
      </div>
      <p><template v-for="(part, i) in c.parts" :key="i"><a v-if="part.href" :href="part.href">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
    </section>
    <Pagination v-if="board" :page="boardPage" :pages="pageCount" label="留言分页" @change="changePage" />
  </section>
  <p v-else-if="activity === false">互动数据暂时无法加载，请刷新重试。</p>
</template>
<style scoped>
.pick-post {
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--line);
  background: var(--card);
  border-radius: 20px;
  padding: 4px 14px;
  font-size: 14px;
}
.picker-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
  max-height: 72dvh;
}
.picker-panel > :not(.post-options) { flex: none; }
.picker-panel [role="alert"] { color: #d84466; }
.post-options { min-height: 0; overflow-y: auto; padding: 0; overscroll-behavior: contain; }
.post-options button {
  display: block;
  width: 100%;
  padding: 12px 8px;
  text-align: left;
  line-height: 1.5;
  border-bottom: 1px solid var(--line);
}
.post-options button:focus-visible { outline-offset: -2px; }
.post-options small { margin-top: 4px; }
.pick-post:hover, .post-options button:hover { background: #ef789b22; }
.discussion {
  font-size: 16px;
}
.love {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: var(--section-space) auto;
  border: 1.5px solid var(--ink);
  border-radius: 40px;
  padding: 8px 25px;
  font-weight: bold;
}
.love:hover,
.love[aria-pressed="true"] {
  color: #b92048;
  background: #ffe3eb;
  border-color: #f35d87;
}
h2 {
  border-top: 1px solid var(--line);
  padding-top: 20px;
  font-size: 22px;
}
form {
  display: grid;
  gap: 12px;
  margin: 16px 0 24px;
}
input,
textarea {
  background: var(--card);
  border: 1px solid var(--line);
  padding: 10px 15px;
  border-radius: 12px;
  color: inherit;
  font: inherit;
  width: 100%;
  resize: vertical;
  line-height: 1.7;
}
input:focus,
textarea:focus {
  outline: 2px solid #ff92ab;
}
div:not(.post-pages) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
.reply.highlighted {
  background: color-mix(in srgb, #ef789b 16%, var(--paper));
  outline: 2px solid #e47e98;
  outline-offset: 4px;
  border-radius: 10px;
  padding-inline: 14px;
}
.reply {
  scroll-margin-top: 76px;
  padding: 18px 0;
  border-top: 1px solid var(--line);
}
.reply p a { text-decoration: underline; text-underline-offset: 3px; }
.reply p {
  white-space: pre-wrap;
  margin: 5px 0;
}
.nested {
  margin-left: 6%;
  border-left: 3px solid #ffa4ba;
  padding-left: 16px;
}
.target {
  background: var(--card);
  padding: 12px;
  border-radius: 14px;
}
.respond,
.target button {
  color: #d84466;
  font-weight: bold;
  margin-left: 10px;
}
em {
  font-size: 12px;
  background: #ffbfd1;
  color: #531d30;
  border-radius: 8px;
  padding: 3px 8px;
  font-style: normal;
}
</style>
