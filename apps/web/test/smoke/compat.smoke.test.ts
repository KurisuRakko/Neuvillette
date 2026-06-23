/**
 * 兼容性冒烟测试（Playwright）。
 *
 * 验证代理页面基本可用、兼容性提示可见、诊断端点正常。
 * 使用 dev auth 模式绕过 Priestess 登录。
 */
import { expect, test } from "@playwright/test";

const DEFAULT_URL = "https://lite.duckduckgo.com/lite/";
const PRODUCT_NAME = "Neuvillette";
const RAKKO_CONNECT_TOAST_MESSAGE =
  "这个页面可能无法正常运行，建议使用 Rakko Connect+ 运行";

test.describe("compatibility smoke", () => {
  test("app shell loads and shows login gate", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".login-gate")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".login-gate h1")).toHaveText(PRODUCT_NAME);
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

  test("Neuvillette shell submits keyword searches through DuckDuckGo Lite", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("youtube music");
    await page.getByRole("button", { name: "Search" }).click();

    await expect(page.locator(".address-field input")).toHaveValue(
      "https://lite.duckduckgo.com/lite/?q=youtube+music",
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

  test("topbar search home button returns to the starter page and collapse stays on the right", async ({ page }) => {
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
    await page.getByRole("button", { name: "回到搜索主页" }).click();

    await expect(topbar).toBeHidden({ timeout: 10_000 });
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-fullscreen-mock",
      "true"
    );
    await expect(page.locator(".rakko-intro-card")).toHaveCount(0);
    await expect(page.locator(".rakko-search-home.instant")).toBeVisible();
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

    await topbar.getByRole("button", { name: "设置" }).click();
    const appSettingsDialog = page.getByRole("dialog", { name: "设置" });
    await expect(appSettingsDialog).toBeVisible();
    const logoutButtonBox = await appSettingsDialog
      .getByRole("button", { name: "退出" })
      .boundingBox();
    expect(logoutButtonBox).not.toBeNull();
    expect(logoutButtonBox!.width).toBeLessThanOrEqual(120);
    await appSettingsDialog.getByRole("button", { name: "关闭设置" }).click();
    await expect(appSettingsDialog).toBeHidden();

    await expect(topbar.getByRole("button", { name: "回到搜索主页" }))
      .toBeVisible();
    const topbarButtons = topbar.locator("button.icon-button");
    await expect(topbarButtons).toHaveCount(3);
    await expect(topbarButtons.nth(0)).toHaveAttribute("aria-label", "返回");
    await expect(topbarButtons.nth(1)).toHaveAttribute("aria-label", "设置");
    await expect(topbarButtons.last()).toHaveAttribute("aria-label", "收起顶栏");
    await topbarButtons.last().click();
    const floatingControl = page.locator(".floating-control");
    await expect(floatingControl).toBeVisible({
      timeout: 10_000
    });
    const floatingBox = await floatingControl.boundingBox();
    expect(floatingBox).not.toBeNull();
    expect(floatingBox!.y).toBeLessThanOrEqual(16);
  });

  test("advanced compatibility settings default to compatibility first and persist", async ({ page }) => {
    let diagnoseCalls = 0;
    await page.route("**/api/proxy/diagnose**", async (route) => {
      diagnoseCalls += 1;
      await route.continue();
    });

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();

    const topbar = page.locator(".topbar");
    await expect(topbar).toBeVisible({ timeout: 10_000 });
    await topbar.getByRole("button", { name: "设置" }).click();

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

    const addressInput = page.locator(".address-field input");
    await addressInput.fill("https://example.org/");
    await addressInput.press("Enter");
    await expect.poll(() => diagnoseCalls).toBeGreaterThan(0);

    await page.reload();
    const reloadedSearchInput = page.getByRole("textbox", {
      name: "Neuvillette search"
    });
    await expect(reloadedSearchInput).toBeVisible({ timeout: 10_000 });
    await reloadedSearchInput.fill("https://example.com/");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(topbar).toBeVisible({ timeout: 10_000 });
    await topbar.getByRole("button", { name: "设置" }).click();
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
      RAKKO_CONNECT_TOAST_MESSAGE
    );
  });

  test("normal navigation does not call diagnose by default", async ({ page }) => {
    let diagnoseCalls = 0;
    await page.route("**/api/proxy/diagnose**", async (route) => {
      diagnoseCalls += 1;
      await route.continue();
    });

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });
    const addressInput = page.locator(".address-field input");
    await expect(addressInput).toBeVisible({ timeout: 10_000 });

    await addressInput.fill("https://example.com/");
    await addressInput.press("Enter");

    await expect.poll(() => diagnoseCalls).toBe(0);
  });

  test("compat_preflight opt-in calls diagnose", async ({ page }) => {
    let diagnoseCalls = 0;
    await page.route("**/api/proxy/diagnose**", async (route) => {
      diagnoseCalls += 1;
      await route.continue();
    });

    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });
    await page.goto(
      `/?url=${encodeURIComponent("https://example.com/")}&compat_preflight=1`
    );
    await expect(page.locator(".address-field input")).toBeVisible({
      timeout: 10_000
    });

    await expect.poll(() => diagnoseCalls).toBeGreaterThan(0);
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

  test("security blocked site renders the viewport failure overlay", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    await page.route("**/api/proxy/validate**", async (route) => {
      const requestUrl = new URL(route.request().url());
      const target = requestUrl.searchParams.get("url") || "";
      if (!target.includes("blocked.test")) {
        await route.continue();
        return;
      }

      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "安全级别不支持",
          code: "security_level_unsupported",
          blocking: true
        })
      });
    });
    await page.route("**/api/proxy/diagnose**", async (route) => {
      const requestUrl = new URL(route.request().url());
      const target = requestUrl.searchParams.get("url") || "";
      if (!target.includes("blocked.test")) {
        await route.continue();
        return;
      }

      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          url: "https://blocked.test/",
          finalUrl: "https://blocked.test/",
          stage: "risk",
          preflightStatus: null,
          risks: [
            {
              code: "security_level_unsupported",
              message: "该站点不支持在当前安全级别下通过代理访问"
            }
          ],
          blocking: true
        })
      });
    });

    const searchInput = page.getByRole("textbox", { name: "Neuvillette search" });
    await expect(searchInput).toBeVisible({ timeout: 15_000 });
    await searchInput.fill("https://blocked.test/");
    await searchInput.press("Enter");

    await expect(page.locator(".proxy-failure-state")).toBeVisible({
      timeout: 10_000
    });
    await expect(page.locator(".proxy-failure-state h1")).toHaveText("访问失败");
    await expect(page.locator(".proxy-failure-message")).toHaveText(
      "安全级别不支持"
    );
    await expect(page.getByRole("button", { name: "重试" })).toBeVisible();
    await expect(page.getByRole("button", { name: "返回首页" })).toBeVisible();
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

