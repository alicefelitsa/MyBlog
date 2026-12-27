import { notifySuccess } from "./notifications.js";
import { DataTable, ToolbarHint, actions } from "./DataTable.jsx";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import FormModal from "./FormModal.jsx";
import { friendErrors, textError, checkFields } from "./validation.jsx";
import {
  Button,
  Switch,
  Card,
  Input,
  TextArea,
  InputNumber,
  Popover,
  Typography,
  Space,
  Spin,
} from "@douyinfe/semi-ui";
export function SocialSettings({ api }) {
  const [saved, setSaved] = useState(null);
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api("social").then((settings) => {
      setSaved(settings);
      setData(settings);
    });
  }, []);
  if (!data) return <Spin />;
  const change = (k) => (v) => {
    setData((old) => ({ ...old, [k]: v }));
  };
  async function save() {
    if (saving || !checkFields({
      BoardIntro: textError(data.BoardIntro, "留言板介绍", 500),
      LinksIntro: textError(data.LinksIntro, "友链页介绍", 500),
    })) return;
    setSaving(true);
    try {
      if (await api("admin/social", "PUT", data)) {
        setSaved(data);
        notifySuccess("互动设置已保存");
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card className="settings-card">
      <div className="settings-scroll">
        <div className="stack settings">
          <DataTable
            width={515}
            rows={[
              [
                "Replies",
                "允许访客回复",
                "适用于文章和留言板。关闭后保留历史回复，博主仍可在后台回复。",
              ],
              [
                "Review",
                "文章评论审核",
                "开启后，访客评论及回复需审核通过才公开。",
              ],
              [
                "Board",
                "启用留言板",
                "关闭后隐藏菜单和页面，已保存的留言仍可管理。",
              ],
              ["BoardReview", "留言板审核", "关闭后，新留言及回复直接公开。"],
              ["Links", "启用友情链接", "关闭后隐藏友链菜单和页面。"],
            ].map(([ID, name, hint]) => ({ ID, name, hint }))}
            columns={[
              { title: "设置项", dataIndex: "name", width: 145 },
              { title: "说明", dataIndex: "hint" },
              {
                title: "启用",
                key: "switch",
                width: 82,
                render: (_, item) => (
                  <Switch
                    aria-label={item.name}
                    checked={data[item.ID]}
                    onChange={change(item.ID)}
                  />
                ),
              },
            ]}
          />
          {[
            ["BoardIntro", "留言板介绍"],
            ["LinksIntro", "友链页介绍"],
          ].map(([k, name]) => (
            <div key={k}>
              <Typography.Text strong>{name}</Typography.Text>
              <TextArea
                maxLength={500}
                rows={3}
                value={data[k]}
                onChange={change(k)}
                placeholder={name}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flex settings-actions">
        <Button theme="solid" loading={saving} onClick={save}>
          保存互动设置
        </Button>
        <Button disabled={saving} onClick={() => { setData(saved); notifySuccess("已撤销更改"); }}>
          撤销更改
        </Button>
      </div>
    </Card>
  );
}

function FriendDescription({ text }) {
  const ref = useRef(null);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setClipped(el.scrollHeight > el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, clipped]);

  const description = <span ref={ref} className="friend-description">{text}</span>;
  if (!clipped) return description;
  return (
    <Popover
      trigger="hover"
      position="top"
      content={<div className="friend-description-full">{text}</div>}
    >
      {description}
    </Popover>
  );
}

export function Friends({ api }) {
  const [saving, setSaving] = useState(false);
  const [items, S] = useState([]),
    [item, E] = useState(null);
  async function load() {
    const list = await api("admin/links");
    if (list) S(list);
  }
  useEffect(() => {
    load();
  }, []);
  async function save() {
    if (saving || !checkFields(friendErrors(item))) return;
    setSaving(true);
    const result = await api(
      "admin/links" + (item.ID ? "/" + item.ID : ""),
      item.ID ? "PUT" : "POST",
      { ...item, Priority: Number(item.Priority) },
    );
    setSaving(false);
    if (result) {
      notifySuccess("友链已保存");
      E(null);
      load();
    }
  }
  async function update(f) {
    if (await api("admin/links/" + f.ID, "PUT", { ...f, Enabled: !f.Enabled })) {
      notifySuccess(f.Enabled ? "友链已隐藏" : "友链已公开");
      load();
    }
  }
  return (
    <Card>
      <DataTable
        toolbar={(batchActions) => (
          <div className="flex">
            <Button
              size="default"
              theme="solid"
              onClick={() =>
                E({
                  Name: "",
                  URL: "",
                  Logo: "",
                  Description: "",
                  Priority: 0,
                  Enabled: true,
                })
              }
            >
              新增友链
            </Button>
            {batchActions}
            <Typography.Text
              link={{ href: "/links", target: "_blank", rel: "noreferrer" }}
            >
              查看友链页 ↗
            </Typography.Text>
            <ToolbarHint>排序值越大越靠前。可在互动设置中修改介绍或关闭整个页面。</ToolbarHint>
          </div>
        )}
        list="links"
        api={api}
        afterDelete={load}
        rows={items}
        width={75 + 155 + 240 + 360 + 120 + 96}
        empty="还没有友情链接。"
        columns={[
          { title: "排序", dataIndex: "Priority", width: 75 },
          {
            title: "站点名称",
            dataIndex: "Name",
            width: 155,
            render: (name, f) => (
              <Typography.Text
                link={{ href: f.URL, target: "_blank", rel: "noreferrer" }}
              >
                {name} ↗
              </Typography.Text>
            ),
          },
          { title: "网站地址", dataIndex: "URL", width: 240 },
          {
            title: "简介",
            dataIndex: "Description",
            render: (v) => v ? <FriendDescription text={v} /> : "—",
          },
          {
            title: "展示状态",
            dataIndex: "Enabled",
            width: 120,
            render: (v, f) => (
              <Space>
                <Switch
                  aria-label={"展示" + f.Name}
                  checked={v}
                  onChange={() => update(f)}
                />
                {v ? "展示" : "隐藏"}
              </Space>
            ),
          },
          actions(96, (f) => (
            <>
              <Button onClick={() => E(f)}>编辑</Button>
            </>
          )),
        ]}
      />
      {item && (
        <FormModal
          visible
          title={item.ID ? "编辑友链" : "新增友链"}
          width="min(540px,94vw)"
          onCancel={() => { if (!saving) { E(null); } }}
          confirmLoading={saving}
          onOk={save}
          okText="保存友链"
        >
          <div className="stack editor">
            {[
              ["Name", "站点名称", 60],
              ["URL", "网站地址", 2048],
              ["Description", "一句话介绍", 200],
              ["Logo", "图标地址（可选 HTTPS）", 2048],
            ].map(([k, label, n]) => (
              <div key={k}>
                <Input
                  size="large"
                  prefix={label}
                  placeholder={label}
                  maxLength={n}
                  value={String(item[k])}
                  onChange={(v) => { E({ ...item, [k]: v }); }}
                />
              </div>
            ))}
            <div>
              <InputNumber
                style={{ width: "100%" }}
                prefix="排序值"
                size="large"
                value={item.Priority}
                onChange={(v) => { E({ ...item, Priority: v }); }}
              />
            </div>
            <div className="flex">
              <Switch
                checked={item.Enabled}
                onChange={(v) => E({ ...item, Enabled: v })}
              />
              公开展示
            </div>
          </div>
        </FormModal>
      )}
    </Card>
  );
}
