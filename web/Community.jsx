import { notifySuccess } from "./notifications.js";
import { TableText, DataTable, ToolbarHint, Metric, actions, useListFilter } from "./DataTable.jsx";
import React, { useState, useEffect } from "react";
import FormModal from "./FormModal.jsx";
import { textError, checkFields } from "./validation.jsx";
import {
  Button,
  Progress,
  Typography,
  Spin,
  Card,
  Input,
  TextArea,
  Tag,
  Select,
} from "@douyinfe/semi-ui";
import "./community.css";
import { articleIndex, messageParts } from "./articleReference.js";

function discussionLink(c) {
  const page = c.Post === -3 ? "/guestbook" : "/post/" + c.Post;
  return c.Visible ? page + "#comment-" + c.ID : page;
}

function MessageText({ text, post, href, titles }) {
  const parts = messageParts(text, post === -3 ? titles : null);
  const locate = (part, key) => href && part.trim()
    ? <a key={key} className="discussion-link" href={href} target="_blank" rel="noreferrer">{part}</a>
    : part;
  return <>
    {parts.map((part, i) => part.href
      ? <Typography.Text key={i} link={{href: part.href, target: "_blank", rel: "noreferrer"}}>{part.text}</Typography.Text>
      : locate(part.text, i))}
    {href && !parts.some(p => !p.href && p.text.trim()) && locate(" 定位留言", "locate")}
  </>;
}
const TrafficChart = React.lazy(() => import("./TrafficChart.jsx"));
const metrics = { PV: "浏览量", UV: "独立访客", Reads: "文章阅读" };
const periods = [
  { label: "今日", days: 1, offset: 0 },
  { label: "昨日", days: 1, offset: 1 },
  { label: "近 7 天", days: 7, offset: 0 },
  { label: "近 30 天", days: 30, offset: 0 },
];
export function Dashboard({ api, moderate }) {
  const [period, setPeriod] = useState(() =>
    periods.find(item => item.label === history.state?.statsPeriod) ?? periods[0]
  ),
    [stats, S] = useState(null),
    [metric, setMetric] = useState(() => {
      const saved = history.state?.statsMetric;
      return Object.keys(metrics).includes(saved) ? saved : "PV";
    }),
    [refresh, R] = useState(0);
  useEffect(() => {
    let live = true;
    if (!refresh) S(null);
    api(`admin/stats?days=${period.days}&offset=${period.offset}`).then((v) => {
      if (!live) return;
      S(v || false);
      if (v && refresh > 0) notifySuccess("访问统计已刷新");
    });
    return () => {
      live = false;
    };
  }, [period, refresh]);
  return (
    <div className="stack">
      <div className="flex">
        {periods.map((item) => (
          <Button
            key={item.label}
            aria-pressed={period === item}
            theme={period === item ? "solid" : "light"}
            onClick={() => {
              history.replaceState({ ...history.state, statsPeriod: item.label }, "");
              setPeriod(item);
              R(0);
            }}
          >
            {item.label}
          </Button>
        ))}
        <small>{period.days === 1 ? stats?.Trend?.[0]?.Day || period.label : "含今天"} · 北京时间</small>
        <Button onClick={() => R(refresh + 1)}>
          刷新
        </Button>
      </div>
      {!stats ? (
        stats === false ? (
          <Button onClick={() => R(refresh + 1)}>重新加载</Button>
        ) : (
          <Spin />
        )
      ) : (
        <>
          <div className="totals">
            {Object.entries({
              ...metrics,
              Likes: "新增点赞",
              Comments: "收到评论及留言",
              Pending: "全部待审核",
            }).map(([key, label]) => (
              <Metric key={key} value={stats[key]} label={label}>
                {key === "Pending" && (
                  <Button theme="borderless" size="small" onClick={moderate}>
                    去审核 →
                  </Button>
                )}
              </Metric>
            ))}
          </div>
          <Card>
            <div className="flex">
              <b>访问趋势</b>
              {Object.entries(metrics).map(([key, label]) => (
                <Button
                  key={key}
                  aria-pressed={metric === key}
                  type={metric === key ? "primary" : "tertiary"}
                  theme={metric === key ? "light" : "borderless"}
                  onClick={() => {
                    history.replaceState({ ...history.state, statsMetric: key }, "");
                    setMetric(key);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <React.Suspense fallback={<Spin />}>
              <TrafficChart trend={stats.Trend} metric={metric} label={metrics[metric]} period={period.label} />
            </React.Suspense>
          </Card>
          <Card title="热门文章">
            <DataTable
              width={410}
              rows={stats.Top.map((item, i) => ({ ...item, ID: i + 1 }))}
              empty="所选时段暂无文章阅读记录。"
              columns={[
                { title: "排名", dataIndex: "ID", width: 72 },
                { title: "文章标题", dataIndex: "Title", render: (v) => <TableText>{v}</TableText> },
                {
                  title: "阅读量",
                  dataIndex: "Reads",
                  width: 152,
                  render: (n) => (
                    <div className="read-count">
                      <Progress
                        percent={(100 * n) / stats.Top[0].Reads}
                        showInfo={false}
                      />
                      {n}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}
const statuses = { pending: "待审核", approved: "已通过", rejected: "已拒绝" };
export function Moderation({ api, board, posts }) {
  const [sending, setSending] = useState(false);
  const titles = React.useMemo(() => articleIndex(posts), [posts]);
  const listKey = board ? "guestbook" : "comments";
  const [replyTo, R] = useState(null),
    [body, B] = useState(""),
    [source, setSource] = useListFilter(listKey, "source", board ? "board" : "all");
  async function reply() {
    if (sending || !checkFields({ body: textError(body, "回复内容", 1000, true) })) return;
    setSending(true);
    const sent = await api("admin/comments/" + replyTo.ID + "/reply", "POST",
      { Body: body });
    setSending(false);
    if (sent) {
      notifySuccess("回复已发布");
      R(null);
      B("");
      load();
    }
  }
  const [items, S] = useState([]),
    [filter, F] = useListFilter(listKey, "status", "all"),
    [query, Q] = useListFilter(listKey, "search", "");
  async function load() {
    const data = await api("admin/comments");
    if (data) S(data);
  }
  useEffect(() => {
    load();
  }, []);
  async function change(c, status) {
    if (
      await api(
        "admin/comments/" + c.ID,
        "PUT",
        { Status: status },
      )
    ) {
      notifySuccess(statuses[status]);
      await load();
    }
  }
  const subset = items.filter(
    (c) =>
      source === "all" || (source === "board" ? c.Post === -3 : c.Post > 0),
  );
  const list = subset.filter(
    (c) =>
      (filter === "all" || c.Status === filter) &&
      [c.Name, c.Body, c.Title]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );

  return (
    <Card>
      <DataTable
        toolbar={(batchActions) => (
          <div className="flex">
            <Button size="default" onClick={load}>
              刷新
            </Button>
            {batchActions}
            {!board && (
              <Select
                size="default"
                value={source}
                onChange={(v) => {
                  setSource(v);
                }}
                optionList={[
                  { value: "all", label: "全部来源" },
                  { value: "posts", label: "文章评论" },
                  { value: "board", label: "留言板" },
                ]}
              />
            )}
            <Select
              size="default"
              style={{ width: 145 }}
              value={filter}
              onChange={(v) => {
                F(v);
              }}
              optionList={Object.entries({ ...statuses, all: "全部" }).map(
                ([value, label]) => ({
                  value,
                  label:
                    label +
                    " · " +
                    subset.filter((c) => value === "all" || c.Status === value)
                      .length,
                }),
              )}
            />
            <Input
              size="default"
              style={{ width: "min(100% - 44px, 310px)" }}
              showClear
              placeholder="搜索昵称、评论或文章"
              value={query}
              onChange={(v) => {
                Q(v);
              }}
            />
            <ToolbarHint>点公开正文定位，点《标题》看原文。撤回或拒绝会隐藏下级回复。</ToolbarHint>
          </div>
        )}
        list={listKey}
        api={api}
        afterDelete={load}
        width={board ? 810 : 970}
        rows={list}
        query={JSON.stringify([source, filter, query])}
        empty={board ? "暂无符合条件的留言" : "暂无符合条件的评论"}
        columns={[
          {
            title: "昵称",
            dataIndex: "Name",
            width: 115,
            render: (name, c) => (
              <>
                <TableText>{name}</TableText> {c.Author && <Tag color="blue">站长</Tag>}
              </>
            ),
          },
          {
            title: board ? "留言内容" : "评论内容",
            dataIndex: "Body",
            render: (text, c) => (
              <TableText><div className="message">
                {!!c.Parent && (
                  <Typography.Text type="secondary" size="small">
                    回复 {c.Target} · <MessageText titles={titles} text={c.Quote} post={c.Post} />
                  </Typography.Text>
                )}
                <div><MessageText titles={titles} text={text} post={c.Post} href={c.Visible ? discussionLink(c) : undefined} /></div>
              </div></TableText>
            ),
          },
          ...(board
            ? []
            : [
                {
                  title: "来源",
                  dataIndex: "Title",
                  width: 150,
                  render: (title, c) => (
                    <TableText><Typography.Text
                      link={{
                        href: discussionLink(c),
                        target: "_blank",
                        rel: "noreferrer",
                      }}
                    >
                      {title}
                    </Typography.Text></TableText>
                  ),
                },
              ]),
          { title: "提交时间", dataIndex: "Date", width: 130 },
          {
            title: "审核状态",
            dataIndex: "Status",
            width: 100,
            render: (status) => (
              <Tag
                color={
                  { approved: "green", rejected: "red", pending: "orange" }[
                    status
                  ]
                }
              >
                {statuses[status]}
              </Tag>
            ),
          },
          actions(218, (c) => (
            <>
              {c.Status === "approved" && (
                <Button
                  theme="solid"
                  onClick={() => {
                    R(c);
                    B("");
                  }}
                >
                  回复
                </Button>
              )}
              {c.Status !== "approved" && (
                <Button theme="solid" onClick={() => change(c, "approved")}>
                  通过
                </Button>
              )}
              {c.Status !== "rejected" && (
                <Button onClick={() => change(c, "rejected")}>拒绝</Button>
              )}
              {c.Status !== "pending" && (
                <Button title="撤回重审" onClick={() => change(c, "pending")}>撤回</Button>
              )}
            </>
          )),
        ]}
      />
      {replyTo && (
        <FormModal
          visible
          title={"回复 " + replyTo.Name}
          width="min(520px,94vw)"
          onCancel={() => { if (!sending) { R(null); } }}
          onOk={reply}
          okText="发布回复"
          confirmLoading={sending}
        >
          <p><MessageText titles={titles} text={replyTo.Body} post={replyTo.Post} /></p>
          <TextArea
            rows={5}
            value={body}
            onChange={B}
            placeholder="以博主身份回复"
            maxLength={1000}
          />
        </FormModal>
      )}
    </Card>
  );
}
