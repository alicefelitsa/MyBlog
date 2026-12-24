import { Toast } from "@douyinfe/semi-ui";

// Semi 会更新同一 ID 的 Toast，连续操作时复用现有提示。
const errorId = "admin-error";

export function notifyError(content) {
  Toast.error({ id: errorId, content });
}

export function clearError() {
  Toast.close(errorId);
}

export function notifySuccess(content, options = {}) {
  Toast.success({ id: "admin-success", content, ...options });
}
