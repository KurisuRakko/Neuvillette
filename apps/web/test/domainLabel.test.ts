import { describe, expect, it } from "vitest";
import { domainLabel } from "../src/domainLabel";

describe("domainLabel", () => {
  it("returns Neuvillette for empty or falsy input", () => {
    expect(domainLabel("")).toBe("Neuvillette");
    expect(domainLabel(undefined!)).toBe("Neuvillette");
    expect(domainLabel(null!)).toBe("Neuvillette");
  });

  it("returns Neuvillette for invalid URLs", () => {
    expect(domainLabel("not-a-url")).toBe("Neuvillette");
    expect(domainLabel("http://")).toBe("Neuvillette");
  });

  it("returns hostname without www prefix when extra segment exists", () => {
    expect(domainLabel("https://www.chatgpt.com/chat")).toBe("chatgpt.com");
    expect(domainLabel("https://chatgpt.com")).toBe("chatgpt.com");
  });

  it("returns hostname without m prefix when extra segment exists", () => {
    expect(domainLabel("https://m.youtube.com/watch?v=abc")).toBe(
      "youtube.com"
    );
    expect(domainLabel("https://youtube.com")).toBe("youtube.com");
  });

  it("preserves m.com — m is the registrable domain", () => {
    expect(domainLabel("https://m.com/")).toBe("m.com");
  });

  it("preserves www.com — www is the registrable domain", () => {
    expect(domainLabel("https://www.com/")).toBe("www.com");
  });

  it("preserves m.co.uk — m is the registrable domain under multi-segment TLD", () => {
    expect(domainLabel("https://m.co.uk/")).toBe("m.co.uk");
  });

  it("strips stacked www.m prefixes when there is extra depth", () => {
    expect(domainLabel("https://www.m.example.com/")).toBe("example.com");
  });

  it("strips www from www.example.co.uk (www is extra)", () => {
    expect(domainLabel("https://www.example.co.uk/path")).toBe(
      "example.co.uk"
    );
  });

  it("returns IP addresses as-is", () => {
    expect(domainLabel("https://192.168.1.1:8080/admin")).toBe("192.168.1.1");
    expect(domainLabel("https://10.0.0.1/")).toBe("10.0.0.1");
  });

  it("returns localhost as-is", () => {
    expect(domainLabel("https://localhost:3000/")).toBe("localhost");
    expect(domainLabel("http://localhost")).toBe("localhost");
  });

  it("handles multi-segment TLDs", () => {
    expect(domainLabel("https://example.com.au/page")).toBe("example.com.au");
    expect(domainLabel("https://www.example.co.jp")).toBe("example.co.jp");
  });

  it("returns subdomain for unknown multi-segment TLDs", () => {
    expect(domainLabel("https://example.gov.sc")).toBe("gov.sc");
  });

  it("handles single-segment internal hostnames", () => {
    expect(domainLabel("http://myhost")).toBe("myhost");
  });

  it("ignores path and query string", () => {
    expect(
      domainLabel("https://www.reddit.com/r/programming/comments/abc")
    ).toBe("reddit.com");
  });
});
