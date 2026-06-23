/**
 * transportError — 代理传输层错误响应生成。
 *
 * 从 scramjetTransport.ts 拆分出来。
 * 当 Bare 服务器或目标站点返回错误时，生成用户可读的错误页面或错误响应。
 */
import type { RawHeaders, TransferrableResponse } from "@mercuryworkshop/proxy-transports";
import { readRawHeader } from "./transportHeaders";

type BareLikeError = Error & {
  status?: number;
  body?: { code?: string; message?: string };
};

type TransportErrorDetails = {
  detailKind?: string;
  message: string;
  status: number;
  statusText: string;
};

function sanitizeTransportErrorMessage(message: string): string {
  return message.replace(/\s+/g, " ").trim().slice(0, 240);
}

function isNonJsonBareError(error: unknown): boolean {
  const maybeError = error as { message?: string; name?: string };
  return Boolean(
    maybeError.name === "SyntaxError" &&
      /unexpected token|unexpected end of json|not valid json/i.test(
        maybeError.message || ""
      )
  );
}

function transportErrorMessage(error: unknown): string {
  const maybeBareError = error as BareLikeError;
  if (isNonJsonBareError(error)) {
    return "代理服务返回了 HTML 错误页而不是 Bare JSON，可能是 nginx 502 或上游响应头过大，请稍后重试。";
  }

  return sanitizeTransportErrorMessage(
    maybeBareError.body?.message ||
      maybeBareError.body?.code ||
      maybeBareError.message ||
      "代理传输层请求失败"
  );
}

function statusTextForTransportError(status: number): string {
  if (status === 429) return "Too Many Requests";
  if (status === 401) return "Unauthorized";
  if (status === 403) return "Forbidden";
  if (status === 451) return "Unavailable For Legal Reasons";
  if (status === 502) return "Bad Gateway";
  if (status === 525) return "SSL Handshake Failed";
  return "Proxy Transport Error";
}

function transportErrorDetails(error: unknown): TransportErrorDetails {
  const maybeBareError = error as BareLikeError;
  const status =
    typeof maybeBareError.status === "number" &&
    maybeBareError.status >= 400 &&
    maybeBareError.status <= 599
      ? maybeBareError.status
      : 502;

  return {
    detailKind: isNonJsonBareError(error) ? "bare_non_json_error" : undefined,
    message: transportErrorMessage(error),
    status,
    statusText: statusTextForTransportError(status),
  };
}

function isAbortLikeError(error: unknown): boolean {
  const maybeError = error as { name?: string; message?: string };
  return (
    maybeError.name === "AbortError" ||
    /abort|aborted|cancel/i.test(maybeError.message || "")
  );
}

function isDocumentLikeRequest(headers: RawHeaders): boolean {
  const destination = readRawHeader(headers, "sec-fetch-dest").toLowerCase();
  const accept = readRawHeader(headers, "accept").toLowerCase();
  return (
    destination === "document" ||
    accept.includes("text/html") ||
    accept.includes("application/xhtml")
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "\"": return "&quot;";
      default: return "&#39;";
    }
  });
}

function createDocumentErrorBody(
  status: number,
  statusText: string,
  message: string,
  detailKind?: string
): string {
  let headline = "目标站点暂时无法通过代理打开";
  if (status === 429) headline = "目标站点正在限流";
  else if (status === 401 || status === 403) headline = "目标站点拒绝了代理请求";
  else if (status === 451) headline = "目标站点因法律/地区限制拒绝访问";
  else if (status === 525) headline = "目标站点上游 SSL 握手失败";

  const kindHint = detailKind
    ? `<p style="margin-top:12px;font-size:14px;color:#6b7280;">诊断类型：${escapeHtml(detailKind)}</p>`
    : "";
  const failureMessage = status === 525
    ? "Cloudflare 与目标源站 SSL 握手失败，请稍后重试。"
    : "目标站点请求失败，代理视图无法继续渲染。";
  const failurePayload = JSON.stringify({
    type: "neuvillette:proxy-failure",
    kind: "transport_failed",
    title: headline,
    message: failureMessage,
    detail: message,
    detailKind,
    status,
    statusText,
  });

  return `<!doctype html>
<meta charset="utf-8">
<title>${headline}</title>
<script>
  try {
    parent.postMessage(${failurePayload}, location.origin);
  } catch {}
</script>
<style>
  body {
    margin:0;min-height:100vh;display:grid;place-items:center;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    color:#1f2937;background:#f8fafc;
  }
  main { max-width:560px;padding:32px; }
  h1 { margin:0 0 12px;font-size:24px;font-weight:650; }
  p { margin:0;line-height:1.7;color:#4b5563; }
</style>
<main>
  <h1>${headline}</h1>
  <p>${escapeHtml(message)}</p>
  ${kindHint}
</main>`;
}

export function createTransportErrorResponse(
  error: unknown,
  requestHeaders: RawHeaders = []
): TransferrableResponse {
  if (isAbortLikeError(error)) {
    return {
      body: "",
      headers: [["cache-control", "no-store"]],
      status: 204,
      statusText: "No Content",
    };
  }

  const { detailKind, message, status, statusText } =
    transportErrorDetails(error);
  const documentRequest = isDocumentLikeRequest(requestHeaders);

  return {
    body: documentRequest
      ? createDocumentErrorBody(status, statusText, message, detailKind)
      : "",
    headers: [
      ["content-type", documentRequest ? "text/html; charset=utf-8" : "text/plain; charset=utf-8"],
      ["cache-control", "no-store"],
    ],
    status,
    statusText,
  };
}
