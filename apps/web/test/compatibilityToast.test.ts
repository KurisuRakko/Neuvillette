/**
 * CompatibilityToast 单元测试。
 *
 * 覆盖：toast 状态管理、去重逻辑、自动关闭。
 */
import { describe, expect, it, vi } from "vitest";
import {
  maybeTriggerCompatibilityToast,
  OPEN_DIRECT_TOAST_MESSAGE,
  triggerOpenDirectToastForUrl,
  triggerRakkoConnectToastForUrl,
  type ToastTrigger
} from "../src/useCompatibilityToast";

describe("CompatibilityToast", () => {
  function fakeTrigger(): ToastTrigger {
    return {
      show: vi.fn(),
      dismiss: vi.fn()
    };
  }

  it("uses the fixed direct-open message", () => {
    expect(OPEN_DIRECT_TOAST_MESSAGE).toBe(
      "这个页面可能无法在代理内完成验证，建议直接打开目标站点"
    );
  });

  it("triggers direct-open toast for a Google challenge URL", () => {
    const trigger = fakeTrigger();

    triggerOpenDirectToastForUrl(
      trigger,
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dyoutube"
    );

    expect(trigger.show).toHaveBeenCalledWith(
      "www.google.com",
      "captcha_or_bot_protection",
      "open_direct"
    );
  });

  it("keeps the old challenge toast function as a direct-open alias", () => {
    const trigger = fakeTrigger();

    triggerRakkoConnectToastForUrl(trigger, "https://www.google.com/sorry/");

    expect(trigger.show).toHaveBeenCalledWith(
      "www.google.com",
      "captcha_or_bot_protection",
      "open_direct"
    );
  });

  it("recognizes compatibility messages that describe captcha or bot protection", () => {
    const trigger = fakeTrigger();

    maybeTriggerCompatibilityToast(
      trigger,
      "兼容提示：目标站点正在进行 Cloudflare 验证，代理内无法保证完成验证",
      "https://www.cloudflare.com/"
    );

    expect(trigger.show).toHaveBeenCalledWith(
      "www.cloudflare.com",
      "captcha_or_bot_protection",
      "open_direct"
    );
  });

  it("does not route Cloudflare 525 SSL handshake failures to direct-open toast", () => {
    const trigger = fakeTrigger();

    maybeTriggerCompatibilityToast(
      trigger,
      "兼容提示：Cloudflare 与目标源站 SSL 握手失败，目标站点上游可能暂时不可用，请稍后重试",
      "https://archiveofourown.org/"
    );

    expect(trigger.show).not.toHaveBeenCalled();
  });

  it("recognizes heuristic empty-page anti-automation messages", () => {
    const trigger = fakeTrigger();

    maybeTriggerCompatibilityToast(
      trigger,
      "兼容提示：目标站点返回了空页面，可能被反自动化策略静默拦截",
      "https://lite.duckduckgo.com/lite/?q=test"
    );

    expect(trigger.show).toHaveBeenCalledWith(
      "lite.duckduckgo.com",
      "captcha_or_bot_protection",
      "open_direct"
    );
  });

  it("does not trigger toast for DNS failure or network connectivity errors", () => {
    const trigger = fakeTrigger();

    maybeTriggerCompatibilityToast(
      trigger,
      "兼容提示：Cannot resolve host: example.invalid",
      "https://example.invalid/"
    );

    // DNS 解析失败不应被误判为 captcha/验证码
    expect(trigger.show).not.toHaveBeenCalled();
  });

  it("does not route preflight_failed or upstream_error to direct-open toast", () => {
    const trigger = fakeTrigger();

    maybeTriggerCompatibilityToast(
      trigger,
      "兼容提示：预检请求失败，目标站点可能暂时不可用，请稍后重试",
      "https://example.com/"
    );

    expect(trigger.show).not.toHaveBeenCalled();
  });
});
