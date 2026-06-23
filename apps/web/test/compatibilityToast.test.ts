/**
 * CompatibilityToast 单元测试。
 *
 * 覆盖：toast 状态管理、去重逻辑、自动关闭。
 */
import { describe, expect, it, vi } from "vitest";
import {
  maybeTriggerCompatibilityToast,
  RAKKO_CONNECT_TOAST_MESSAGE,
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

  it("uses the fixed Rakko Connect+ message", () => {
    expect(RAKKO_CONNECT_TOAST_MESSAGE).toBe(
      "这个页面可能无法正常运行，建议使用 Rakko Connect+ 运行"
    );
  });

  it("triggers Rakko Connect+ toast for a Google challenge URL", () => {
    const trigger = fakeTrigger();

    triggerRakkoConnectToastForUrl(
      trigger,
      "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dyoutube"
    );

    expect(trigger.show).toHaveBeenCalledWith(
      "www.google.com",
      "captcha_or_bot_protection",
      "use_rakko_connect_plus"
    );
  });

  it("recognizes compatibility messages that describe captcha or bot protection", () => {
    const trigger = fakeTrigger();

    maybeTriggerCompatibilityToast(
      trigger,
      "兼容提示：目标站点正在进行 Cloudflare 验证，代理内无法通过",
      "https://www.cloudflare.com/"
    );

    expect(trigger.show).toHaveBeenCalledWith(
      "www.cloudflare.com",
      "captcha_or_bot_protection",
      "use_rakko_connect_plus"
    );
  });

  it("does not route Cloudflare 525 SSL handshake failures to Rakko Connect+", () => {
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
      "use_rakko_connect_plus"
    );
  });
});