// 真实站点测试默认跳过，需要显式设置 SMOKE_COMPAT=1
const shouldRunCompat = process.env.SMOKE_COMPAT === "1";

test.describe("compatibility site smoke", () => {
  test.skip(
    !shouldRunCompat,
    "Set SMOKE_COMPAT=1 to run real-site compatibility smoke tests"
  );

  test.describe.configure({ mode: "serial", timeout: 60_000 });

  test("AO3 home page renders or returns structured diagnostics", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const addressInput = page.locator(".address-field input");
    await expect(addressInput).toBeVisible({ timeout: 15_000 });

    const targetUrl = "https://archiveofourown.org/";
    // AO3 smoke 使用首页，避免把搜索页当作自动抓取目标。
    await addressInput.fill(targetUrl);
    await addressInput.press("Enter");

    // 等待 iframe 加载
    const frame = page.locator(".proxy-frame");
    await expect(frame).toBeAttached({ timeout: 15_000 });

    // 等待加载完成（至少 iframe 非空）
    const frameBox = await frame.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(frameBox!.width).toBeGreaterThan(0);
    expect(frameBox!.height).toBeGreaterThan(0);

    // 检查是否出现代理错误覆盖层
    const failureState = page.locator(".proxy-failure-state");
    if (await failureState.isVisible({ timeout: 3_000 }).catch(() => false)) {
      const message = await page.locator(".proxy-failure-message").textContent().catch(() => "unknown");
      const diagnosis = await page.evaluate(async (url) => {
        const res = await fetch(
          `/api/proxy/diagnose?url=${encodeURIComponent(url)}`,
          { credentials: "same-origin" }
        );
        return res.json();
      }, targetUrl);
      console.warn(
        `[compat-smoke] AO3: 代理加载失败 (${message}) —— ${JSON.stringify(diagnosis)}`
      );
    }
  });

  test("YouTube public video page loads without crash", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const addressInput = page.locator(".address-field input");
    await expect(addressInput).toBeVisible({ timeout: 15_000 });

    // 导航到 YouTube 公开视频（Music category, no DRM）
    await addressInput.fill("https://www.youtube.com/watch?v=jfKfPfyJRdk");
    await addressInput.press("Enter");

    const frame = page.locator(".proxy-frame");
    await expect(frame).toBeAttached({ timeout: 15_000 });

    const frameBox = await frame.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(frameBox!.width).toBeGreaterThan(0);
    expect(frameBox!.height).toBeGreaterThan(0);

    // YouTube 可能显示挑战页或登录墙，检查兼容性 toast
    const toast = page.locator(".compat-toast");
    if (await toast.isVisible({ timeout: 8_000 }).catch(() => false)) {
      const toastText = await toast.locator(".compat-toast-text").textContent().catch(() => "unknown");
      console.info(
        `[compat-smoke] YouTube: 兼容提示已触发 (${toastText})`
      );
    }

    // 检查代理失败覆盖层
    const failureState = page.locator(".proxy-failure-state");
    if (await failureState.isVisible({ timeout: 3_000 }).catch(() => false)) {
      const message = await page.locator(".proxy-failure-message").textContent().catch(() => "unknown");
      console.warn(
        `[compat-smoke] YouTube: 代理加载失败 (${message}) —— 站点: youtube, 阶段: page_load, 诊断: ${message}`
      );
    }
  });

  test("X public profile page renders or shows login prompt", async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/", { timeout: 10_000 });

    const addressInput = page.locator(".address-field input");
    await expect(addressInput).toBeVisible({ timeout: 15_000 });

    // 导航到公开的 X 主页
    await addressInput.fill("https://x.com/");
    await addressInput.press("Enter");

    const frame = page.locator(".proxy-frame");
    await expect(frame).toBeAttached({ timeout: 15_000 });

    const frameBox = await frame.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(frameBox!.width).toBeGreaterThan(0);
    expect(frameBox!.height).toBeGreaterThan(0);

    // X 可能需要登录，检查是否有兼容提示
    const toast = page.locator(".compat-toast");
    if (await toast.isVisible({ timeout: 8_000 }).catch(() => false)) {
      const toastText = await toast.locator(".compat-toast-text").textContent().catch(() => "unknown");
      console.info(
        `[compat-smoke] X: 兼容提示已触发 (${toastText})`
      );
    }

    // 检查代理失败覆盖层
    const failureState = page.locator(".proxy-failure-state");
    if (await failureState.isVisible({ timeout: 3_000 }).catch(() => false)) {
      const message = await page.locator(".proxy-failure-message").textContent().catch(() => "unknown");
      console.warn(
        `[compat-smoke] X: 代理加载失败 (${message}) —— 站点: x, 阶段: page_load, 诊断: ${message}`
      );
    }
  });
});
