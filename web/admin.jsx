import FormModal from "./FormModal.jsx";
import { imageError, notifyError, siteErrors, textError, useFields } from "./validation.jsx";
import { coverLabels, illustrations, randomCover } from "./covers.js";
import { DataTable, ToolbarHint, actions, useListFilter } from "./DataTable.jsx";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Tabs,
  TabPane,
  Layout,
  Nav,
  Space,
  DatePicker,
  Upload,
  Typography,
  Button,
  Input,
  InputNumber,
  TextArea,
  Switch,
  Toast,
  Modal,
  SideSheet,
  ImagePreview,
  Pagination,
  Select,
  Card,
  Checkbox,
  Tag,
} from "@douyinfe/semi-ui";
import {
  IconDownload,
  IconUpload,
  IconArticle,
  IconFolder,
  IconGridStroked,
  IconImage,
  IconEyeOpened,
  IconCopy,
  IconSetting,
  IconUser,
  IconLock,
  IconArrowLeft,
  IconArrowRight,
  IconPlus,
} from "@douyinfe/semi-icons";
import "@douyinfe/semi-ui/dist/css/semi.min.css";
import "./admin.css";
import loginCat from "./login-cat.svg";
import { md } from "./markdown.js";
import Toolbar from "./Toolbar.jsx";
import { Dashboard, Moderation } from "./Community.jsx";
import { Friends, SocialSettings } from "./Social.jsx";
import {
  IconMenu,
  IconSidebar,
  IconLink,
  IconEdit,
  IconUserSetting,
  IconCommentStroked,
  IconBarChartVStroked,
} from "@douyinfe/semi-icons";
const MarkdownEditor = React.lazy(() => import("./MarkdownEditor.jsx"));
const pages = [
  "文章管理",
  "分类管理",
  "标签管理",
  "图片库",
  "个人资料",
  "站点设置",
  "访问统计",
  "评论管理",
  "留言管理",
  "友情链接",
  "互动设置",
];
const icons = [
  IconArticle,
  IconFolder,
  IconGridStroked,
  IconImage,
  IconUser,
  IconSetting,
  IconBarChartVStroked,
  IconCommentStroked,
  IconEdit,
  IconLink,
  IconUserSetting,
];
const routes = [
  "posts",
  "categories",
  "tags",
  "media",
  "profile",
  "site",
  "stats",
  "comments",
  "guestbook",
  "links",
  "social",
];
const currentPage = () => Math.max(0, routes.indexOf(location.hash.slice(1)));
function coverURL(kind) {
  return kind?.startsWith("/api/images/") ? kind : illustrations[kind];
}
const options = (names) => names.map((value) => ({ value, label: value }));
function validTags(post) {
  const count = new Set(post.Tags).size;
  return count >= 2 && count <= 3 && count === post.Tags.length;
}
const tagHint = "请选择 2～3 个与正文相关的不同标签";

function PublicationActions({ rows, api, reload, clear }) {
  function action(published) {
    const changed = rows.filter(row => row.Published !== published);
    const ids = changed.map(row => row.ID);
    const label = published ? "发布" : "转为草稿";
    function confirm() {
      const invalid = published && changed.find(row => !validTags(row));
      if (invalid) return notifyError(`《${invalid.Title}》${tagHint}`);
      Modal.confirm({
        title: published ? `确认发布 ${ids.length} 篇文章？` : `确认将 ${ids.length} 篇文章转为草稿？`,
        content: published ? "请逐篇确认标签与正文相关。发布后访客即可阅读这些文章。" : "转为草稿后，访客将无法查看这些文章。",
        okText: "确认" + label,
        onOk: async () => {
          if (await api("admin/posts/publication", "PUT", { IDs: ids, Published: published })) {
            clear();
            await reload();
            Toast.success(`${ids.length} 篇文章已${label}`);
          }
        },
      });
    }
    return (
      <Button size="default" disabled={!ids.length} onClick={confirm}>
        批量{label}
      </Button>
    );
  }
  return <>{action(true)}{action(false)}</>;
}

