/**
 * 兼容性冒烟测试（Playwright）。
 *
 * 验证代理页面基本可用、兼容性提示可见、诊断端点正常。
 * 使用 dev auth 模式绕过 Priestess 登录。
 *
 * 默认只跑本地 mock / example.com / 本地 API，不依赖真实外网。
 * 设置 SMOKE_COMPAT=1 才跑真实站点冒烟。
 */
import { expect, test, type Page } from "@playwright/test";
import {
  shouldRunCompat,
  SITE_SMOKE_TARGETS,
  validateSiteSmokeOutcome,
  type SiteSmokeTarget
} from "./siteSmokeTargets.js";

const DEFAULT_URL = "https://lite.duckduckgo.com/lite/";
const PRODUCT_NAME = "Neuvillette";
const OPEN_DIRECT_TOAST_MESSAGE =
  "这个页面可能无法在代理内完成验证，建议直接打开目标站点";
const DIAGNOSE_FETCH_COUNTER_KEY = "__neuvilletteDiagnoseFetchCalls";

type DiagnoseFetchMock = {
  targetIncludes: string;
  body: unknown;
};

async function trackDiagnoseFetches(
  page: Page,
  mock?: DiagnoseFetchMock
): Promise<void> {
  await page.addInitScript(
    ({ key, mock }) => {
      const counters = window as unknown as Record<string, number>;
      counters[key] = 0;
      const originalFetch = window.fetch.bind(window);
      window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl =
          typeof input === "string" || input instanceof URL
            ? String(input)
            : input.url;
        const requestUrl = new URL(rawUrl, window.location.href);
        if (requestUrl.pathname === "/api/proxy/diagnose") {
          counters[key] = (counters[key] || 0) + 1;
          const target = requestUrl.searchParams.get("url") || "";
          if (mock && target.includes(mock.targetIncludes)) {
            return new Response(JSON.stringify(mock.body), {
              headers: { "Content-Type": "application/json" }
            });
          }
        }
        return originalFetch(input, init);
      }) as typeof window.fetch;
    },
    { key: DIAGNOSE_FETCH_COUNTER_KEY, mock }
  );
}

async function readDiagnoseFetchCalls(page: Page): Promise<number> {
  return page.evaluate(
    (key) => (window as unknown as Record<string, number>)[key] || 0,
    DIAGNOSE_FETCH_COUNTER_KEY
  );
}

