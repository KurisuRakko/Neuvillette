/**
 * FindInPagePlugin — 在代理页面内注入全局文本查找引擎。
 *
 * 该插件在每个顶级帧的 init.pre 阶段注入查找脚本，提供服务端文本搜索、
 * 高亮和导航能力。壳层通过 postMessage 通讯。
 *
 * 通讯协议（壳层 → 页面）：
 *   { type: "neuvillette:find", action: "search" | "next" | "prev" | "clear", query?: string }
 *
 * 通讯协议（页面 → 壳层）：
 *   { type: "neuvillette:findresult", count: number, current: number }
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

function createFindInPageBootstrapScript(): string {
  return `
(function () {
  if (window.__neuvilletteFindEngine) return;

  var engine = {
    marks: [],
    currentIndex: -1,
    active: false
  };

  function escapeRegExp(str) {
    // 转义正则中特殊的字符
    var s = String(str);
    var out = '';
    var specialChars = ['[', ']', '(', ')', '{', '}', '.', '^', '$', '|', '?', '*', '+', '\\\\'];
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (specialChars.indexOf(c) !== -1) {
        out += '\\\\' + c;
      } else {
        out += c;
      }
    }
    return out;
  }

  function clearHighlights() {
    for (var i = 0; i < engine.marks.length; i++) {
      var mark = engine.marks[i];
      if (mark.parentNode) {
        var textNode = document.createTextNode(mark.textContent || '');
        mark.parentNode.replaceChild(textNode, mark);
      }
    }
    engine.marks = [];
    engine.currentIndex = -1;
    engine.active = false;
  }

  function searchText(query) {
    clearHighlights();

    if (!query || query.length === 0) {
      postResult(0, -1);
      return;
    }

    var escaped = escapeRegExp(query);
    var flags = 'gi';
    var regex;

    try {
      regex = new RegExp(escaped, flags);
    } catch (e) {
      postResult(0, -1);
      return;
    }

    // 使用 TreeWalker 遍历所有文本节点
    var walker = document.createTreeWalker(
      document.body || document.documentElement,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function (node) {
          // 跳过隐藏元素内的文本
          var el = node.parentElement;
          if (!el) return NodeFilter.FILTER_REJECT;
          var style = el.tagName === 'SCRIPT' || el.tagName === 'STYLE'
            ? 'none'
            : (window.getComputedStyle ? window.getComputedStyle(el).display : '');
          if (style === 'none' || style === 'hidden') return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    var textNodes = [];
    var node;
    while ((node = walker.nextNode())) {
      textNodes.push(node);
    }

    // 依次处理每个文本节点，将匹配的片段用 <mark> 包裹
    for (var t = 0; t < textNodes.length; t++) {
      var textNode = textNodes[t];
      var text = textNode.textContent || '';
      var newNodes = [];
      var lastIndex = 0;
      var match;

      regex.lastIndex = 0;
      while ((match = regex.exec(text)) !== null) {
        // 匹配前的文本
        if (match.index > lastIndex) {
          newNodes.push(document.createTextNode(text.slice(lastIndex, match.index)));
        }
        // 高亮标记
        var mark = document.createElement('mark');
        mark.className = 'neuvillette-find-mark';
        mark.textContent = match[0];
        newNodes.push(mark);
        engine.marks.push(mark);
        lastIndex = regex.lastIndex;
      }
      // 剩余的文本
      if (lastIndex < text.length) {
        newNodes.push(document.createTextNode(text.slice(lastIndex)));
      }

      // 替换原文本节点
      if (newNodes.length > 0) {
        var parent = textNode.parentNode;
        if (parent) {
          for (var n = 0; n < newNodes.length; n++) {
            parent.insertBefore(newNodes[n], textNode);
          }
          parent.removeChild(textNode);
        }
      }
    }

    engine.active = engine.marks.length > 0;

    if (engine.marks.length === 0) {
      postResult(0, -1);
      return;
    }

    // 自动跳转到第一个匹配
    engine.currentIndex = 0;
    scrollToMatch(0);
    postResult(engine.marks.length, 1);
  }

  function scrollToMatch(index) {
    if (index < 0 || index >= engine.marks.length) return;
    var mark = engine.marks[index];
    if (!mark) return;

    // 移除之前的活跃标记
    var prevActive = document.querySelector('.neuvillette-find-mark.active');
    if (prevActive) prevActive.classList.remove('active');

    mark.classList.add('active');
    mark.scrollIntoView({ block: 'center', behavior: 'smooth' });

    // 回显关键词
    var selected = mark.textContent || '';
    engine.currentIndex = index;
  }

  function navigateMatch(direction) {
    if (engine.marks.length === 0) return;

    var newIndex;
    if (direction === 'next') {
      newIndex = (engine.currentIndex + 1) % engine.marks.length;
    } else {
      newIndex = (engine.currentIndex - 1 + engine.marks.length) % engine.marks.length;
    }

    scrollToMatch(newIndex);
    postResult(engine.marks.length, newIndex + 1);
  }

  function postResult(count, current) {
    try {
      window.parent.postMessage({
        type: 'neuvillette:findresult',
        count: count,
        current: current
      }, '*');
    } catch (_) {}
  }

  // 页面卸载时清理
  function cleanup() {
    clearHighlights();
  }

  // 监听壳层消息
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type !== 'neuvillette:find') return;

    switch (data.action) {
      case 'search':
        searchText(data.query || '');
        break;
      case 'next':
        navigateMatch('next');
        break;
      case 'prev':
        navigateMatch('prev');
        break;
      case 'clear':
        clearHighlights();
        postResult(0, -1);
        break;
      default:
        break;
    }
  });

  window.addEventListener('beforeunload', cleanup, { once: true });
  window.addEventListener('pagehide', cleanup, { once: true });

  window.__neuvilletteFindEngine = engine;
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createFindInPagePlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const script = createFindInPageBootstrapScript();

  return new (class FindInPagePlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-find-in-page", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.pre, (context) => {
        if (!context?.isTopLevel) return;

        const doc = context.window.document;
        const parent =
          doc.head || doc.documentElement || doc.body;
        if (!parent) return;

        // 注入查找高亮样式
        const style = doc.createElement("style");
        style.textContent = [
          "mark.neuvillette-find-mark {",
          "  background: #fff176;",
          "  color: inherit;",
          "  border-radius: 2px;",
          "  padding: 0 1px;",
          "}",
          "mark.neuvillette-find-mark.active {",
          "  background: #ff9800;",
          "  color: #000;",
          "}",
          "@media (prefers-color-scheme: dark) {",
          "  mark.neuvillette-find-mark {",
          "    background: #6d4c00;",
          "    color: inherit;",
          "  }",
          "  mark.neuvillette-find-mark.active {",
          "    background: #e65100;",
          "    color: #fff;",
          "  }",
          "}",
        ].join("\n");
        parent.append(style);

        const s = doc.createElement("script");
        s.textContent = script;
        parent.append(s);
        s.remove();
      });
    }
  })();
}
