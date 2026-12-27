import { notifySuccess } from "./notifications.js";
import React, { useState, useRef, useLayoutEffect } from "react";
import { Popover, Table, Pagination, Card, Typography, Button, Modal, Checkbox } from "@douyinfe/semi-ui";

export function TableText({ children }) {
  const ref = useRef(null);
  const [fullText, setFullText] = useState("");
  const clipped = !!fullText;
  const tap = window.matchMedia("(hover: none), (pointer: coarse)").matches;

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setFullText(el.scrollHeight > el.clientHeight ? el.innerText : "");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children, clipped]);

  const cell = (
    <div
      ref={ref}
      className="table-text"
      onClickCapture={clipped && tap ? (event) => event.preventDefault() : undefined}
    >
      {children}
    </div>
  );
  if (!clipped) return cell;
  return (
    <Popover
      trigger={tap ? "click" : "hover"}
      position="top"
      content={<div className="table-text-full">{fullText}</div>}
    >
      {cell}
    </Popover>
  );
}

const sizes = [10, 15, 20, 30, 50, 100];
const warnings = {
  posts: "关联评论和点赞也会删除。",
  comments: "下级回复也会删除。",
  guestbook: "下级回复也会删除。",
  category: "如有分类仍在使用，整批将保留。",
  tag: "如有标签仍在使用，整批将保留。",
  media: "如有图片仍在使用，整批将保留。",
};
export function useListFilter(list, field, initial) {
  const key = "admin.list." + list + "." + field;
  const [value, setValue] = useState(() => sessionStorage.getItem(key) ?? initial);
  return [value, (next) => {
    if (next === value) return;
    sessionStorage.removeItem("admin.list." + list + ".page");
    if (next === initial) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, next);
    setValue(next);
  }];
}
export function ToolbarHint({ children }) {
  return (
    <div className="toolbar-hint">
      <span>{children}</span>
      <Button aria-label="操作提示" theme="borderless" onClick={() => Modal.info({
        title: "操作提示", content: children, maskClosable: false,
      })}>
        ⓘ
      </Button>
    </div>
  );
}

export function DataTable({
  query = "",
  toolbar,
  extraActions,
  list,
  api,
  afterDelete,
  rows,
  columns,
  renderCard,
  empty = "暂无数据",
  width = 560,
}) {
  const storageKey = list && "admin.list." + list + ".page";
  const [pageSize, setPageSize] = useState(() => {
    const size = storageKey && Number(sessionStorage.getItem(storageKey + "Size"));
    return sizes.includes(size) ? size : 15;
  });
  const [selected, select] = useState([]);
  const [previousQuery, setPreviousQuery] = useState(query);
  const [page, setPage] = useState(() => {
    const saved = storageKey && Number(sessionStorage.getItem(storageKey));
    return Number.isSafeInteger(saved) && saved > 0 ? saved : 1;
  });
  if (previousQuery !== query) {
    setPreviousQuery(query);
    select([]);
    setPage(1);
  }
  const current = Math.min(
    page,
    Math.max(1, Math.ceil(rows.length / pageSize)),
  );
  useLayoutEffect(() => {
    // 请求期间的空列表不能覆盖已保存的页码。数据减少时才修正越界页。
    if (!rows.length || current === page) return;
    setPage(current);
    if (storageKey) sessionStorage.setItem(storageKey, String(current));
  }, [current, page, rows.length, storageKey]);
  // Media already arrives in descending SQLite rowid order. Preserve dashboard rankings.
  const ordered = React.useMemo(() => list && !renderCard
    ? [...rows].sort((a, b) => b.ID - a.ID)
    : rows, [rows, list, renderCard]);
  const visible = ordered.slice((current - 1) * pageSize, current * pageSize);
  const checkedRows = visible.filter(row => selected.includes(row.ID));
  const checked = checkedRows.map(row => row.ID);
  function removeSelected() {
    Modal.confirm({
      maskClosable: false,
      title: "确认删除选中的 " + checked.length + " 条记录？",
      content: (warnings[list] || "") + "此操作无法撤销。",
      okText: "确认删除",
      okButtonProps: { type: "danger" },
      onOk: async () => {
        if (await api("admin/batch-delete/" + list, "POST", checked.map(String))) {
          select([]);
          await afterDelete(checked);
          notifySuccess("已删除选中的 " + checked.length + " 条记录");
        }
      },
    });
  }
  return (
    <>
      {toolbar?.(
        <>
          <Button size="default" htmlType="button" type="danger" disabled={!checked.length} onClick={removeSelected}>
            {checked.length ? `批量删除（${checked.length}）` : "批量删除"}
          </Button>
          {extraActions?.(checkedRows, () => select([]))}
          {renderCard && (
            <Checkbox
              disabled={!visible.length}
              checked={!!visible.length && checked.length === visible.length}
              indeterminate={checked.length > 0 && checked.length < visible.length}
              onChange={e => select(e.target.checked ? visible.map(row => row.ID) : [])}
            >
              全选本页
            </Checkbox>
          )}
        </>
      )}
    <div className="data-table">
      <div className="table-scroll" key={query + ":" + current + "-" + pageSize}>
        {renderCard ? (
          visible.length ? (
            <div className="media-grid">
              {visible.map(row => renderCard(row, checked.includes(row.ID), enabled =>
                select(prev => enabled ? [...prev, row.ID] : prev.filter(id => id !== row.ID))
              ))}
            </div>
          ) : <Typography.Text type="secondary">{empty}</Typography.Text>
        ) : <Table
          rowKey="ID"
          rowSelection={api ? { selectedRowKeys: checked, onChange: select } : undefined}
          style={{ minWidth: width + (api ? 48 + 72 : 0) }}
          columns={api ? [{ title: "ID", dataIndex: "ID", width: 72 }, ...columns] : columns}
          dataSource={visible}
          empty={empty}
          pagination={false}
        />}
      </div>
      {(list || rows.length > pageSize) && (
        <div className="table-pages">
          <Typography.Text type="secondary">共 {rows.length} 条</Typography.Text>
          <Pagination
            total={rows.length}
            currentPage={current}
            pageSize={pageSize}
            pageSizeOpts={sizes}
            showSizeChanger
            showQuickJumper
            popoverPosition="top"
            onChange={(next, size) => {
              if (storageKey) {
                sessionStorage.setItem(storageKey, String(next));
                sessionStorage.setItem(storageKey + "Size", String(size));
              }
              select([]);
              setPage(next);
              setPageSize(size);
            }}
          />
        </div>
      )}
    </div>
    </>
  );
}

export function actions(width, render) {
  return {
    title: "操作",
    key: "actions",
    className: "actions-column",
    width,
    render: (_, row) => <div className="row-actions">{render(row)}</div>,
  };
}
export function Metric({ label, value, children }) {
  return (
    <Card>
      <Typography.Text type="secondary">{label}</Typography.Text>
      <div className="metric-value">
        <Typography.Title heading={3}>
          {value.toLocaleString()}
        </Typography.Title>
        {children}
      </div>
    </Card>
  );
}
