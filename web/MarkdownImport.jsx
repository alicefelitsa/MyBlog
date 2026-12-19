import React, { useState } from "react";
import { Button, Modal, Toast } from "@douyinfe/semi-ui";

export default function MarkdownImport({ categories, api, reload }) {
  const [open, show] = useState(false);
  const [busy, lock] = useState(false);
  const [posts, preview] = useState([]);
  const [fallback, select] = useState("");
  async function read(files) {
    preview([]);
    if (!files.length) return;
    lock(true);
    try {
      if (files.length > 100 || files.reduce((n, f) => n + f.size, 0) > 1500000)
        throw Error("每批最多 100 篇，文件合计不超过 1.5 MB");
      const batch = [];
      for (const file of files) {
        for (const part of (await file.text()).split(/^<!-- next-post -->\r?$/m)) {
          const lines = part.trim().split(/\r?\n/);
          const Title = lines.shift().match(/^#\s+(.+)/)?.[1].trim();
          const Category = lines[0]?.match(/^分类[：:](.+)/)?.[1].trim() || fallback;
          if (/^分类[：:]/.test(lines[0])) lines.shift();
          const Body = lines.join("\n").trim();
          const Cover = ["技术", "AI"].includes(Category) ? "code" : Category === "设计" ? "flower" : "mountain";
          if (!Title || !Body || !categories.includes(Category))
            throw Error(file.name + " 第 " + (batch.length + 1) + " 篇缺少标题、有效分类或正文");
          if (batch.some(p => p.Title === Title)) throw Error("标题重复，" + Title);
          batch.push({ Title, Category, Body, Cover });
          if (batch.length > 100) throw Error("每批最多 100 篇");
        }
      }
      preview(batch);
    } catch (e) {
      Toast.error(e.message);
    } finally {
      lock(false);
    }
  }
  async function save(Published) {
    if (busy || !posts.length) return;
    lock(true);
    try {
      if (await api("admin/posts/import", "POST", { Posts: posts, Published })) {
        Toast.success((Published ? "已发布 " : "已导入草稿 ") + posts.length + " 篇");
        show(false);
        await reload();
      }
    } finally {
      lock(false);
    }
  }
  return <>
    <Button size="default" onClick={() => { preview([]); select(categories[0]); show(true); }} disabled={!categories.length}>批量导入</Button>
    {open && <Modal title="批量导入 Markdown" visible onCancel={() => !busy && show(false)}
      style={{ maxWidth: "94vw" }} footer={<div className="flex">
        <Button disabled={busy} onClick={() => show(false)}>取消</Button>
        <Button disabled={busy || !posts.length} theme="solid" onClick={() => save(false)}>导入草稿</Button>
        <Button disabled={busy || !posts.length} onClick={() => save(true)}>导入并发布</Button>
      </div>}>
      <p>首行写「# 标题」，第二行可写「分类：生活」。支持多选文件，同一文件内用单独一行 {"<!-- next-post -->"} 分篇。重名时整批取消。</p>
      <label>默认分类 <select disabled={busy} value={fallback} onChange={e => { select(e.target.value); preview([]); }}>
        {categories.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <p><input aria-label="选择 Markdown 文件" type="file" multiple accept=".md,.markdown" disabled={busy}
        onChange={e => { read(Array.from(e.target.files)); e.target.value = ""; }} /></p>
      <strong>待导入 {posts.length} 篇</strong>
      <div style={{maxHeight:"36vh", overflow:"auto", overflowWrap:"anywhere"}}>
        {posts.map(p => <p key={p.Title}>{p.Category} · {p.Body.match(/\p{Script=Han}/gu)?.length || 0} 汉字 · {p.Title}</p>)}
      </div>
    </Modal>}
  </>;
}
