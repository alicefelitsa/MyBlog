import { notifyError, notifySuccess } from "./notifications.js";
import React, { useState, useEffect } from "react";
import FormModal from "./FormModal.jsx";
import { checkFields } from "./validation.jsx";
import {
  Avatar,
  Breadcrumb,
  Tag,
  Typography,
  Button,
  Dropdown,
  Input,
  Modal,
} from "@douyinfe/semi-ui";
import {
  IconExternalOpen,
  IconFullScreenStroked,
  IconShrinkScreenStroked,
  IconSunStroked,
  IconMoonStroked,
  IconChevronDown,
  IconExit,
  IconUser,
  IconLockStroked,
  IconHomeStroked,
} from "@douyinfe/semi-icons";
import "./toolbar.css";

function PostSummary({ posts }) {
  const published = posts.filter((post) => post.Published).length;
  return (
    <div className="post-summary" role="group" aria-label="文章统计">
      {[
        ["全部文章", posts.length, "blue"],
        ["已发布", published, "green"],
        ["草稿", posts.length - published, "grey"],
      ].map(([label, count, color]) => (
        <span key={label}>
          {label}
          <Tag color={color} size="large" shape="circle">{count.toLocaleString()}</Tag>
        </span>
      ))}
    </div>
  );
}

function Password({ api, account, logout, close }) {
  const [form, F] = useState({ Current: "", Next: "", Repeat: "" }),
    [busy, B] = useState(false);
  const size = new TextEncoder().encode(form.Next).length;
  async function submit() {
    if (busy) return;
    if (!checkFields({
      Current: !form.Current && "请输入当前密码",
      Next: !form.Next.trim() ? "请输入新密码" : size < account.minBytes || size > 72
        ? `新密码长度须为 ${account.minBytes} 至 72 字节`
        : form.Next === form.Current && "新密码不能与当前密码相同",
      Repeat: !form.Repeat ? "请再次输入新密码" : form.Next !== form.Repeat && "两次输入的新密码不一致",
    })) return;
    B(true);
    const ok = await api("admin/password", "PUT", {
      Current: form.Current,
      Next: form.Next,
    });
    B(false);
    if (ok) {
      logout();
      notifySuccess("密码已修改，请使用新密码重新登录");
    }
  }
  return (
    <FormModal
      visible
      title="修改密码"
      width="min(440px,94vw)"
      onCancel={() => !busy && close()}
      onOk={submit}
      confirmLoading={busy}
      okText="确认修改"
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {[
          ["Current", "当前密码"],
          ["Next", "新密码"],
          ["Repeat", "确认新密码"],
        ].map(([key, label]) => (
          <div key={key}>
            <Input
              size="large"
              placeholder={label}
              mode="password"
              autoComplete={
                key === "Current" ? "current-password" : "new-password"
              }
              value={form[key]}
              onChange={(v) => { F({ ...form, [key]: v }); }}
              onEnterPress={event => { event.preventDefault(); submit(); }}
            />
          </div>
        ))}
        <small>
          新密码需 {account.minBytes}–72 字节。修改后所有设备都需要重新登录。
        </small>
      </form>
    </FormModal>
  );
}
export default function Toolbar({
  site,
  api,
  go,
  logout,
  title,
  posts,
  dark,
  setDark,
}) {
  const [account, A] = useState(null),
    [full, update] = useState(Boolean(document.fullscreenElement)),
    [editing, E] = useState(false);
  useEffect(() => {
    api("admin/account").then(A);
    function sync() {
      update(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notifyError("当前浏览器不支持全屏或已限制此操作");
    }
  }
  const mode = dark ? "切换浅色模式" : "切换深色模式",
    screen = full ? "退出全屏" : "进入全屏";
  return (
    <>
      <Breadcrumb aria-label="面包屑" className="crumbs">
        <Breadcrumb.Item>
          <Button
            type="tertiary"
            theme="borderless"
            size="small"
            icon={<IconHomeStroked />}
            aria-label="后台首页"
            onClick={() => go(6)}
          >
            <span className="home-label">后台首页</span>
          </Button>
        </Breadcrumb.Item>
        <Breadcrumb.Item>
          <Typography.Text strong aria-current="page">
            {title}
          </Typography.Text>
        </Breadcrumb.Item>
      </Breadcrumb>
      {posts && <PostSummary posts={posts} />}
      <div className="tools">
        <Button
          theme="borderless"
          type="tertiary"
          icon={<IconExternalOpen />}
          className="blog-link"
          onClick={() => window.open(site?.domain || "/", "_blank", "noopener,noreferrer")}
          title="查看博客"
          aria-label="查看博客"
        >
          <span>查看博客</span>
        </Button>
        <Button
          theme="borderless"
          type="tertiary"
          aria-label={screen}
          title={screen}
          onClick={fullscreen}
          icon={
            full ? (
              <IconShrinkScreenStroked size="large" />
            ) : (
              <IconFullScreenStroked size="large" />
            )
          }
        />
        <Button
          theme="borderless"
          type="tertiary"
          aria-label={mode}
          title={mode}
          onClick={() => setDark(!dark)}
          icon={
            dark ? (
              <IconSunStroked size="large" />
            ) : (
              <IconMoonStroked size="large" />
            )
          }
        />
        <Dropdown
          trigger="click"
          position="bottomRight"
          clickToHide
          render={
            <Dropdown.Menu style={{ minWidth: 175 }}>
              <Dropdown.Title>管理员 · {account?.user}</Dropdown.Title>
              <Dropdown.Item icon={<IconUser />} onClick={() => go(4)}>
                个人资料
              </Dropdown.Item>
              <Dropdown.Item
                disabled={!account}
                icon={<IconLockStroked />}
                onClick={() => E(true)}
              >
                修改密码
              </Dropdown.Item>
              <Dropdown.Divider />
              <Dropdown.Item type="danger" icon={<IconExit />} onClick={() => Modal.confirm({
                title: "确认退出登录？",
                content: "退出后需要重新登录，未保存的更改将丢失。",
                maskClosable: false,
                okText: "确认退出",
                cancelText: "取消",
                okButtonProps: { type: "danger" },
                onOk: () => {
                  logout();
                  notifySuccess("已退出登录");
                },
              })}>
                退出登录
              </Dropdown.Item>
            </Dropdown.Menu>
          }
        >
          <Button
            theme="borderless"
            type="tertiary"
            size="large"
            className="account"
            aria-label="管理员菜单"
            aria-haspopup="menu"
          >
            <Avatar size="small" color="blue" src={site?.avatar || undefined}>
              {account?.user?.slice(0, 1).toUpperCase() || "A"}
            </Avatar>
            <span className="username">{account?.user}</span>
            <IconChevronDown size="small" />
          </Button>
        </Dropdown>
      </div>
      {editing && (
        <Password {...{ account, api, logout }} close={() => E(false)} />
      )}
    </>
  );
}
