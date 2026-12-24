import React, { useLayoutEffect, useRef, useState } from "react";
import { Button, Input, TextArea, Typography } from "@douyinfe/semi-ui";
import { emailValid, useFields, webURL } from "./validation.jsx";
import FormModal from "./FormModal.jsx";
import {
  IconBold, IconItalic, IconStrikeThrough, IconH2, IconH3, IconList,
  IconOrderedList, IconQuote, IconCode, IconLink, IconUndo, IconRedo,
  IconFullScreenStroked, IconShrinkScreenStroked,
} from "@douyinfe/semi-icons";
import { md } from "./markdown.js";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";

const tools = [
  ["撤销", IconUndo, "undo"],
  ["重做", IconRedo, "redo"],
  ["二级标题", IconH2, "toggleHeading", "heading", {level: 2}],
  ["三级标题", IconH3, "toggleHeading", "heading", {level: 3}],
  ["加粗", IconBold, "toggleBold", "bold"],
  ["斜体", IconItalic, "toggleItalic", "italic"],
  ["删除线", IconStrikeThrough, "toggleStrike", "strike"],
  ["无序列表", IconList, "toggleBulletList", "bulletList"],
  ["有序列表", IconOrderedList, "toggleOrderedList", "orderedList"],
  ["引用", IconQuote, "toggleBlockquote", "blockquote"],
  ["代码块", IconCode, "toggleCodeBlock", "codeBlock"],
];