async function submitAddressNavigation(
  page: Page,
  targetUrl: string
): Promise<void> {
  const addressInput = page.locator(".address-field input");
  if (await addressInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await addressInput.fill(targetUrl);
    await expect(addressInput).toHaveValue(targetUrl);

    // 地址栏在真实导航时可能被 React 重新挂载；提交表单能保留同一条产品路径，
    // WebKit 在 reload 后需要等一帧让 React 收到 input 更新，再触发 submit。
    await page.locator(".address-form").evaluate(async (form) => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    return;
  }

  const starterSearch = page.getByRole("textbox", {
    name: "Neuvillette search"
  });
  await expect(starterSearch).toBeVisible({ timeout: 15_000 });
  await starterSearch.fill(targetUrl);
  await page.getByRole("button", { name: "Search" }).click();
}

test.describe("compatibility smoke", () => {
  test("app shell loads and shows login gate", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".login-gate")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".login-gate h1")).toHaveText(PRODUCT_NAME);
    await expect(page.locator(".login-gate p").first()).toHaveText(
      "Discover. Innovate. Implementation."
    );
    await expect(page.getByText("Powered by DuckDuckGo Lite")).toBeHidden();
  });

  test("dev auth login flow", async ({ page }) => {
    await page.goto("/auth/dev-login");
    // 开发登录后应重定向到首页
    await page.waitForURL("/", { timeout: 10_000 });
    // 起始页已有搜索框，避免在外层浏览器栏下再堆一条应用地址栏。
    await expect(page.locator(".topbar")).toBeHidden({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: PRODUCT_NAME })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Neuvillette search" })).toBeVisible();
    await expect(page.getByText("Powered by DuckDuckGo Lite")).toBeHidden();
  });

  test("Neuvillette shell submits keyword searches with default search engine", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("youtube music");
    await page.getByRole("button", { name: "Search" }).click();

    await expect(page.locator(".address-field input")).toHaveValue(
      "https://www.google.com/search?q=youtube+music",
      { timeout: 10_000 }
    );
  });

  test("Neuvillette shell opens starter shortcuts through the proxy shell", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    for (const shortcut of [
      { label: "YouTube", iconHost: "youtube.com" },
      { label: "X", iconHost: "x.com" },
      { label: "ChatGPT", iconHost: "chatgpt.com" },
      { label: "AO3", iconHost: "archiveofourown.org" }
    ]) {
      const button = page.getByRole("button", { name: shortcut.label });

      await expect(button).toBeVisible({
        timeout: 10_000
      });
      await expect(button.locator(".rakko-quick-link-icon")).toHaveAttribute(
        "src",
        new RegExp(shortcut.iconHost.replaceAll(".", "\\."))
      );
    }

    await page.getByRole("button", { name: "YouTube" }).click();

    await expect(page.locator(".address-field input")).toHaveValue(
      "https://www.youtube.com/",
      { timeout: 10_000 }
    );
    await expect(page.locator(".address-display-title")).toHaveText(
      /^(youtube\.com|YouTube)$/,
      { timeout: 10_000 }
    );
    await expect(page.locator(".tab-chip.active .chip-label")).not.toHaveText(
      PRODUCT_NAME
    );
  });

  test("Neuvillette shell still accepts direct URLs", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();

    await expect(page.locator(".address-field input")).toHaveValue(
      "https://example.com/",
      { timeout: 10_000 }
    );
  });

  test("current status shows observed traffic instead of static network estimates", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();

    const currentStatus = page.locator(".current-status");
    await expect(currentStatus).toBeVisible({ timeout: 10_000 });
    await expect(currentStatus.locator(".status-label")).toHaveText(/^(在线|收发中)$/);
    await expect(currentStatus.locator(".status-detail")).not.toContainText("Mbps");
    await expect(currentStatus.locator(".status-detail")).not.toContainText("ONLINE");
    await expect(currentStatus).toHaveAttribute(
      "title",
      /当前实际接收：/
    );
  });

  test("proxy frames load target page correctly", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.locator(".address-field input")).toHaveValue(
      "https://example.com/",
      { timeout: 10_000 }
    );

    // 验证代理 frame 正确加载目标页内容
    await expect
      .poll(
        async () => {
          for (const frame of page.frames()) {
            if (frame === page.mainFrame()) continue;
            try {
              const text = await frame.evaluate(() =>
                document.body?.innerText?.substring(0, 200)
              );
              if (text && text.includes("Example Domain")) return true;
            } catch {
              // frame 可能短暂不可访问
            }
          }
          return false;
        },
        { timeout: 15_000 }
      )
      .toBe(true);
  });

  test("toolbar search and new tab button work correctly", async ({ page }) => {
    await page.addInitScript(() => {
      let fullscreenActive = false;

      Object.defineProperty(Document.prototype, "fullscreenElement", {
        configurable: true,
        get() {
          return fullscreenActive ? document.documentElement : null;
        }
      });

      Element.prototype.requestFullscreen = () => {
        fullscreenActive = true;
        document.documentElement.dataset.fullscreenMock = "true";
        return Promise.resolve();
      };

      Document.prototype.exitFullscreen = () => {
        fullscreenActive = false;
        document.documentElement.dataset.fullscreenMock = "false";
        return Promise.resolve();
      };
    });

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const viewportShell = page.locator(".viewport-shell");
    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("youtube music");
    await page.getByRole("button", { name: "Search" }).click();

    const topbar = page.locator(".topbar");
    await expect(topbar).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-fullscreen-mock",
      "true"
    );
    await page.getByRole("button", { name: "新建搜索标签页" }).click();

    // 回到搜索主页后 topbar 保持可见（新版 UI），搜索框应正常显示
    await expect(
      page.getByRole("textbox", { name: "Neuvillette search" })
    ).toBeVisible({ timeout: 10_000 });
    await expect(viewportShell).toHaveAttribute("data-surface", "starter");
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-fullscreen-mock",
      "true"
    );
    await expect(page.locator(".rakko-intro-card")).toHaveCount(0);
    await expect(page.locator(".rakko-search-home.instant")).toBeVisible();
    await expect(viewportShell).toHaveAttribute("data-surface", "starter");
    await expect(page.locator(".rakko-search-home.instant")).toHaveCSS(
      "animation-name",
      "vp-surface-enter"
    );
    await expect(
      page.getByRole("textbox", { name: "Neuvillette search" })
    ).toBeVisible();
    await expect(page.locator(".rakko-search-form")).toHaveCSS(
      "animation-name",
      "none"
    );

    await page.getByRole("textbox", { name: "Neuvillette search" }).fill(
      "https://example.com/"
    );
    await page.getByRole("button", { name: "Search" }).click();
    await expect(topbar).toBeVisible({ timeout: 10_000 });

    await expect(viewportShell).toHaveAttribute("data-surface", "proxy");
    await expect(page.locator(".frame-host.active")).toHaveCSS(
      "animation-name",
      "vp-frame-enter"
    );

    await topbar.getByRole("button", { name: "更多" }).click();
    await page.getByRole("menuitem", { name: "设置" }).click();
    const appSettingsDialog = page.getByRole("dialog", { name: "设置" });
    await expect(appSettingsDialog).toBeVisible();
    await expect(appSettingsDialog).toHaveCSS(
      "animation-name",
      "settings-panel-in"
    );
    const logoutButtonBox = await appSettingsDialog
      .getByRole("button", { name: "退出" })
      .boundingBox();
    expect(logoutButtonBox).not.toBeNull();
    expect(logoutButtonBox!.width).toBeLessThanOrEqual(120);
    await appSettingsDialog.getByRole("button", { name: "关闭设置" }).click();
    await expect(appSettingsDialog).toBeHidden();

    await expect(topbar.getByRole("button", { name: "新建搜索标签页" }))
      .toBeVisible();
    const topbarButtons = topbar.locator("button.icon-button");
    await expect(topbarButtons).toHaveCount(6);
    await expect(topbarButtons.nth(0)).toHaveAttribute("aria-label", "返回");
    await expect(topbarButtons.nth(1)).toHaveAttribute("aria-label", "前进");
    await expect(topbarButtons.nth(3)).toHaveAttribute("aria-label", "标签页总览");
    await expect(topbarButtons.nth(4)).toHaveAttribute("aria-label", "更多");
    await expect(topbarButtons.last()).toHaveAttribute("aria-label", "收起顶栏");
    await topbarButtons.last().click();
    const floatingControl = page.locator(".floating-control");
    await expect(floatingControl).toBeVisible({
      timeout: 10_000
    });
    const floatingBox = await floatingControl.boundingBox();
    expect(floatingBox).not.toBeNull();
    // 默认 y=64，不贴着目标站顶部按钮
    expect(floatingBox!.y).toBeGreaterThanOrEqual(48);
    // 胶囊不超出视口右边界
    const viewportWidth = page.viewportSize()?.width ?? 1280;
    expect(floatingBox!.x + floatingBox!.width).toBeLessThanOrEqual(viewportWidth - 8);
    expect(floatingBox!.width).toBeLessThanOrEqual(156);
    // 域名文本可见
    await expect(floatingControl.locator(".floating-domain-text")).toContainText(
      "example.com"
    );
    // aria-label 包含当前站点
    await expect(floatingControl).toHaveAttribute(
      "aria-label",
      /当前站点 example\.com/
    );

    // 展开顶栏，导航到另一个普通站点，验证 proxy 域名切换过渡
    await floatingControl.click();
    await expect(topbar).toBeVisible({ timeout: 5_000 });
    await page.getByRole("textbox", { name: "地址" }).fill(
      "https://example.org/"
    );
    await page.keyboard.press("Enter");
    await expect(viewportShell).toHaveAttribute("data-surface", "proxy", {
      timeout: 10_000
    });
    await expect(viewportShell).toHaveAttribute(
      "data-surface-key",
      "proxy:example.org"
    );
  });

  test("advanced compatibility settings default to compatibility first and persist", async ({ page }) => {
    await trackDiagnoseFetches(page);

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();

    const topbar = page.locator(".topbar");
    await expect(topbar).toBeVisible({ timeout: 10_000 });
    await topbar.getByRole("button", { name: "更多" }).click();
    await page.getByRole("menuitem", { name: "设置" }).click();

    const dialog = page.getByRole("dialog", { name: "设置" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("高级兼容")).toBeVisible();

    const blockWebRtc = dialog.getByRole("checkbox", { name: /屏蔽 WebRTC/ });
    const fingerprintGuard = dialog.getByRole("checkbox", { name: /指纹防护/ });
    const sitePatches = dialog.getByRole("checkbox", { name: /站点兼容补丁/ });
    const navigationPreflight = dialog.getByRole("checkbox", {
      name: /导航前诊断/
    });

    await expect(blockWebRtc).not.toBeChecked();
    await expect(fingerprintGuard).not.toBeChecked();
    await expect(sitePatches).toBeChecked();

    await blockWebRtc.check();
    await navigationPreflight.check();
    await dialog.getByRole("button", { name: "关闭设置" }).click();
    await expect(dialog).toBeHidden();

    await submitAddressNavigation(page, "https://example.org/");
    await expect.poll(() => readDiagnoseFetchCalls(page)).toBeGreaterThan(0);

    await page.reload();
    await expect(topbar).toBeVisible({ timeout: 10_000 });
    await submitAddressNavigation(page, "https://example.com/");
    await expect(page.locator(".address-field input")).toHaveValue(
      "https://example.com/",
      { timeout: 10_000 }
    );
    await topbar.getByRole("button", { name: "更多" }).click();
    await page.getByRole("menuitem", { name: "设置" }).click();
    await expect(dialog.getByRole("checkbox", { name: /屏蔽 WebRTC/ }))
      .toBeChecked();
  });

  test("diagnose API returns structured result", async ({ page }) => {
    // 先登录
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    // 调用诊断端点
    const response = await page.evaluate(async (targetUrl) => {
      const res = await fetch(
        `/api/proxy/diagnose?url=${encodeURIComponent(targetUrl)}`,
        { credentials: "same-origin" }
      );
      return res.json();
    }, DEFAULT_URL);

    expect(response.ok).toBe(true);
    expect(response.url).toBeDefined();
    expect(response.finalUrl).toBeDefined();
    expect(response.stage).toBeDefined();
    expect(Array.isArray(response.risks)).toBe(true);
  });

  test("validate API rejects dangerous URLs", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const response = await page.evaluate(async () => {
      const res = await fetch(
        "/api/proxy/validate?url=http://localhost:8080",
        { credentials: "same-origin" }
      );
      return res.json();
    });

    expect(response.ok).toBe(false);
    expect(response.error).toBeDefined();
  });

  test("compatibility toast appears for known captcha risk", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.locator(".address-field input")).toHaveValue(
      "https://example.com/",
      { timeout: 10_000 }
    );

    // 代理页活跃时注入 iframe 会发出的 URL 变化事件，稳定模拟 Google 验证页。
    // 单标签页时消息源校验放行主窗口 postMessage（多标签才严格限定活跃 iframe）。
    await page.evaluate(() => {
      window.postMessage(
        {
          type: "neuvillette:urlchange",
          url: "https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dyoutube"
        },
        "*"
      );
    });

    const toast = page.locator(".compat-toast");
    await expect(toast).toBeVisible({ timeout: 5_000 });
    await expect(toast.locator(".compat-toast-text")).toHaveText(
      OPEN_DIRECT_TOAST_MESSAGE
    );
  });

  test("normal navigation does not call diagnose by default", async ({ page }) => {
    await trackDiagnoseFetches(page);

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });
    await submitAddressNavigation(page, "https://example.com/");

    await expect.poll(() => readDiagnoseFetchCalls(page)).toBe(0);
  });

  test("more menu details shows readonly frontend status", async ({ page }) => {
    await trackDiagnoseFetches(page);

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });
    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();

    const topbar = page.locator(".topbar");
    await expect(topbar).toBeVisible({ timeout: 10_000 });
    await topbar.getByRole("button", { name: "更多" }).click();
    await page.getByRole("menuitem", { name: "详细信息" }).click();

    await expect(page.locator(".more-menu-header")).toContainText("详细信息");
    await expect(page.locator(".details-section").filter({ hasText: "总览" }))
      .toContainText("example.com");
    await expect(page.locator(".details-section").filter({ hasText: "标签页" }))
      .toContainText("标签总数");
    await expect(page.locator(".details-scroll")).not.toContainText(
      /transportToken|secret|Bearer [A-Za-z0-9._-]+/
    );

    await page.getByRole("button", { name: "返回更多菜单" }).click();
    await expect(page.getByRole("menuitem", { name: "历史记录" })).toBeVisible();
    await expect.poll(() => readDiagnoseFetchCalls(page)).toBe(0);
  });

  test("compat_preflight opt-in calls diagnose", async ({ page }) => {
    await trackDiagnoseFetches(page);

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });
    await page.goto(
      `/?url=${encodeURIComponent("https://example.com/")}&compat_preflight=1`
    );
    await expect(page.locator(".address-field input")).toBeVisible({
      timeout: 10_000
    });

    await expect.poll(() => readDiagnoseFetchCalls(page)).toBeGreaterThan(0);
  });

  test("challenge overlay lets the user try manual verification in proxy", async ({ page }) => {
    await trackDiagnoseFetches(page, {
      targetIncludes: "example.com",
      body: {
        ok: true,
        url: "https://example.com/",
        finalUrl: "https://example.com/challenge",
        stage: "risk",
        preflightStatus: 403,
        risks: [
          {
            code: "hcaptcha_challenge",
            message:
              "目标站点正在使用 hCaptcha 人机验证，代理内无法保证完成验证"
          }
        ],
        suggestedAction: "open_direct"
      }
    });

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });
    await page.goto(
      `/?url=${encodeURIComponent("https://example.com/")}&compat_preflight=1`
    );

    await expect(page.locator(".proxy-failure-state h1")).toHaveText(
      "需要目标站点验证",
      { timeout: 10_000 }
    );
    expect(await readDiagnoseFetchCalls(page)).toBe(1);
    await expect(page.getByRole("link", { name: "直接打开" })).toBeVisible();
    await page.getByRole("button", { name: "在代理内尝试" }).click();

    // 等待离场动画完成后再检查（proxy-failure-state.closing 会在动画期间保留 DOM）
    await expect(page.locator(".proxy-failure-state:not(.closing)")).toBeHidden({
      timeout: 8_000
    });
    await page.waitForTimeout(500);
    expect(await readDiagnoseFetchCalls(page)).toBe(1);
  });

  test("preflight returns diagnostics field", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const response = await page.evaluate(async (targetUrl) => {
      const res = await fetch(
        `/api/proxy/preflight?url=${encodeURIComponent(targetUrl)}`,
        { credentials: "same-origin" }
      );
      return res.json();
    }, DEFAULT_URL);

    expect(response.ok).toBe(true);
    // 新字段 diagnostics 应存在
    expect(response.diagnostics).toBeDefined();
    expect(response.diagnostics.stage).toBeDefined();
    expect(typeof response.diagnostics.retryable).toBe("boolean");
  });

  test("security blocked site renders the viewport failure overlay without proxy API calls", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const blockedTarget = "https://www.theepochtimes.com/";
    let validateRequests = 0;
    let diagnoseRequests = 0;
    await page.route("**/api/proxy/validate**", async (route) => {
      const requestUrl = new URL(route.request().url());
      const target = requestUrl.searchParams.get("url") || "";
      if (target.includes("theepochtimes.com")) validateRequests += 1;
      await route.continue();
    });
    await page.route("**/api/proxy/diagnose**", async (route) => {
      const requestUrl = new URL(route.request().url());
      const target = requestUrl.searchParams.get("url") || "";
      if (target.includes("theepochtimes.com")) diagnoseRequests += 1;
      await route.continue();
    });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 15_000 });
    await searchInput.fill(blockedTarget);
    await searchInput.press("Enter");

    await expect(page.locator(".proxy-failure-state")).toBeVisible({
      timeout: 10_000
    });
    await expect(page.locator(".proxy-failure-state h1")).toHaveText("链接已屏蔽");
    await expect(page.locator(".proxy-failure-message")).toHaveText(
      "您正在访问诈骗网站，为了保护您的安全 已经屏蔽链接"
    );
    await expect(page.getByRole("button", { name: "重试" })).toBeVisible();
    await expect(page.getByRole("button", { name: "返回首页" })).toBeVisible();
    expect(validateRequests).toBe(0);
    expect(diagnoseRequests).toBe(0);
  });

  test("navigate to DuckDuckGo Lite renders proxy frame", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    // 等待代理 iframe 就绪
    const frame = page.locator(".proxy-frame");
    await expect(frame).toBeAttached({ timeout: 15_000 });

    // 验证 iframe 非空（已加载内容）
    const frameBox = await frame.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(frameBox!.width).toBeGreaterThan(0);
    expect(frameBox!.height).toBeGreaterThan(0);
  });
});

