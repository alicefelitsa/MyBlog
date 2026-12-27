<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from "vue";
import { md } from "./markdown.js";
import ArticleReader from "./ArticleReader.vue";
import {
  Eye,
  Heart,
  MessageCircle,
  Search,
  Moon,
  Sun,
  ArrowUpRight,
  ArrowUp,
  ArrowLeft,
  ArrowRight,

  CalendarDays,
  Clock3,
  Mail,
  Github,
  Menu,
} from "lucide-vue-next";
import SearchPanel from "./SearchPanel.vue";
import Pagination from "./Pagination.vue";
import CategoryFilters from "./CategoryFilters.vue";
import TagFilters from "./TagFilters.vue";
import Discussion from "./Discussion.vue";
import Hero from "./Hero.vue";
import Cover from "./Cover.vue";
import Art from "./Art.vue";
import fredokaURL from "@fontsource/fredoka/files/fredoka-latin-600-normal.woff2?url";

async function preloadBrandFont() {
  let timer;
  try {
    const font = new FontFace("Fredoka", `url("${fredokaURL}")`, { weight: "600" });
    const loaded = await Promise.race([
      font.load(),
      new Promise(resolve => { timer = setTimeout(resolve, 1500); }),
    ]);
    // 只在首屏显示前注册字体，超时后不再切换字形。
    if (loaded) document.fonts.add(loaded);
  } catch {
    // 字体不可用时沿用系统字体。
  } finally {
    clearTimeout(timer);
  }
}

const brandFontReady = preloadBrandFont();
const path = ref(location.pathname),
  home = computed(() => path.value === "/"),
  archive = computed(() => path.value === "/archive"),
  site = ref({}),
  posts = ref([]),
  filters = ref(new URLSearchParams(location.search)),
  cat = computed(() => termName("category") || "全部"),
  tag = computed(() => termName("tag")),
  searching = ref(false),
  dialog = ref(),

  dark = ref(localStorage.theme === "dark"),
  menu = ref(false),
  ready = ref(false),
  error = ref(false);
const showTop = ref(false), pagerClearance = ref(0);
function updateTop() {
  showTop.value = window.scrollY > 320;
  const pager = showTop.value && window.innerWidth < 540 && document.querySelector(".post-pages");
  pagerClearance.value = pager ? Math.max(0, window.innerHeight - pager.getBoundingClientRect().top + 12) : 0;
}
function backToTop() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
}
onMounted(() => {
  updateTop();
  window.addEventListener("resize", updateTop);
  window.addEventListener("scroll", updateTop, { passive: true });
});
onUnmounted(() => {
  window.removeEventListener("scroll", updateTop);
  window.removeEventListener("resize", updateTop);
});
const activity = ref(null);
const social = ref({}),
  friends = ref([]);