export default function MarkdownEditor({ value, onChange, children, label = '正文', allowExpand = true, errors }) {
  const fields = useFields();
  const host = useRef(null);
  const editor = useRef(null);
  const [source, setSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    if (errors && Object.values(errors).some(Boolean)) setExpanded(false);
  }, [errors]);
  const section = useRef(null);
  const html = React.useMemo(() => source ? md.render(value || "") : "", [source, value]);
  const syncPreview = useRef(null);
  useLayoutEffect(() => {
    if (!source) return;
    const input = section.current.querySelector(".md-split textarea");
    const preview = section.current.querySelector(".md-live");
    const expected = new Map();

    function align(from, to) {
      const range = from.scrollHeight - from.clientHeight;
      const targetRange = to.scrollHeight - to.clientHeight;
      if (range <= 0 || targetRange <= 0) return;
      to.scrollTop = (from.scrollTop / range) * targetRange;
      // Ignore the resulting scroll event, including browser pixel rounding.
      expected.set(to, to.scrollTop);
    }
    function onScroll({ currentTarget: pane }) {
      const previous = expected.get(pane);
      expected.delete(pane);
      if (previous !== pane.scrollTop) align(pane, pane === input ? preview : input);
    }
    const update = () => align(input, preview);
    syncPreview.current = update;
    const observer = new ResizeObserver(update);
    observer.observe(input);
    observer.observe(preview.querySelector(".md-content"));
    input.addEventListener("scroll", onScroll);
    preview.addEventListener("scroll", onScroll);
    return () => {
      observer.disconnect();
      input.removeEventListener("scroll", onScroll);
      preview.removeEventListener("scroll", onScroll);
      syncPreview.current = null;
    };
  }, [source]);
  useLayoutEffect(() => { syncPreview.current?.(); }, [html, expanded]);
  useLayoutEffect(() => {
    if (!expanded) return;
    const body = section.current.closest(".semi-sidesheet-body");
    const top = body.scrollTop;
    function escape(event) {
      if (event.key === "Escape" && !event.isComposing && !document.querySelector(".semi-modal-wrap, .article-preview, .semi-image-preview")) {
        setExpanded(false);
      }
    }
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
      requestAnimationFrame(() => { body.scrollTop = top; });
    };
  }, [expanded]);
  const [link, setLink] = useState(null);
  const [, refresh] = React.useReducer(n => n + 1, 0);
  useLayoutEffect(() => {
    if (source) return;
    // Keep the original Markdown untouched until an actual document edit.
    const instance = new Editor({
      element: host.current,
      extensions: [
        StarterKit.configure({ underline: false, link: { openOnClick: false } }),
        Markdown.configure({ markedOptions: { breaks: true, gfm: true } }),
        Image, TableKit,
      ],
      content: value,
      contentType: "markdown",
      editorProps: { attributes: { class: "md-content", "aria-label": label === "正文" ? "文章正文" : label, role: "textbox" } },
      onUpdate: ({editor}) => onChange(editor.getMarkdown()),
      onSelectionUpdate: refresh,
    });
    editor.current = instance;
    return () => {
      editor.current = null;
      instance.destroy();
    };
  }, [source]);

  function insertImages(sources) {
    if (source) {
      onChange(value + "\n\n" + sources.map(src => `![配图](${src})`).join("\n\n") + "\n");
    } else {
      editor.current.chain().focus().insertContent(
        sources.map(src => ({ type: "image", attrs: { src, alt: "配图" } }))
      ).run();
    }
  }
  function saveLink() {
    const href = link.trim();
    const valid = !href || webURL(href) ||
      (/^mailto:/i.test(href) && emailValid(href.slice(7).split("?")[0])) ||
      /^(?:\/(?!\/)|#)[^\s\\]*$/.test(href);
    if (!fields.check({ link: !valid && "请输入完整网址、邮箱链接或站内路径" })) return;
    const instance = editor.current;
    const chain = instance.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else if (instance.state.selection.empty && !instance.isActive("link")) {
      chain.insertContent({type:"text", text:href, marks:[{type:"link", attrs:{href}}]}).run();
    } else chain.setLink({href}).run();
    setLink(null);
  }
  return (
    <section ref={section} className={expanded ? "md-section md-expanded" : "md-section"}>
      <div className="md-modes">
        <Typography.Text strong>{label}</Typography.Text>
        <Button size="small" theme={source ? "borderless" : "light"} onClick={() => setSource(false)}>富文本</Button>
        <Button size="small" theme={source ? "light" : "borderless"} onClick={() => setSource(true)}>Markdown 源码</Button>
        {children(insertImages)}
        {allowExpand && <Button className="md-expand-toggle" size="small" theme="borderless" style={{marginLeft:"auto"}}
          aria-label={expanded ? "退出全屏" : "全屏编辑"}
          icon={expanded ? <IconShrinkScreenStroked /> : <IconFullScreenStroked />}
          onClick={() => setExpanded(!expanded)}>
          <span>{expanded ? "退出全屏" : "全屏编辑"}</span>
        </Button>}
      </div>
      {source ? (
        <div className="md-split">
          <TextArea rows={12} aria-label="Markdown 源码" placeholder={label + "支持 Markdown"} value={value} onChange={onChange} />
          <div className="md-live">
            <Typography.Text type="tertiary" size="small">实时预览</Typography.Text>
            <div className="md-content" dangerouslySetInnerHTML={{__html:html}} />
          </div>
        </div>
      ) : (
        <div className="md-editor">
          <div className="md-tools" role="toolbar" aria-label={label + "格式"}>
            {tools.map(([name, Icon, command, mark, attrs]) => {
              const active = !!(mark && editor.current?.isActive(mark, attrs));
              return (
                <Button key={name} title={name} aria-label={name} aria-pressed={active}
                  theme={active ? "light" : "borderless"} type={active ? "primary" : "tertiary"}
                  icon={<Icon />} onMouseDown={e => e.preventDefault()}
                  onClick={() => { editor.current.chain().focus()[command](attrs).run(); refresh(); }} />
              );
            })}
            <Button theme="borderless" type="tertiary" title="插入链接" aria-label="插入链接"
              icon={<IconLink />} onClick={() => setLink(editor.current.getAttributes("link").href || "")} />
          </div>
          <div ref={host} />
        </div>
      )}
      {link !== null && (
        <FormModal visible title="编辑链接" width="min(440px,92vw)" onCancel={() => { fields.clear(); setLink(null); }}
          onOk={saveLink} okText={link.trim() ? "确定" : "移除链接"}>
          <Input autoFocus size="large" placeholder="https://" value={link} onChange={v => { fields.clear(); setLink(v); }} onEnterPress={saveLink} />
          {fields.error("link")}
        </FormModal>
      )}
    </section>
  );
}
