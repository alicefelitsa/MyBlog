import React, { useId, useState } from "react";
import { Toast } from "@douyinfe/semi-ui";

export function notifyError(message) {
  Toast.error({ id: "error:" + message, content: message });
}

export function useFields() {
  const [errors, set] = useState({});
  const prefix = useId();
  function check(messages) {
    const first = Object.keys(messages).find(key => messages[key]);
    set(messages);
    if (first) requestAnimationFrame(() => {
      document.getElementById(prefix + first)?.scrollIntoView({ block: "nearest" });
    });
    return !first;
  }
  function clear(...keys) {
    if (!keys.length) return set({});
    set(old => {
      if (!keys.some(k => old[k])) return old;
      const next = { ...old };
      keys.forEach(k => delete next[k]);
      return next;
    });
  }
  function error(key) {
    return errors[key] ? (
      <div id={prefix + key} className="field-error" role="alert">{errors[key]}</div>
    ) : null;
  }
  function server(message, key) {
    if (!key) return false;
    check({ [key]: message });
    return true;
  }
  return { check, clear, error, server, errors };
}

export function textError(value, label, limit, required = false) {
  const text = (value ?? "").trim();
  if (required && !text) return "请填写" + label;
  if (Array.from(text).length > limit) return label + "不能超过 " + limit + " 字";
}

const bytes = value => new TextEncoder().encode(value).length;
export function webURL(value, secure = false) {
  if (!/^https?:\/\/[^/?#\s]/i.test(value) || /[\\\s]/.test(value) ||
      /^https?:\/\/[^/?#]*@/i.test(value) || /%(?![\da-f]{2})/i.test(value.split(/[?#]/)[0])) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && (!secure || url.protocol === "https:");
  } catch { return false; }
}

export function emailValid(value) {
  return /^[^\s@<>(),:;"\\[\]]+@[\p{L}\p{N}.-]+$/u.test(value) &&
    !/(^\.|\.$|\.@|@\.|\.\.)/.test(value);
}

function originValid(value) {
  const raw = value.includes("://") ? value : "https://" + value;
  if (!webURL(raw) || !/^https?:\/\/[^/?#]+\/?$/i.test(raw) || /:\/?$/.test(raw)) return false;
  const { hostname, port } = new URL(raw);
  return port !== "0" && hostname.length <= 253 && (hostname.startsWith("[") ||
    hostname.split(".").every(label => /^[a-z0-9-]{1,63}$/i.test(label) && !/^-|-$/.test(label)));
}

export function siteErrors(data, fields) {
  const errors = {};
  for (const [label, key, limit] of fields) {
    const value = (data[key] ?? "").trim();
    if (key.endsWith("PageSize")) {
      if (data[key] != null && (!/^\d{1,3}$/.test(value) || +value < 1 || +value > 100))
        errors[key] = label + "须为 1 至 100 的整数";
      continue;
    }
    errors[key] = textError(value, label, limit, key === "name" || key === "title");
    if (!value || errors[key]) continue;
    if (key === "domain" && !originValid(value)) errors[key] = "请填写有效的站点域名，不含路径、参数或锚点";
    if (key === "email" && !emailValid(value)) errors[key] = "邮箱格式不正确";
    if (key === "github" && !webURL(value, true)) errors[key] = "请填写完整的 HTTPS 链接";
  }
  return errors;
}

export function friendErrors(item) {
  const url = item.URL.trim(), logo = item.Logo.trim();
  return {
    Name: textError(item.Name, "站点名称", 60, true),
    URL: !url ? "请填写网站地址" : !webURL(url) ? "请填写以 http:// 或 https:// 开头的完整网址"
      : bytes(url) > 2048 && "网站地址不能超过 2048 字节",
    Description: textError(item.Description, "一句话介绍", 200),
    Logo: logo && (!logo.startsWith("https://") || !webURL(logo)) ? "图标地址须使用完整的 HTTPS 链接"
      : bytes(logo) > 2048 && "图标地址不能超过 2048 字节",
    Priority: !Number.isSafeInteger(Number(item.Priority)) && "排序值应为整数",
  };
}

export async function imageError(file) {
  if (file.size > 8 * 1024 * 1024) return "图片不能超过 8 MB";
  try {
    const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const signature = header.join(",");
    if (!(signature === "137,80,78,71" || signature === "71,73,70,56" ||
          signature.startsWith("255,216,255,"))) return "仅支持 PNG、JPG 和 GIF 图片";
    const bitmap = await createImageBitmap(file);
    const pixels = bitmap.width * bitmap.height;
    bitmap.close();
    if (pixels > 20000000) return "图片不能超过 2000 万像素";
  } catch {
    return "无法读取图片，请检查文件";
  }
}