const nav = computed(() => [
  ["/", "首页"],
  ["/archive", "全部文章"],
  ...(social.value.Links ? [["/links", "友链"]] : []),
  ...(social.value.Board ? [["/guestbook", "留言板"]] : []),
  ["/about", "关于我"],
]);
const categories = computed(() => [
  ...new Set(["全部", ...posts.value.map((p) => p.Category)]),
]);
const tags = computed(() => {
  const counts = new Map();
  for (const post of posts.value) {
    for (const name of post.Tags ?? []) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
});
const tagPalette = ["#a6d1fa", "#c7b6fa", "#a0ddbf", "#ffda81", "#f2b4c9"];
const tagStyles = computed(() => new Map(
  tags.value.map((name, i) => [name, { "--tint": tagPalette[i % tagPalette.length] }]),
));
const visible = computed(() =>
  posts.value.filter(
    (p) =>
      (cat.value === "全部" || p.Category === cat.value) &&
      (!tag.value || p.Tags.includes(tag.value)),
  ),
);
const pageSize = computed(() =>
  archive.value ? Number(site.value.archivePageSize) || 30 : Number(site.value.homePageSize) || 12,
);
const listStart = ref(null);
const totalPages = computed(() => Math.max(1, Math.ceil(visible.value.length / pageSize.value)));
const page = computed(() => {
  const n = Number(filters.value.get("page"));
  return Number.isSafeInteger(n) && n > 0 ? Math.min(n, totalPages.value) : 1;
});
const cards = computed(() => visible.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const terms = computed(() => {
  const category = new Map(), tag = new Map();
  for (const post of posts.value) {
    category.set(post.Category, String(post.CategoryID));
    post.Tags.forEach((name, i) => tag.set(name, String(post.TagIDs[i])));
  }
  return { category, tag };
});
function termName(key) {
  const id = filters.value.get(key);
  if (!id) return "";
  for (const [name, termID] of terms.value[key])
    if (termID === id) return name;
  return "";
}
function normalizeFilters(url) {
  for (const key of ["category", "tag"]) {
    const value = url.searchParams.get(key);
    if (value === null) continue;
    const labels = terms.value[key];
    if ([...labels.values()].includes(value)) continue;
    if (labels.has(value)) url.searchParams.set(key, labels.get(value));
    else url.searchParams.delete(key);
  }
  return url;
}
function readLocation() {
  const url = normalizeFilters(new URL(location.href));
  if (url.href !== location.href) history.replaceState(history.state, "", url);
  filters.value = new URLSearchParams(location.search);
}
function listLink(key, value) {
  const params = new URLSearchParams({ [key]: terms.value[key].get(value) });
  const matches = posts.value.filter(p =>
    key === "category" ? p.Category === value : p.Tags.includes(value)
  );
  const n = Math.floor(matches.indexOf(article.value) / pageSize.value) + 1;
  if (n > 1) params.set("page", String(n));
  return "/?" + params;
}
const sourceList = ref("");
let sourcePosition = null;
const searchQuery = ref("");
const results = ref(null);
const tagsExpanded = ref(false);
const returnLink = computed(() => {
  if (sourceList.value) return sourceList.value;
  const from = document.referrer && new URL(document.referrer);
  if (from && from.origin === location.origin && ["/search", "/archive"].includes(from.pathname))
    return from.pathname + from.search;
  if (from && from.origin === location.origin && from.pathname === "/")
    return "/" + normalizeFilters(from).search + "#articles";
  const n = Math.floor(posts.value.indexOf(article.value) / pageSize.value) + 1;
  return n > 1 ? "/?page=" + n : "/#articles";
});
function focusList() {
  nextTick(() => listStart.value?.scrollIntoView({ block: "start" }));
}
function pushPage(url, from = "") {
  const position = { top: window.scrollY, expanded: tagsExpanded.value };
  history.replaceState({ ...history.state, ...position }, "");
  const sameList = (home.value || archive.value) && url.pathname === path.value;
  if (article.value && sourceList.value && url.pathname.startsWith("/post/")) {
    history.pushState({ from: sourceList.value, position: sourcePosition, chained: true }, "", url);
    return;
  }
  history.pushState(from ? { from, position } : sameList ? { expanded: position.expanded } : null, "", url);
}
function showList(n, category = cat.value, label = tag.value) {
  const url = new URL(location.href);
  for (const [key, value] of [["category", category === "全部" ? "" : category], ["tag", label], ["page", n > 1 ? n : ""]]) {
    if (value) url.searchParams.set(key, key === "page" ? value : terms.value[key].get(value));
    else url.searchParams.delete(key);
  }
  if (url.href === location.href) return;
  navigation++;
  pushPage(url);
  readLocation();
  focusList();
}
const articleIndex = computed(() => posts.value.findIndex(p => "/post/" + p.ID === path.value));
const article = computed(() => posts.value[articleIndex.value]);
const previous = computed(() => posts.value[articleIndex.value + 1]);
const next = computed(() => posts.value[articleIndex.value - 1]);
const related = computed(() => {
  const current = article.value;
  if (!current) return [];
  const tags = new Set(current.Tags);
  return posts.value
    .filter(p => p !== current && p !== previous.value && p !== next.value)
    .map(post => ({
      post,
      score: post.Tags.filter(tag => tags.has(tag)).length * 2 + Number(post.Category === current.Category),
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(item => item.post);
});
const time = (p) => Math.ceil(p.Body.length / 350) + " 分钟";
function toggle() {
  dark.value = !dark.value;
  localStorage.theme = dark.value ? "dark" : "light";
}
async function search() {
  menu.value = false;
  searching.value = true;
  await nextTick();
  dialog.value.showModal();
}
let navigation = 0;
let postsLoaded = false;
let visit = 0;
let boardActivity = null;

async function getData(name) {
  const response = await fetch("/api/" + name);
  if (!response.ok) throw Error();
  return response.json();
}

async function recordVisit(target) {
  const id = ++visit;
  activity.value = target === "/guestbook" ? boardActivity : null;
  if (!article.value && !nav.value.some(([url]) => url === target)) return;
  try {
    const response = await fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: target }),
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (id !== visit) return;
    if (target === "/guestbook") boardActivity = data;
    if (article.value) {
      article.value.Views = data.Views;
      article.value.Likes = data.Likes;
    }
    activity.value = data;
  } catch {
    if (id === visit) activity.value = false;
  }
}

const reloadKey = "blog:reload";
function saveForReload() {
  if (!ready.value || error.value) return;
  try {
    sessionStorage.setItem(reloadKey, JSON.stringify({
      href: location.href, top: window.scrollY, expanded: tagsExpanded.value,
    }));
  } catch { /* Storage may be disabled. */ }
}
function readReload() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(reloadKey));
    sessionStorage.removeItem(reloadKey);
    if (performance.getEntriesByType("navigation")[0]?.type === "reload" &&
        saved?.href === location.href && Number.isFinite(saved.top)) return saved;
  } catch { /* Fall back to normal navigation. */ }
}
async function restoreReload(top, visitDone, id) {
  // Comments and inline images can extend the page after the first render.
  const controller = new AbortController();
  const { signal } = controller;
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "pagehide"])
    window.addEventListener(event, () => controller.abort(), { signal, passive: true });
  const restore = () => {
    if (!signal.aborted && navigation === id)
      window.scrollTo({ top, behavior: "instant" });
  };
  restore();
  const images = [...document.querySelectorAll("main img:not([loading=lazy])")];
  await Promise.allSettled([visitDone, document.fonts.ready, ...images.map(img => img.decode())]);
  await nextTick();
  restore();
  controller.abort();
}

