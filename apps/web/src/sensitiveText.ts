const SENSITIVE_ASSIGNMENT_PATTERN =
  /\b(password|passwd|secret|token|transportToken|api[_-]?key|authorization)\b\s*[:=]\s*([^\s,;]+)/gi;
const BARE_SESSION_PATTERN = /(\/bare-session\/)[^/\s?#]+/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/g;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

/**
 * 统一隐藏初始化和诊断文本里的敏感片段。
 * 错误提示可以给用户看，但不能泄露 token、密钥、密码或 Bare session 路径。
 */
export function redactSensitiveText(value: string | null | undefined): string {
  if (!value) return "";

  return value
    .replace(BARE_SESSION_PATTERN, "$1[已隐藏]")
    .replace(BEARER_PATTERN, "Bearer [已隐藏]")
    .replace(JWT_PATTERN, "[已隐藏]")
    .replace(SENSITIVE_ASSIGNMENT_PATTERN, "$1=[已隐藏]")
    .trim();
}
