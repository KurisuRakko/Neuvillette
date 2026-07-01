import { describe, expect, it } from "vitest";
import {
  displayTitleForPage,
  normalizeReportedPageTitle,
  shouldShowProductTitleForUrl,
} from "../src/pageTitle";

describe("page title display rules", () => {
  it("keeps Neuvillette for DuckDuckGo and the search home", () => {
    expect(
      shouldShowProductTitleForUrl("https://lite.duckduckgo.com/lite/")
    ).toBe(true);
    expect(
      displayTitleForPage("DuckDuckGo", "https://duckduckgo.com/?q=test")
    ).toBe("Neuvillette");
  });

  it("does not let the product title leak into real websites", () => {
    expect(
      normalizeReportedPageTitle("Neuvillette", "https://www.youtube.com/")
    ).toBe("youtube.com");
    expect(
      displayTitleForPage("Neuvillette", "https://rakko.cn/")
    ).toBe("rakko.cn");
  });

  it("preserves real page titles for non-DuckDuckGo sites", () => {
    expect(displayTitleForPage("YouTube", "https://www.youtube.com/")).toBe(
      "YouTube"
    );
  });
});
