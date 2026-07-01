/**
 * Toolbar — 浏览器顶部栏组件。
 *
 * 包含品牌按钮、前进/后退/刷新、地址栏、标签总览、更多菜单、收起按钮。
 */
import { ArrowLeft, ArrowRight, LayoutGrid, PanelTopClose, RotateCw, Search } from "lucide-react";
import { PRODUCT_NAME } from "./branding";
import { AddressField } from "./AddressField";
import { MoreMenu } from "./MoreMenu";
import { TabBar } from "./TabBar";
import { displayTitleForPage } from "./pageTitle";
import type { TabManager } from "./hooks/useTabManager";
import type { StatusDetailsSnapshot } from "./statusDetails";

export type ToolbarProps = {
  ready: boolean;
  address: string;
  currentUrl: string;
  zoomLevel: number;
  toolbarClosing: boolean;
  tabManager: TabManager;
  statusDetails: StatusDetailsSnapshot;
  /** 当前活跃的帧控制器（来自标签或初始帧） */
  activeController: {
    go: (url: string | URL) => void;
    back: () => void;
    forward: () => void;
    reload: () => void;
  } | null | undefined;
  authenticated: boolean;
  onCycleZoom: () => void;
  onAddressChange: (url: string) => void;
  onNavigateSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onOpenSearchTab: () => void;
  onOpenSettings: () => void;
  onCollapseToolbar: () => void;
  onNavigate: (url: string) => void;
  addressEditingRef: React.RefObject<boolean>;
};

export function Toolbar({
  ready,
  address,
  currentUrl,
  zoomLevel,
  toolbarClosing,
  tabManager,
  statusDetails,
  activeController,
  authenticated,
  onCycleZoom,
  onAddressChange,
  onNavigateSubmit,
  onOpenSearchTab,
  onOpenSettings,
  onCollapseToolbar,
  onNavigate,
  addressEditingRef,
}: ToolbarProps) {
  const activeTitle = displayTitleForPage(
    tabManager.activeTab?.title,
    tabManager.activeTab?.url || currentUrl || address
  );

  return (
    <header className={`topbar${toolbarClosing ? " closing" : ""}`}>
      <TabBar />
      <form className="address-form" onSubmit={onNavigateSubmit}>
        <button
          className="topbar-brand"
          type="button"
          title="新建搜索标签页"
          aria-label="新建搜索标签页"
          disabled={!ready}
          onClick={onOpenSearchTab}
        >
          <Search size={17} aria-hidden="true" />
          <span>{PRODUCT_NAME}</span>
        </button>
        <button
          className="icon-button"
          type="button"
          title="返回"
          aria-label="返回"
          disabled={!ready}
          onClick={() => activeController?.back()}
        >
          <ArrowLeft size={17} aria-hidden="true" />
        </button>
        <button
          className="icon-button nav-forward"
          type="button"
          title="前进"
          aria-label="前进"
          disabled={!ready}
          onClick={() => activeController?.forward()}
        >
          <ArrowRight size={17} aria-hidden="true" />
        </button>
        <button
          className="icon-button nav-reload"
          type="button"
          title="重新加载"
          aria-label="重新加载"
          disabled={!ready}
          onClick={() => activeController?.reload()}
        >
          <RotateCw size={17} aria-hidden="true" />
        </button>

        <AddressField
          address={address}
          currentUrl={currentUrl}
          pageTitle={activeTitle}
          addressEditingRef={addressEditingRef}
          onAddressChange={onAddressChange}
          placeholder="输入网址或关键词"
          disabled={!authenticated}
          zoomLevel={zoomLevel}
          onCycleZoom={onCycleZoom}
          onNavigate={onNavigate}
        />
        <button
          className="icon-button tab-overview-btn"
          type="button"
          title="标签页总览"
          aria-label="标签页总览"
          disabled={!ready}
          onClick={() => tabManager.setTabOverviewOpen(true)}
        >
          <LayoutGrid size={17} aria-hidden="true" />
          {tabManager.tabs.length > 0 ? (
            <span className="tab-count-badge">{tabManager.tabs.length}</span>
          ) : null}
        </button>
        <MoreMenu
          disabled={!ready}
          statusDetails={statusDetails}
          onReload={() => activeController?.reload()}
          onNavigate={onNavigate}
          onOpenSettings={onOpenSettings}
          onPrint={() => tabManager.activeTab?.iframeElement?.contentWindow?.print()}
        />
        <button
          className="icon-button toolbar-collapse"
          type="button"
          title="收起顶栏"
          aria-label="收起顶栏"
          onClick={onCollapseToolbar}
        >
          <PanelTopClose size={17} aria-hidden="true" />
        </button>
      </form>
    </header>
  );
}