function Admin() {
  const loginFields = useFields();
  const articleFields = useFields();
  const [loggingIn, setLoggingIn] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobile, setMobile] = useState(
    () => matchMedia("(max-width:760px)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(max-width:760px)");
    const change = () => {
      setMenuOpen(false);
      setMobile(media.matches);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const [dark, setDark] = useState(
    () => localStorage.getItem("admin.theme") === "dark",
  );
  useEffect(() => {
    if (dark) document.body.setAttribute("theme-mode", "dark");
    else document.body.removeAttribute("theme-mode");
    localStorage.setItem("admin.theme", dark ? "dark" : "light");
  }, [dark]);
  const [token, set] = useState(sessionStorage.jwt),
    [user, U] = useState("admin"),
    [password, P] = useState(""),
    [posts, L] = useState([]),
    [p, E] = useState(null);
  useEffect(() => { if (!p) articleFields.clear(); }, [p === null]);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("admin.menu") === "compact",
  );
  function toggleMenu() {
    localStorage.setItem("admin.menu", collapsed ? "full" : "compact");
    setCollapsed(!collapsed);
  }
  const [page, setPage] = useState(currentPage),
    [preview, showPreview] = useState(null),
    [articlePreview, previewArticle] = useState(null),
    [terms, T] = useState([]),
    [images, I] = useState([]),
    [site, S] = useState(null),
    [q, Q] = useListFilter("posts", "search", ""),
    [busy, B] = useState(false);
  function go(index) {
    setMenuOpen(false);
    location.hash = routes[index];
  }
  useEffect(() => {
    function sync() {
      setMenuOpen(false);
      setPage(currentPage());
      previewArticle(null);
      showPreview(null);
      E(null);
    }
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  function logout() {
    setMenuOpen(false);
    previewArticle(null);
    sessionStorage.removeItem("jwt");
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("admin.list.")) sessionStorage.removeItem(key);
    }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    set("");
    L([]);
    E(null);
    S(null);
    I([]);
    T([]);
    P("");
    showPreview(null);
    Q("");
  }
  async function api(url, method = "GET", data, onInvalid) {
    try {
      const upload = data instanceof FormData || data instanceof File;
      const res = await fetch("/api/" + url, {
        method,
        headers: {
          Authorization: "Bearer " + token,
          ...(upload ? {} : { "Content-Type": "application/json" }),
        },
        body: upload ? data : JSON.stringify(data),
      });
      if (res.status === 401) {
        if (url === "login") {
          loginFields.server("用户名或密码错误", "password");
          return;
        }
        logout();
        throw Error("请重新登录");
      }
      if (res.ok && url === "admin/backup") {
        const name = res.headers.get("Content-Disposition")?.match(/blog-backup-\d{8}-\d{6}\.zip/)?.[0];
        if (!name || !res.headers.get("Content-Type")?.startsWith("application/zip"))
          throw Error("备份格式异常，请重试");
        return { name, blob: await res.blob() };
      }
      const result = await res.json().catch(() => null);
      if (res.status >= 400 && res.status < 500 && result?.message &&
          onInvalid?.(result.message, result.field, res.status)) return;
      if (!res.ok)
        throw Error(
          result?.message ||
            (res.status === 400
              ? "请填写标题、分类、日期和正文"
              : "操作失败，请稍后重试"),
        );
      return result;
    } catch (e) {
      notifyError(e.message);
    }
  }
  async function load() {
    const [a, b] = await Promise.all([api("admin/posts"), api("admin/terms")]);
    if (a && b) {
      L(a);
      T(b);
    }
  }
  useEffect(() => {
    document.title = "博客管理";
    if (token) {
      load();
      api("site").then((v) => v && S(v));
      api("admin/media").then((v) => v && I(v));
    }
  }, [token]);
  async function login(e) {
    e.preventDefault();
    if (loggingIn || !loginFields.check({
      user: !user.trim() && "请输入账号",
      password: !password && "请输入密码",
    })) return;
    setLoggingIn(true);
    const t = await api("login", "POST", { user, password });
    setLoggingIn(false);
    if (t) {
      sessionStorage.jwt = t.token;
      set(t.token);
      P("");
    }
  }
  async function save() {
    if (busy) return;
    const date = new Date(p.Date);
    if (!articleFields.check({
      Title: !p.Title.trim() && "请填写文章标题",
      Category: !cats.includes(p.Category) && "请选择有效分类",
      Date: (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== p.Date) && "请选择有效日期",
      Tags: p.Published && !validTags(p) ? tagHint : p.Tags.some(t => !tags.includes(t)) && "请选择有效标签",
      Cover: !Object.hasOwn(coverLabels, p.Cover) && !images.includes(p.Cover) && "请选择有效封面",
      Body: !p.Body.trim() && "请填写文章正文",
    })) return;
    B(true);
    if (
      await api(
        "admin/posts" + (p.ID ? "/" + p.ID : ""),
        p.ID ? "PUT" : "POST",
        p,
        articleFields.server,
      )
    ) {
      Toast.success("已保存");
      E(null);
      await load();
    }
    B(false);
  }
  const field = (k) => ({
    value: p[k],
    onChange: (v) => {
      articleFields.clear(k === "Published" ? "Tags" : k);
      E((prev) => prev && { ...prev, [k]: v });
    },
  });
  const cats = terms.filter((t) => t.Kind === "category").map((t) => t.Name);
  const tags = terms.filter((t) => t.Kind === "tag").map((t) => t.Name);
  const library = {
    showPreview,
    images,
    async upload(file, onInvalid) {
      const form = new FormData();
      form.append("file", file);
      const src = await api("admin/media", "POST", form, onInvalid);
      if (src) {
        I((list) => [src, ...list.filter((s) => s !== src)]);
      }
      return src;
    },
  };
  const shown = posts.filter((a) =>
    [a.Title, a.Category, ...a.Tags]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  if (!token)
    return (
      <main className="login">
        <section className="login-panel">
          <div className="login-art" aria-hidden="true">
            <img src={loginCat} alt="" />
          </div>
          <form onSubmit={login}>
            <h1>管理员登录</h1>
            <label htmlFor="login-user">账号</label>
            <Input id="login-user" size="large" prefix={<IconUser />} autoComplete="username"
              placeholder="请输入账号" value={user} onChange={v => { loginFields.clear("user", "password"); U(v); }} />
            {loginFields.error("user")}
            <label htmlFor="login-password">密码</label>
            <Input
              id="login-password"
              size="large"
              prefix={<IconLock />}
              autoComplete="current-password"
              placeholder="请输入密码"
              mode="password"
              value={password}
              onChange={v => { loginFields.clear("password"); P(v); }}
            />
            {loginFields.error("password")}
            <button className="login-submit" disabled={loggingIn} type="submit">登录 <IconArrowRight /></button>
            <a href="/"><IconArrowLeft /> 返回博客</a>
          </form>
        </section>
      </main>
    );
  const menuLabel = mobile ? "打开菜单" : collapsed ? "展开菜单" : "折叠菜单";
  const navigation = (
    <Nav
      id="admin-menu"
      mode="vertical"
      isCollapsed={!mobile && collapsed}
      selectedKeys={[routes[page]]}
      onSelect={({ itemKey }) => go(routes.indexOf(itemKey))}
      header={
        mobile
          ? null
          : {
              logo: (
                <IconArticle
                  size="extra-large"
                  style={{ color: "var(--semi-color-primary)" }}
                />
              ),
              text: "博客管理",
            }
      }
      items={[6, 0, 7, 8, 9, 1, 2, 3, 4, 5, 10].map((index) => {
        const Icon = icons[index];
        return {
          itemKey: routes[index],
          text: pages[index],
          icon: <Icon size="large" />,
          className: "route-" + routes[index],
        };
      })}
    />
  );
  return (
    <Layout className={!mobile && collapsed ? "dashboard compact" : "dashboard"}>
      {mobile ? (
        <SideSheet
          className="mobile-menu"
          closeOnEsc
          title="博客管理"
          placement="left"
          width="min(82vw, 290px)"
          visible={menuOpen}
          bodyStyle={{ padding: "0 8px 12px", overflowY: "auto" }}
          onCancel={() => setMenuOpen(false)}
        >
          {navigation}
        </SideSheet>
      ) : (
        <Layout.Sider className="admin-sider">{navigation}</Layout.Sider>
      )}
      <Layout className="admin-right">
        <Layout.Header className="flex">
          <Button
            className="toggle-menu"
            icon={mobile ? <IconMenu size="large" /> : <IconSidebar size="large" />}
            theme="borderless"
            type="tertiary"
            aria-controls="admin-menu"
            aria-expanded={mobile ? menuOpen : !collapsed}
            aria-label={menuLabel}
            title={menuLabel}
            onClick={mobile ? () => setMenuOpen(true) : toggleMenu}
          />
          <Toolbar
            {...{ api, site, logout, go, dark, setDark }}
            posts={page === 0 ? posts : null}
            title={pages[page]}
          />
        </Layout.Header>
        <Layout.Content className="workspace" key={page}>
          {page === 0 && (
              <Card>
                <DataTable
                  toolbar={(batchActions) => (
                    <div className="flex">
                      <Button
                        size="default"
                        theme="solid"
                        icon={<IconPlus />}
                        disabled={busy}
                        onClick={() =>
                          cats.length
                            ? E({
                                Title: "",
                                Category: cats[0],
                                Tags: [],
                                Date: new Date().toLocaleDateString("sv-SE"),
                                Body: "",
                                Cover: randomCover(posts),
                                Published: false,
                              })
                            : Toast.info("请先在分类管理中添加分类")
                        }
                      >
                        新建文章
                      </Button>
                      {batchActions}
                      <Input
                        size="default"
                        style={{ flex: "0 1 320px", minWidth: 0 }}
                        showClear
                        placeholder="搜索文章、分类或标签"
                        value={q}
                        onChange={Q}
                      />
                    </div>
                  )}
                  list="posts"
                  extraActions={(rows, clear) => (
                    <PublicationActions rows={rows} api={api} reload={load} clear={clear} />
                  )}
                  api={api}
                  afterDelete={load}
                  rows={shown}
                  query={q}
                  width={980}
                  empty="暂无符合条件的文章"
                  columns={[
                    {
                      title: "文章标题",
                      dataIndex: "Title",
                      render: (v) => (
                        <Typography.Text strong>{v}</Typography.Text>
                      ),
                    },
                    { title: "分类", dataIndex: "Category", width: 80 },
                    {
                      title: "标签",
                      dataIndex: "Tags",
                      width: 112,
                      render: (tags) =>
                        tags.length ? (
                          <Space wrap spacing={4}>
                            {tags.map((tag) => (
                              <Tag key={tag}>{tag}</Tag>
                            ))}
                          </Space>
                        ) : (
                          "—"
                        ),
                    },
                    { title: "文章日期", dataIndex: "Date", width: 122 },
                    { title: "浏览量", dataIndex: "Views", width: 80 },
                    { title: "点赞数", dataIndex: "Likes", width: 80 },
                    { title: "评论数", dataIndex: "Comments", width: 80 },
                    {
                      title: "状态",
                      dataIndex: "Published",
                      width: 96,
                      render: (v) => (
                        <Tag color={v ? "green" : "grey"}>
                          {v ? "已发布" : "草稿"}
                        </Tag>
                      ),
                    },
                    actions(164, (a) => (
                      <>
                        <Button onClick={() => E(a)}>编辑</Button>
                        <Button onClick={() => previewArticle(a)}>预览</Button>
                      </>
                    )),
                  ]}
                />
              </Card>
          )}
          {(page === 1 || page === 2) && (
            <Terms
              key={page}
              {...{ terms, posts, api, load }}
              kind={page === 1 ? "category" : "tag"}
            />
          )}
          {page === 3 && (
            <Card>
              <DataTable
                toolbar={(batchActions) => (
                  <div className="flex">
                    <Uploader {...library} size="default" />
                    {batchActions}
                    <ToolbarHint>上传的图片可通过链接公开访问，请勿上传私人文件。</ToolbarHint>
                  </div>
                )}
                list="media"
                api={api}
                afterDelete={(ids) => I(items => items.filter(src => !ids.includes(src)))}
                rows={images.map((src, index) => ({ ID: src, src, index }))}
                empty="还没有图片，上传后可用作封面、头像和正文配图。"
                renderCard={({ src, index }, checked, onCheck) => (
                  <MediaCard
                    domain={site?.domain}
                    key={src}
                    {...{ src, index, checked, onCheck }}
                    onPreview={() => showPreview({ src: images, index })}
                  />
                )}
              />
            </Card>
          )}
          {page === 6 && <Dashboard api={api} moderate={() => go(7)} />}
          {(page === 7 || page === 8) && (
            <Moderation posts={posts} key={page} api={api} board={page === 8} />
          )}
          {page === 9 && <Friends api={api} />}
          {page === 10 && <SocialSettings api={api} />}
          {(page === 4 || page === 5) && site && (
            <Settings
              key={page}
              {...{ site, api, S, library }}
              profile={page === 4}
            />
          )}
        </Layout.Content>
      </Layout>
      {preview && (
        <ImagePreview
          visible
          src={preview.src}
          defaultCurrentIndex={preview.index ?? 0}
          zIndex={2000}
          closeOnEsc
          onClose={() => showPreview(null)}
        />
      )}
      {p && (
        <ArticlePanel
          editing={!!p.ID}
          preview={() => previewArticle(p)}
          busy={busy}
          save={save}
          close={() => !busy && E(null)}
        >
          <div className="stack article-form">
            <Input size="large" prefix="标题" {...field("Title")} />
            {articleFields.error("Title")}
            <div className="flex" style={{alignItems: "start"}}>
              <div className="field-control">
                <Select
                  size="large"
                  prefix="分类"
                  {...field("Category")}
                  optionList={options(cats)}
                />
                {articleFields.error("Category")}
              </div>
              <div className="field-control">
                <DatePicker
                  size="large"
                  prefix="日期"
                  format="yyyy-MM-dd"
                  onChangeWithDateFirst
                  value={p.Date}
                  onChange={(date) =>
                    field("Date").onChange(
                      date instanceof Date
                        ? date.toLocaleDateString("sv-SE")
                        : "",
                    )
                  }
                />
                {articleFields.error("Date")}
              </div>
            </div>
            <Select
              size="large"
              multiple
              prefix="标签"
              placeholder={
                tags.length ? "选择 2～3 个相关标签" : "可在标签管理中创建标签"
              }
              {...field("Tags")}
              optionList={options(tags)}
            />
            {articleFields.error("Tags")}
            <div className="flex">
              <Select
                size="large"
                prefix="封面"
                style={{ flex: "0 0 min(160px, 48%)", minWidth: 0 }}
                {...field("Cover")}
                optionList={[
                  ...Object.entries(coverLabels).map(([value, label]) => ({ value, label })),
                  ...(p.Cover.startsWith("/")
                    ? [{ value: p.Cover, label: "自定义图片" }]
                    : []),
                ]}
              />
              <Picker
                {...library}
                current={p.Cover}
                pick={field("Cover").onChange}
                label="文章封面"
              />
              {coverURL(p.Cover) && (
                <Button
                  theme="borderless"
                  className="zoom-photo"
                  aria-label="预览封面"
                  onClick={() => showPreview({ src: coverURL(p.Cover) })}
                >
                  <img src={coverURL(p.Cover)} className="preview" alt="" />
                </Button>
              )}
            </div>
            {articleFields.error("Cover")}
            <React.Suspense fallback={<Typography.Text>正在加载编辑器…</Typography.Text>}>
              <MarkdownEditor {...field("Body")} errors={articleFields.errors}>
                {insert => <Picker {...library} size="small" multiple pick={insert} label="正文配图" />}
              </MarkdownEditor>
            </React.Suspense>
            {articleFields.error("Body")}
            <div className="flex">
              <Switch
                checked={p.Published}
                onChange={field("Published").onChange}
              />
              公开发布
            </div>
          </div>
        </ArticlePanel>
      )}
      {articlePreview && (
        <SideSheet
          visible
          title="文章预览"
          placement="right"
          width="min(800px,100vw)"
          zIndex={1100}
          onCancel={() => previewArticle(null)}
          footer={<Button onClick={() => previewArticle(null)}>{p ? "返回编辑" : "关闭预览"}</Button>}
        >
          <article className="article-preview">
            <h1>{articlePreview.Title || "未命名文章"}</h1>
            <Space wrap spacing={8}>
              <Typography.Text type="secondary">{articlePreview.Date}</Typography.Text>
              {articlePreview.Category && <Tag color="blue">{articlePreview.Category}</Tag>}
              {articlePreview.Tags?.map(tag => <Tag key={tag}>{tag}</Tag>)}
            </Space>
            {coverURL(articlePreview.Cover) && (
              <img className="article-preview-cover" src={coverURL(articlePreview.Cover)} alt="文章封面" />
            )}
            <div className="md-content" dangerouslySetInnerHTML={{ __html: md.render(articlePreview.Body || "暂无正文") }} />
          </article>
        </SideSheet>
      )}
    </Layout>
  );
}
function ArticlePanel({ editing, busy, save, close, preview, children }) {
  return (
    <SideSheet
      visible
      placement="right"
      closeOnEsc={false}
      title={editing ? "编辑文章" : "新建文章"}
      width="var(--article-panel-width, 70vw)"
      maskClosable={false}
      onCancel={close}
      footer={
        <div className="flex">
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
          <Button onClick={preview}>预览</Button>
          <Button theme="solid" loading={busy} onClick={save}>
            保存
          </Button>
        </div>
      }
    >
      {children}
    </SideSheet>
  );
}
function Terms({ terms, posts, api, load, kind }) {
  const fields = useFields();
  const [term, setTerm] = useState(null),
    [name, setName] = useState(""),
    [saving, setSaving] = useState(false),
    label = kind === "category" ? "分类" : "标签";
  const list = terms.filter((t) => t.Kind === kind);
  const disabled = saving || (!!term?.ID && name.trim() === term.Name);
  function openEditor(item = { ID: 0, Name: "" }) {
    fields.clear();
    setTerm(item);
    setName(item.Name);
  }
  async function save() {
    if (!term || disabled) return;
    const value = name.trim();
    if (!fields.check({ name: textError(value, label + "名称", 32, true) ||
      (kind === "category" && value === "全部" && "分类名称不能为“全部”") ||
      (list.some(t => t.ID !== term.ID && t.Name === value) && label + "名称已存在") })) return;
    setSaving(true);
    try {
      const id = term.ID;
      if (await api("admin/terms" + (id ? "/" + id : ""), id ? "PUT" : "POST", {
        Kind: kind, Name: name.trim(),
      }, message => fields.server(message, "name"))) {
        await load();
        setTerm(null);
        Toast.success("已保存");
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card>
      <DataTable
        toolbar={(batchActions) => (
          <div className="flex">
            <Button theme="solid" icon={<IconPlus />} onClick={() => openEditor()}>
              添加{label}
            </Button>
            {batchActions}
            <ToolbarHint>重命名会同步更新所有文章。删除前请先解除文章关联。</ToolbarHint>
          </div>
        )}
        list={kind}
        api={api}
        afterDelete={load}
        width={470}
        rows={list}
        empty={"暂无" + label}
        columns={[
          { title: label + "名称", dataIndex: "Name" },
          {
            title: "文章数量",
            key: "total",
            width: 120,
            render: (_, t) =>
              posts.filter((a) =>
                kind === "category"
                  ? a.Category === t.Name
                  : a.Tags.includes(t.Name),
              ).length,
          },
          actions(108, (t) => (
            <Button onClick={() => openEditor(t)}>改名</Button>
          )),
        ]}
      />
      {term && (
        <FormModal
          visible
          title={(term.ID ? "重命名" : "添加") + label}
          width="min(440px, 92vw)"
          onCancel={() => !saving && setTerm(null)}
          onOk={save}
          okText={term.ID ? "保存" : "确认添加"}
          okButtonProps={{ disabled, loading: saving }}
          cancelButtonProps={{ disabled: saving }}
        >
          <Input
            autoFocus
            size="large"
            aria-label={label + "名称"}
            placeholder={label + "名称"}
            maxLength={32}
            value={name}
            disabled={saving}
            onChange={v => { fields.clear(); setName(v); }}
            onEnterPress={e => !e.nativeEvent.isComposing && save()}
          />
          {fields.error("name")}
        </FormModal>
      )}
    </Card>
  );
}
function MediaCard({ domain, src, index, checked, onCheck, onPreview }) {
  const [dimensions, setDimensions] = useState("");
  async function copyLink() {
    const url = (domain || location.origin) + src;
    try {
      await navigator.clipboard.writeText(url);
      Toast.success("已复制图片链接");
    } catch {
      Modal.info({ title: "图片地址", content: url });
    }
  }
  return (
    <Card className={checked ? "media-card is-selected" : "media-card"}>
      <Button
        className="media-photo"
        theme="borderless"
        aria-label={`预览图片 ${index + 1}`}
        onClick={onPreview}
      >
        <img
          alt=""
          loading="lazy"
          src={src}
          onLoad={({currentTarget: image}) => setDimensions(`${image.naturalWidth} × ${image.naturalHeight}`)}
          onError={() => setDimensions("加载失败")}
        />
        <span className="media-zoom"><IconEyeOpened /> 预览</span>
      </Button>
      <Checkbox
        className="media-check"
        aria-label={`选择图片 ${index + 1}`}
        checked={checked}
        onChange={e => onCheck(e.target.checked)}
      />
      <div className="media-caption">
        <Typography.Text size="small" type="tertiary" title={src}>{dimensions}</Typography.Text>
        <Button theme="borderless" size="small" icon={<IconCopy />} title={src} onClick={copyLink}>
          复制链接
        </Button>
      </div>
    </Card>
  );
}
function Uploader({ upload, done, size = "large", onBusy }) {
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const busy = !!progress;
  const uploading = React.useRef(false);
  async function uploadBatch(fileList) {
    if (uploading.current || !fileList.length) return;
    uploading.current = true;
    onBusy?.(true);
    const uploaded = [];
    const failed = new Set();
    setError("");
    try {
      for (const [index, file] of fileList.entries()) {
        setProgress(`上传中 ${index + 1}/${fileList.length}`);
        const invalid = await imageError(file);
        if (invalid) {
          failed.add(invalid);
          continue;
        }
        const src = await upload(file, message => failed.add(message));
        if (src) uploaded.push(src);
      }
      const success = uploaded.length;
      if (success) done?.(uploaded);
      if (failed.size) setError([...failed].join("。"));
      else if (success === fileList.length) Toast.success(`已上传 ${success} 张图片`);
    } finally {
      uploading.current = false;
      setProgress("");
      onBusy?.(false);
    }
  }
  return (
    <Space wrap>
      <div>
        <Upload
          action="/api/admin/media"
          multiple
          uploadTrigger="manual"
          fileList={[]}
          onFileChange={uploadBatch}
          onAcceptInvalid={() => setError("仅支持 PNG、JPG 和 GIF 图片")}
          showUploadList={false}
          accept="image/png,image/jpeg,image/gif"
          disabled={busy}
        >
          <Button size={size} loading={busy} icon={<IconImage />}>
            {progress || "上传图片"}
          </Button>
        </Upload>
        {error && <div className="field-error" role="alert">{error}</div>}
      </div>
      <Typography.Text type="tertiary" size="small">
        支持多选，PNG / JPG / GIF，每张最大 8 MB
      </Typography.Text>
    </Space>
  );
}
function galleryLayout() {
  const width = Math.min(800, window.innerWidth * 0.94);
  const height = window.innerHeight;
  const compact = height <= 480;
  const maxColumns = Math.max(2, Math.floor((width - 24) / 94));
  const reserved = (compact ? 188 : 278) + (width < 740 ? 48 : 0) + (width < 500 ? 30 : 0);
  const rows = Math.max(1, Math.floor((height - reserved) / 70));
  const capacity = maxColumns * rows;
  const sizes = [12, 24, 48].filter(size => size <= capacity);
  if (!sizes.length) sizes.push(capacity);
  return { sizes, rows, maxColumns, compact };
}

function Picker({ buttonText = "选择图片", images, pick, upload, label, current, multiple = false, size = "large" }) {
  const [selected, setSelected] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preferredSize, setPageSize] = useState(12);
  const [anchor, setAnchor] = useState(0);
  const [layout, setLayout] = useState(galleryLayout);
  React.useLayoutEffect(() => {
    if (!open) return;
    const resize = () => setLayout(galleryLayout());
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [open]);
  const [preview, setPreview] = useState(null);
  const pageSize = Math.min(preferredSize, layout.sizes.at(-1));
  const page = Math.floor(Math.min(anchor, Math.max(0, images.length - 1)) / pageSize) + 1;
  const start = (page - 1) * pageSize;
  const count = Math.min(pageSize, images.length - start);
  const grid = React.useRef(null);
  const [columns, setColumns] = useState(4);
  React.useLayoutEffect(() => {
    if (!open || !count) return;
    const el = grid.current;
    function fit() {
      // Favor nearly square thumbnails and avoid leaving most of the last row empty.
      let best = 1, score = Infinity;
      for (let cols = 1; cols <= Math.min(layout.maxColumns, count); cols++) {
        const rows = Math.ceil(count / cols);
        const width = (el.clientWidth - 8 - (cols - 1) * 12) / cols;
        const height = (el.clientHeight - 8 - (rows - 1) * 12) / rows;
        if (height <= 0) continue;
        const cost = Math.abs(Math.log(width / height)) + (rows * cols - count) / count;
        if (cost < score) {
          score = cost;
          best = cols;
        }
      }
      setColumns(best);
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, count, layout.maxColumns]);
  const order = new Map(selected.map((src, index) => [src, index + 1]));
  function choose(src) {
    if (!multiple) return setSelected([src]);
    setSelected(prev => prev.includes(src) ? prev.filter(item => item !== src) : [...prev, src]);
  }
  return (
    <div>
      <Button
        size={size}
        icon={<IconImage />}
        title={label}
        disabled={busy}
        onClick={() => {
          const index = images.indexOf(current);
          setSelected(index >= 0 ? [current] : []);
          setAnchor(Math.max(0, index));
          setOpen(true);
        }}
      >
        {buttonText}
      </Button>
      {open && (
        <FormModal
          visible
          title={"选择图片 · " + label + (multiple ? "（可多选）" : "")}
          className="picker-modal"
          width="min(800px, 94vw)"
          onCancel={() => {
            if (preview) setPreview(null);
            else if (!busy) setOpen(false);
          }}
          cancelButtonProps={{ disabled: busy }}
          closable={!busy}
          onOk={() => {
            if (!selected.length || busy) return;
            pick(multiple ? selected : selected[0]);
            setOpen(false);
          }}
          okText={multiple ? `插入图片（${selected.length}）` : "确认选择"}
          okButtonProps={{ disabled: busy || !selected.length }}
        >
          <Uploader upload={upload} onBusy={setBusy} done={uploaded => {
            setAnchor(0);
            setSelected(prev => multiple
              ? [...new Set([...prev, ...uploaded])]
              : uploaded.slice(-1));
          }} />
          {images.length ? (
            <div className="picker-library">
              <div className="picker" ref={grid} style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              }}>
                {images.slice(start, start + pageSize).map((src, index) => (
                  <div className="picker-item" key={src}>
                    <Button
                      className="picker-thumb"
                      theme="borderless"
                      aria-label={`图片 ${start + index + 1}`}
                      aria-pressed={order.has(src)}
                      onClick={() => choose(src)}
                    >
                      <img loading="lazy" src={src} alt="" />
                      {multiple && order.has(src) && (
                        <Tag className="picker-order" color="blue" type="solid" shape="circle">
                          {order.get(src)}
                        </Tag>
                      )}
                    </Button>
                    <Button
                      className="picker-preview"
                      size="small"
                      icon={<IconEyeOpened />}
                      aria-label={`预览图片 ${start + index + 1}`}
                      title="预览图片"
                      onClick={() => setPreview({ src: images, index: start + index })}
                    />
                  </div>
                ))}
              </div>
              <div className="table-pages">
                <Typography.Text type="secondary">共 {images.length} 张</Typography.Text>
                <Pagination
                  total={images.length}
                  currentPage={page}
                  pageSize={pageSize}
                  pageSizeOpts={layout.sizes}
                  showSizeChanger={layout.sizes.length > 1}
                  showQuickJumper={!layout.compact}
                  onChange={(next, size) => {
                    setAnchor((next - 1) * size);
                    setPageSize(size);
                  }}
                />
              </div>
            </div>
          ) : (
            <p>图片库暂无图片，请先上传图片。</p>
          )}
        </FormModal>
      )}
      {preview && (
        <ImagePreview
          visible
          src={preview.src}
          defaultCurrentIndex={preview.index}
          zIndex={2000}
          closeOnEsc
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
function BackupPanel({ api }) {
  const fields = useFields();
  const [backingUp, setBackingUp] = useState(false);
  const restoreFile = React.useRef(null);
  const [restoring, setRestoring] = useState(false);
  async function restore(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || restoring) return;
    fields.clear();
    if (file.size > 2 ** 31) return fields.server("备份文件不能超过 2 GB", "file");
    setRestoring(true);
    let checked;
    try {
      const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      if (header.join(",") !== "80,75,3,4") return fields.server("请选择有效的 ZIP 备份文件", "file");
      checked = await api("admin/restore", "POST", file, message => fields.server(message, "file"));
    } catch {
      fields.server("备份文件读取失败，请重新选择", "file");
    } finally {
      setRestoring(false);
    }
    if (!checked) return;
    const { id, preview } = checked;
    const finish = (confirm) => api("admin/restore/confirm", "POST", { id, confirm });
    Modal.confirm({
      title: "确认覆盖当前站点数据？",
      content: (
        <div style={{ overflowWrap: "anywhere" }}>
          <b>{file.name}</b>
          <p>备份包含 {preview.Posts} 篇文章、{preview.Comments} 条评论及留言、{preview.Images} 张图片。</p>
          <p>恢复将替换数据库和图片库，未保存的修改会丢失。当前数据会自动保留在服务器 backups/ 目录。登录凭据和本地配置保持不变。</p>
        </div>
      ),
      okText: "确认恢复",
      cancelText: "取消",
      okButtonProps: { type: "danger" },
      onCancel: () => finish(false),
      onOk: async () => {
        setRestoring(true);
        const result = await finish(true);
        setRestoring(false);
        if (result) Modal.success({
          title: "恢复成功",
          content: <div style={{ overflowWrap: "anywhere" }}>恢复前的数据保存在 {result.safety}/</div>,
          okText: "刷新后台",
          afterClose: () => window.location.reload(),
        });
      },
    });
  }
  async function backup() {
    setBackingUp(true);
    try {
      const file = await api("admin/backup");
      if (!file) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file.blob);
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } finally {
      setBackingUp(false);
    }
  }
  return (
    <div className="backup-panel">
      <section className="flex site-backup">
        <div>
          <Typography.Text strong>数据备份</Typography.Text>
          <div>
            <Typography.Text type="secondary" size="small">
              下载数据库和图片库的 ZIP 压缩包，不含登录凭据和本地配置。
            </Typography.Text>
          </div>
        </div>
        <Button icon={<IconDownload />} loading={backingUp} disabled={restoring} onClick={backup}>
          {backingUp ? "正在打包…" : "一键备份"}
        </Button>
      </section>
      <section className="flex site-backup">
        <div>
          <Typography.Text strong>数据恢复</Typography.Text>
          <div>
            <Typography.Text type="secondary" size="small">
              选择一键备份生成的 ZIP（最大 2 GB），校验并确认后覆盖当前数据。
            </Typography.Text>
          </div>
        </div>
        <input hidden ref={restoreFile} type="file" accept=".zip,application/zip" onChange={restore} />
        <Button type="danger" icon={<IconUpload />} disabled={backingUp}
          loading={restoring} onClick={() => restoreFile.current.click()}>
          {restoring ? "处理中…" : "一键恢复"}
        </Button>
      </section>
      {fields.error("file")}
    </div>
  );
}

function Settings({ site, S, api, profile, library }) {
  const validation = useFields();
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("general");
  const [data, D] = useState(site);
  const [revision, resetEditor] = React.useReducer(v => v + 1, 0);
  const field = (k, v) => {
    validation.clear(k);
    D((prev) => ({ ...prev, [k]: v }));
  };
  const fields = profile
    ? [
        ["昵称", "name", 24],
        ["首页签名", "bio", 100],
        ["关于我", "about", 5000],
        ["公开邮箱", "email", 254],
        ["GitHub 主页", "github", 500],
      ]
    : [
        ["站点名称", "title", 32],
        ["站点域名", "domain", 300],
        ["站点描述", "description", 200],
        ["首页每页文章数", "homePageSize", 12],
        ["全部文章每页文章数", "archivePageSize", 30],
        ["页脚文字", "footer", 100],
        ["ICP备案号", "icp", 64],
      ];
  async function save() {
    if (saving || !validation.check(siteErrors(data, fields))) return;
    setSaving(true);
    const result = await api("admin/site", "PUT", data, (message, key) =>
      (fields.some(([, k]) => k === key) || (profile && key === "avatar")) && validation.server(message, key));
    setSaving(false);
    if (result) {
      S(result);
      D(result);
      Toast.success("已保存，刷新前台即可查看");
    }
  }
  const actions = (
    <div className="flex settings-actions">
      <Button theme="solid" loading={saving} onClick={save}>
        保存{profile ? "资料" : "设置"}
      </Button>
      <Button disabled={saving} onClick={() => { validation.clear(); D(site); resetEditor(); }}>
        撤销更改
      </Button>
    </div>
  );
  const form = (
    <div className="stack settings">
      {profile && (
        <>
          <div className="flex">
            <b>头像</b>
            {data.avatar && (
              <>
                <Button
                  theme="borderless"
                  className="zoom-photo"
                  aria-label="预览头像"
                  onClick={() => library.showPreview({ src: data.avatar })}
                >
                  <img className="avatar" src={data.avatar} alt="" />
                </Button>
                <Button size="large" onClick={() => field("avatar", "")}>
                  移除
                </Button>
              </>
            )}
          </div>
          <Picker
            {...library}
            current={data.avatar}
            pick={(src) => field("avatar", src)}
            label="头像"
          />
          {validation.error("avatar")}
        </>
      )}
      {fields.map(([label, key, n]) => {
        if (key === "domain") return (
          <div key={key}>
            <Typography.Text strong>{label}</Typography.Text>
            <Input size="large" aria-label={label} placeholder="https://blog.example.com"
              maxLength={n} value={data.domain || ""} onChange={v => field(key, v)} />
            {validation.error(key)}
            <small>用于查看博客和复制图片链接。省略协议时默认使用 HTTPS，留空则使用当前访问地址。</small>
          </div>
        );
        if (key === "homePageSize" || key === "archivePageSize") return (
          <div key={key}>
            <Typography.Text strong>{label}</Typography.Text>
            <InputNumber size="large" style={{ width: "100%" }}
              aria-label={label} placeholder={`1 至 100 篇，默认 ${n} 篇`}
              value={data[key] ?? String(n)} onChange={v => field(key, String(v ?? ""))} />
            {validation.error(key)}
          </div>
        );
        if (key === "about") return (
          <React.Suspense key={key} fallback={<Typography.Text>正在加载编辑器…</Typography.Text>}>
            <MarkdownEditor key={revision} label={label} allowExpand={false}
              value={data.about || ""} onChange={v => field(key, v)}>
              {insert => <Picker {...library} size="small" multiple pick={insert} label="关于我配图" buttonText="插入图片" />}
            </MarkdownEditor>
            {validation.error(key)}
            <Typography.Text type={Array.from(data.about || "").length > n ? "danger" : "tertiary"} size="small">
              {Array.from(data.about || "").length} / {n}（含 Markdown 标记）
            </Typography.Text>
          </React.Suspense>
        );
        const Control = key === "description"
          ? TextArea
          : Input;
        return (
          <div key={key}>
            <Typography.Text strong>{label}</Typography.Text>
            <Control
              size={Control === Input ? "large" : undefined}
              rows={Control === TextArea ? 5 : undefined}
              maxLength={n}
              value={data[key]}
              placeholder={label}
              onChange={(v) => field(key, v)}
            />
            {validation.error(key)}
          </div>
        );
      })}
    </div>
  );
  return (
    <Card className="settings-card">
      {profile ? <div className="settings-scroll">{form}</div> : (
        <Tabs activeKey={tab} onChange={setTab} className="site-tabs">
          <TabPane itemKey="general" tab="基本设置">{form}</TabPane>
          <TabPane itemKey="backup" tab="备份与恢复">
            <BackupPanel api={api} />
          </TabPane>
        </Tabs>
      )}
      {(profile || tab === "general") && actions}
    </Card>
  );
}
createRoot(document.getElementById("app")).render(<Admin />);
