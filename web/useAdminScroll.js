import { useLayoutEffect } from "react";

const key = "admin:reload";
const areas = [
  "html",
  ".admin-sider .semi-navigation-list-wrapper",
  ".workspace",
  ".workspace .table-scroll",
  ".workspace .settings-scroll",
  ".site-tabs .semi-tabs-content",
];

export function useAdminScroll(page) {
  useLayoutEffect(() => {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(key));
    } catch { /* 忽略损坏的滚动记录。 */ }
    sessionStorage.removeItem(key);
    function save() {
      const positions = {};
      for (const selector of areas) {
        const el = document.querySelector(selector);
        if (el && (el.scrollTop || el.scrollLeft)) {
          positions[selector] = [el.scrollLeft, el.scrollTop];
        }
      }
      sessionStorage.setItem(key, JSON.stringify({ page, positions }));
    }
    window.addEventListener("pagehide", save);
    const controller = new AbortController();
    if (saved?.page === page && performance.getEntriesByType("navigation")[0]?.type === "reload") {
      const targets = areas.filter(selector => {
        const point = saved.positions?.[selector];
        return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
      });
      if (targets.length) restore(targets, saved.positions, controller);
    }
    return () => {
      controller.abort();
      window.removeEventListener("pagehide", save);
    };
  }, [page]);
}

function restore(targets, positions, controller) {
  const { signal } = controller;
  // 列表、图表和设置表单异步挂载，图片与字体也会改变可滚动范围。
  const resize = new ResizeObserver(apply);
  const changes = new MutationObserver(apply);
  function apply() {
    if (signal.aborted) return;
    for (const selector of targets) {
      const el = document.querySelector(selector);
      if (!el) continue;
      for (const child of el.children) resize.observe(child);
      const [left, top] = positions[selector];
      if (el.scrollLeft !== left || el.scrollTop !== top) {
        el.scrollTo({ left, top, behavior: "instant" });
      }
    }
  }
  signal.addEventListener("abort", () => {
    changes.disconnect();
    resize.disconnect();
  });
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "pagehide"]) {
    window.addEventListener(event, () => controller.abort(), { signal, passive: true });
  }
  changes.observe(document.getElementById("app"), { childList: true, subtree: true });
  apply();
}