// ========== 真实站点兼容性 Smoke（需 SMOKE_COMPAT=1 开启） ==========

/**
 * 对单个真实站点执行冒烟测试。
 * 不要求代理内通过验证码；只要求页面可分辨（可见内容或结构化诊断）。
 */
async function runSiteSmokeTest(
  page: Page,
  target: SiteSmokeTarget
): Promise<void> {
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  await page.goto("/auth/dev-login");
  await page.waitForURL("/", { timeout: 10_000 });
  await submitAddressNavigation(page, target.url);

  // 等待 iframe 加载或诊断覆盖层
  const frame = page.locator(".proxy-frame");
  await expect(frame).toBeAttached({ timeout: 20_000 });

  let frameVisible = false;
  try {
    const frameBox = await frame.boundingBox({ timeout: 8_000 });
    frameVisible = Boolean(
      frameBox && frameBox.width > 0 && frameBox.height > 0
    );
  } catch {
    frameVisible = false;
  }

  // 检查结构化诊断（覆盖层或 toast）
  const failureState = page.locator(".proxy-failure-state");
  const toast = page.locator(".compat-toast");
  const diagnosticVisible =
    (await failureState.isVisible({ timeout: 5_000 }).catch(() => false)) ||
    (await toast.isVisible({ timeout: 5_000 }).catch(() => false));

  if (diagnosticVisible) {
    const failureMsg = await page
      .locator(".proxy-failure-message")
      .textContent()
      .catch(() => "");
    const toastMsg = await toast
      .locator(".compat-toast-text")
      .textContent()
      .catch(() => "");
    const diagnoseResult = await page
      .evaluate(
        async (url) => {
          const res = await fetch(
            `/api/proxy/diagnose?url=${encodeURIComponent(url)}`,
            { credentials: "same-origin" }
          );
          return res.json();
        },
        target.url
      )
      .catch(() => null);
    console.info(
      `[compat-smoke] ${target.label}: 诊断已触发 — failure="${failureMsg}" toast="${toastMsg}" ` +
        `diagnose=${JSON.stringify(diagnoseResult)}`
    );
  }

  const outcome = validateSiteSmokeOutcome({
    label: target.label,
    target,
    frameVisible,
    diagnosticOrToastVisible: diagnosticVisible,
    consoleErrors
  });

  if (outcome) {
    // SMOKE_COMPAT=1 时静默失败即为硬错误，不允许页面不可见且无诊断提示。
    throw new Error(
      `[compat-smoke] ${outcome} (barriers: ${target.knownBarriers || "unknown"})`
    );
  }
}

test.describe("compatibility site smoke", () => {
  test.skip(
    !shouldRunCompat,
    "Set SMOKE_COMPAT=1 to run real-site compatibility smoke tests"
  );

  test.describe.configure({ mode: "serial", timeout: 90_000 });

  for (const target of SITE_SMOKE_TARGETS) {
    test(`${target.label} does not crash and shows content or diagnostics`, async ({
      page
    }) => {
      await runSiteSmokeTest(page, target);
    });
  }
});