async function openPage(url, push = false, position = null, reload = false) {
  const target = url.pathname;
  const query = target === "/search" ? url.search : "";
  const saved = push ? position : history.state;
  const id = ++navigation;
  menu.value = false;
  try {
    // Keep the current page mounted until the destination can render.
    const [settings, interaction, articles, links, hits] = await Promise.all([
      ready.value ? site.value : getData("site"),
      ready.value ? social.value : getData("social"),
      !postsLoaded && target !== "/search" ? getData("posts") : null,
      target === "/links" ? getData("links") : [],
      query && url.searchParams.get("q")?.trim()
        ? (!push && query === searchQuery.value && results.value) || getData("search" + query)
        : null,
      brandFontReady,
    ]);
    if (id !== navigation) return;
    if (dialog.value?.open) dialog.value.close();
    if (hits && Number(url.searchParams.get("page") || 1) !== hits.Page)
      url.searchParams.set("page", hits.Page);
    if (push && location.href !== url.href) {
      const from = target.startsWith("/post/") && ["/", "/archive", "/search", "/guestbook"].includes(path.value)
        ? location.pathname + location.search + location.hash : "";
      pushPage(url, from);
    } else if (!push && location.href !== url.href) {
      history.replaceState(saved, "", url);
    }
    sourceList.value = history.state?.from || "";
    sourcePosition = history.state?.position;
    tagsExpanded.value = saved?.expanded ?? false;
    if (target === "/search") {
      searchQuery.value = url.search;
      results.value = hits;
    }
    site.value = settings;
    social.value = interaction;
    if (articles) {
      posts.value = articles;
      postsLoaded = true;
    }
    friends.value = links;
    path.value = target;
    if (home.value || archive.value) readLocation();
    const title = article.value?.Title || (target === "/search" && "搜索文章") ||
      nav.value.find(([url]) => url === target)?.[1] || "文章";
    document.title = title + " · " + site.value.title;
    if (!ready.value) {
      const meta = document.createElement("meta");
      meta.name = "description";
      meta.content = site.value.description || site.value.bio;
      document.head.append(meta);
    }
    error.value = false;
    ready.value = true;
    const visitDone = recordVisit(target);
    await nextTick();
    if (id !== navigation) return;
    if (reload) return restoreReload(saved.top, visitDone, id);
    if (saved?.top != null) window.scrollTo({ top: saved.top, behavior: "instant" });
    else if (home.value && (url.hash === "#articles" || cat.value !== "全部" || tag.value || page.value > 1))
      focusList();
    else if (!url.hash) window.scrollTo({ top: 0, behavior: "instant" });
  } catch {
    if (id !== navigation) return;
    if (push && location.href !== url.href) pushPage(url);
    path.value = target;
    error.value = true;
  }
}

function navigate(event) {
  if (!ready.value || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.altKey || event.defaultPrevented) return;
  const link = event.target.closest("a[href]");
  if (!link || link.target || link.hasAttribute("download") || link.getAttribute("href").startsWith("#")) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || !/^\/(?:about|archive|links|guestbook|search|post\/\d+)?$/.test(url.pathname)) return;
  if (url.hash && url.hash !== "#articles" && !link.matches(".back")) return;
  event.preventDefault();
  if (link.matches(".back") && sourceList.value) {
    // A table-of-contents anchor can add an extra history entry within the article.
    if (history.state?.from === sourceList.value && !history.state.chained) history.back();
    else openPage(url, true, sourcePosition);
    return;
  }
  openPage(url, true);
}
function restorePage() {
  if (!ready.value || location.pathname !== path.value || error.value ||
      (path.value === "/search" && location.search !== searchQuery.value))
    return openPage(new URL(location.href));
  const id = ++navigation;
  if (home.value || archive.value) {
    const saved = history.state;
    readLocation();
    if (saved?.expanded == null) return;
    tagsExpanded.value = saved.expanded;
    nextTick(() => {
      if (id !== navigation) return;
      // Finish the fold before restoring the list's scroll position.
      document.querySelector(".tag-window")?.getAnimations().forEach(animation => animation.finish());
      if (saved.top != null) window.scrollTo({ top: saved.top, behavior: "instant" });
    });
  }
}
onMounted(() => {
  const saved = readReload();
  if (saved) history.replaceState({ ...history.state, top: saved.top, expanded: saved.expanded }, "");
  window.addEventListener("pagehide", saveForReload);
  window.addEventListener("popstate", restorePage);
  openPage(new URL(location.href), false, null, !!saved);
});
onUnmounted(() => {
  window.removeEventListener("pagehide", saveForReload);
  window.removeEventListener("popstate", restorePage);
});
</script>
<template>
  <div class="page" :class="{ dark }" @click="navigate">
    <Art />
    <header v-if="ready || error">
      <a class="brand" href="/"
        ><svg viewBox="-51 -51 102 102"><use href="#logo" /></svg
        >{{ site.title }}</a
      >
      <nav :class="{ open: menu }">
        <a
          v-for="[url, label] in nav"
          :class="{ active: path === url }"
          :key="url"
          :href="url"
          >{{ label }}</a
        >
      </nav>
      <div class="tools">
        <button aria-label="搜索" @click="search"><Search /></button
        ><button aria-label="切换主题" @click="toggle">
          <Sun v-if="dark" /><Moon v-else /></button
        ><button class="mobile" aria-label="菜单" @click="menu = !menu">
          <Menu />
        </button>
      </div>
    </header>
    <main v-if="error">加载失败，请刷新重试。</main>
    <main v-else-if="ready">
      <template v-if="home">
        <section class="hero">
          <Hero class="scene" />
          <div class="intro">
            <h1>
              Hi, I'm
              <span
                >{{ site.name
                }}<svg viewBox="0 0 230 16">
                  <path
                    d="M4 13Q96-4 225 8"
                    fill="none"
                    stroke="#ff4767"
                    stroke-linecap="round"
                    stroke-width="7"
                  /></svg></span
              ><svg
                class="spark"
                viewBox="-24 -28 48 56"
                stroke="#241f23"
                stroke-width="3"
              >
                <use href="#star" />
              </svg>
            </h1>
            <p>{{ site.bio }}</p>
            <a class="cta" href="/about">关于我 <ArrowUpRight :size="19" /></a>
          </div>
        </section>
        <div class="bar" id="articles" ref="listStart">
          <h2>
            <svg viewBox="-50 -50 100 100"><use href="#daisy" /></svg>最新文章
          </h2>
          <CategoryFilters :categories="categories" :selected="cat" @select="showList(1, $event)" />
        </div>
        <TagFilters v-model:expanded="tagsExpanded" :tags="tags" :styles="tagStyles" :selected="tag" @select="showList(1, cat, $event)" />
        <div class="grid">
          <article
            v-for="p in cards"
            :key="p.ID"
            class="card"
          >
            <div class="cover">
              <img
                v-if="p.Cover.startsWith('/api/images/')"
                class="photo"
                :src="p.Cover"
                loading="lazy"
                alt=""
              /><Cover v-else :kind="p.Cover" />
              <button
                type="button"
                :aria-label="'筛选分类：' + p.Category"
                @click="showList(1, p.Category)"
              >{{ p.Category }}</button>
            </div>
            <div class="copy">
              <small
                ><CalendarDays />{{ p.Date.replaceAll("-", ".") }} <Clock3 />{{
                  time(p)
                }}</small
              >
              <h3><a class="card-link" :href="'/post/' + p.ID">{{ p.Title }}</a></h3>
              <p>
                {{
                  p.Body.split("\n").find(
                    (line) => line.trim() && !line.startsWith("!["),
                  )
                }}
              </p>
              <div v-if="p.Tags.length" class="taglist">
                <button
                  v-for="t in p.Tags"
                  :key="t"
                  type="button"
                  :style="tagStyles.get(t)"
                  @click="showList(1, cat, t)"
                ><span aria-hidden="true">#</span> {{ t }}</button>
              </div>
              <small class="counters"
                ><Eye />{{ p.Views }}<Heart />{{ p.Likes }}<MessageCircle />{{
                  p.Comments
                }}</small
              >
            </div>
          </article>
        </div>
        <p v-if="!visible.length">暂时没有文章</p>
        <Pagination expanded :page="page" :pages="totalPages" label="文章分页" @change="showList($event)">共 {{ visible.length }} 篇 · </Pagination>
      </template>
      <SearchPanel v-else-if="path === '/search'" :key="searchQuery" :results="results" @navigate="openPage($event, true)" />
      <section class="inner archive" v-else-if="archive">
        <div class="archive-filters" ref="listStart">
          <div class="archive-heading">
            <h1>全部文章</h1>
            <small>共 {{ visible.length }} 篇</small>
            <CategoryFilters :categories="categories" :selected="cat" @select="showList(1, $event)" />
          </div>
          <TagFilters v-model:expanded="tagsExpanded" :tags="tags" :styles="tagStyles" :selected="tag" @select="showList(1, cat, $event)" />
        </div>
        <div class="item" v-for="p in cards" :key="p.ID">
          <span class="archive-title">
            <button class="archive-category" :data-color="p.CategoryID % 5"
              :aria-label="'筛选分类：' + p.Category" @click="showList(1, p.Category)">{{ p.Category }}</button>
            <a :href="'/post/' + p.ID">{{ p.Title }}</a>
          </span>
          <time :datetime="p.Date">{{ p.Date }}</time>
          <span class="archive-time" title="预计阅读时长"><Clock3 />{{ time(p) }}</span>
          <span class="archive-stats">
            <span title="浏览量" :aria-label="p.Views + ' 次浏览'"><Eye />{{ p.Views }}</span>
            <span title="点赞数" :aria-label="p.Likes + ' 次点赞'"><Heart />{{ p.Likes }}</span>
            <span title="评论数" :aria-label="p.Comments + ' 条评论'"><MessageCircle />{{ p.Comments }}</span>
          </span>
          <ArrowRight class="archive-arrow" />
        </div>
        <p v-if="!visible.length">暂时没有文章</p>
        <Pagination expanded :page="page" :pages="totalPages" label="文章分页" @change="showList($event)">共 {{ visible.length }} 篇 · </Pagination>
      </section>
      <section class="inner" v-else-if="path === '/about'">
        <h1 class="profile">
          <img v-if="site.avatar" :src="site.avatar" alt="" />{{ site.name }}
        </h1>
        <Hero style="background: #ffbfd1; border-radius: 24px" />
        <div class="body about-content" v-html="md.render(site.about || '')" />
        <div class="tools">
          <a v-if="site.email" :href="'mailto:' + site.email"><Mail /></a
          ><a v-if="/^https:\/\//.test(site.github)" :href="site.github"
            ><Github
          /></a>
        </div>
      </section>
      <section
        class="inner social-page"
        v-else-if="path === '/links' && social.Links"
      >
        <h1>友情链接 <span>✿</span></h1>
        <p>{{ social.LinksIntro }}</p>
        <div class="friends">
          <a
            v-for="f in friends"
            :key="f.ID"
            :href="f.URL"
            target="_blank"
            rel="noopener noreferrer"
            ><div class="friend-icon">
              {{ f.Name.slice(0, 1)
              }}<img
                v-if="f.Logo"
                :src="f.Logo"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="$event.target.remove()"
                alt=""
              />
            </div>
            <div>
              <b>{{ f.Name }}</b
              ><small>{{ f.Description || f.URL }}</small>
            </div>
            <ArrowUpRight
          /></a>
        </div>
        <p v-if="!friends.length">暂时还没有友情链接。</p>
      </section>
      <section
        class="inner social-page"
        v-else-if="path === '/guestbook' && social.Board"
      >
        <h1>留言板 <span>✿</span></h1>
        <p>{{ social.BoardIntro }}</p>
        <Discussion :posts="posts" :activity="activity" :social="social" board />
      </section>
      <section
        class="inner"
        v-else-if="['/links', '/guestbook'].includes(path)"
      >
        此页面暂未开放。
      </section>
      <article v-else class="story">
        <a class="back" :href="returnLink"><ArrowLeft :size="18" /> {{ returnLink.startsWith('/guestbook') ? '返回留言板' : returnLink.startsWith('/search') ? '返回搜索结果' : returnLink.startsWith('/archive') ? '返回全部文章' : '返回首页' }}</a>
        <template v-if="article">
          <div class="story-lead">
            <div>
              <div class="story-byline">
                <a class="story-category" :href="listLink('category', article.Category)">{{ article.Category }}</a>
                <a href="/about">
                  <img v-if="site.avatar" :src="site.avatar" alt="" />
                  <svg v-else viewBox="-51 -51 102 102"><use href="#logo" /></svg>
                  {{ site.name }}
                </a>
              </div>
              <h1>{{ article.Title }}</h1>
              <div class="story-meta">
                <span><CalendarDays />{{ article.Date }}</span>
                <span><Clock3 />{{ time(article) }}</span>
                <span><Eye />{{ activity?.Views ?? article.Views }} 阅读</span>
              </div>
              <div class="taglist" v-if="article.Tags.length">
                <a v-for="t in article.Tags" :key="t" :style="tagStyles.get(t)" :href="listLink('tag', t)"><span aria-hidden="true">#</span> {{ t }}</a>
              </div>
            </div>
            <div class="story-art">
              <img class="photo" v-if="article.Cover.startsWith('/api/images/')" :src="article.Cover" alt="" />
              <Cover v-else :kind="article.Cover" />
            </div>
          </div>
          <ArticleReader :key="article.ID" :body="article.Body" :related="related">
            <div v-if="previous || next" class="story-neighbors" role="navigation" aria-label="相邻文章">
              <a v-if="previous" rel="prev" :href="'/post/' + previous.ID">
                <span><ArrowLeft :size="17" />上一篇</span>
                <b :title="previous.Title">{{ previous.Title }}</b>
              </a>
              <a v-if="next" rel="next" :href="'/post/' + next.ID">
                <span>下一篇<ArrowRight :size="17" /></span>
                <b :title="next.Title">{{ next.Title }}</b>
              </a>
            </div>
            <Discussion :social="social" :article="article" :activity="activity" />
          </ArticleReader>
        </template>
        <h2 v-else>文章不存在</h2>
      </article>
    </main>
    <main v-else class="page-loading" role="status" aria-label="正在加载">
      <svg aria-hidden="true" width="68" height="68" viewBox="-51 -51 102 102">
        <use href="#logo" />
      </svg>
    </main>
    <footer v-if="ready || error">
      <div class="footer-info">
        <span>© {{ new Date().getFullYear() }} {{ site.footer || site.title }}</span>
        <a v-if="site.icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">{{ site.icp }}</a>
      </div>
    </footer>
    <button v-if="showTop" type="button" class="back-top" :style="{ '--pager-clearance': pagerClearance + 'px' }" aria-label="返回顶部" title="返回顶部" @click="backToTop">
      <ArrowUp :size="22" />
    </button>
    <dialog ref="dialog" class="quick-search" aria-label="快捷搜索" @close="searching = false" @click.self="dialog.close()">
      <SearchPanel v-if="searching" quick @navigate="openPage($event, true)" @close="dialog.close()" />
    </dialog>
  </div>
</template>
