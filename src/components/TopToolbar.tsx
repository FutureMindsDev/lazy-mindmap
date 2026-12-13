import { useEffect, useId, useRef, useState } from "react";
import { useToolbarFocusGroup } from "../hooks/useToolbarFocusGroup";
import { useI18n } from "../i18n/I18nContext";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FilePlus2,
  FileText,
  Hand,
  Heart,
  HelpCircle,
  Keyboard,
  LayoutGrid,
  Loader2,
  Menu,
  Moon,
  MousePointer2,
  PlusSquare,
  Redo2,
  Save,
  Scale,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  UserCircle2,
  X,
} from "lucide-react";
import type {
  CanvasBackground,
  CanvasTool,
  ColorMode,
  ConnectorStyle,
  LayoutMode,
  MapSummary,
  SaveState,
  ThemeId,
  UserAccountState,
} from "../types/mindmap";
import { MAX_HORIZONTAL_GAP, MIN_HORIZONTAL_GAP } from "../utils/layoutEngine";
import { MIND_THEMES } from "../utils/themes";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { LazyBearLockup } from "./LazyBearLockup";

type MenuCategory = "all" | "file" | "layout" | "theme" | "tools";

interface TopToolbarProps {
  maps: MapSummary[];
  activeMapId: string;
  canUndo: boolean;
  canRedo: boolean;
  tool: CanvasTool;
  layout: LayoutMode;
  theme: ThemeId;
  colorMode: ColorMode;
  connectorStyle: ConnectorStyle;
  horizontalGap: number;
  backgroundPattern: CanvasBackground;
  isDark: boolean;
  saveState: SaveState;
  syncStatus: string;
  lastSavedTime: string | null;
  saveError: string | null;
  autoSaveIntervalSec: number;
  account: UserAccountState;
  accountLoading?: boolean;
  accountSigningOut?: boolean;
  onSelectMap: (id: string) => void;
  onCreateNewMap: () => void;
  onDeleteCurrentMap: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetTool: (tool: CanvasTool) => void;
  onAddDetachedRootNode: () => void;
  onChangeLayout: (layout: LayoutMode) => void;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onChangeConnector: (style: ConnectorStyle) => void;
  onChangeHorizontalGap: (gap: number) => void;
  onChangeBackgroundPattern: (bg: CanvasBackground) => void;
  onChangeAutoSaveInterval: (seconds: number) => void;
  onToggleDarkLight: () => void;
  onOpenLlmChat: () => void;
  onCloseLlmChat?: () => void;
  onOpenSearch: () => void;
  onSaveNow: () => void;
  onExportAction: (fmt: string) => void;
  onImportFile: () => void;
  onOpenShortcuts: () => void;
  onOpenAuth: () => void;
  onOpenDonate: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onOpenAdmin: () => void;
  onTidyUp: () => void;
}

const EDGE_DISTANCE_PRESETS = [
  { label: "Compact", value: 48 },
  { label: "Standard", value: 80 },
  { label: "MindMup", value: 140 },
  { label: "Wide", value: 200 },
];

const BACKGROUND_OPTIONS: { id: CanvasBackground; label: string }[] = [
  { id: "dots", label: "Dots" },
  { id: "grid-sm", label: "Grid Small" },
  { id: "grid-md", label: "Grid Medium" },
  { id: "grid-lg", label: "Grid Large" },
  { id: "plain", label: "Plain" },
];

function renderLayoutPreviewSvg(mode: LayoutMode) {
  if (mode === "tree-right") {
    return (
      <svg className="mf-option-preview-svg" viewBox="0 0 72 38" aria-hidden="true">
        <path d="M22 19 C33 19 35 7 47 7" className="mf-svg-edge" />
        <path d="M22 19 L47 19" className="mf-svg-edge" />
        <path d="M22 19 C33 19 35 31 47 31" className="mf-svg-edge" />
        <rect x="4" y="14" width="18" height="10" rx="3" className="mf-svg-root" />
        <rect x="47" y="3" width="21" height="8" rx="2.5" className="mf-svg-node" />
        <rect x="47" y="15" width="21" height="8" rx="2.5" className="mf-svg-node" />
        <rect x="47" y="27" width="21" height="8" rx="2.5" className="mf-svg-node" />
      </svg>
    );
  }
  if (mode === "org-chart") {
    return (
      <svg className="mf-option-preview-svg" viewBox="0 0 72 38" aria-hidden="true">
        <path
          d="M36 13 L36 19 M13 19 L59 19 M13 19 L13 25 M36 19 L36 25 M59 19 L59 25"
          className="mf-svg-edge"
        />
        <rect x="26" y="3" width="20" height="10" rx="3" className="mf-svg-root" />
        <rect x="4" y="25" width="18" height="9" rx="2.5" className="mf-svg-node" />
        <rect x="27" y="25" width="18" height="9" rx="2.5" className="mf-svg-node" />
        <rect x="50" y="25" width="18" height="9" rx="2.5" className="mf-svg-node" />
      </svg>
    );
  }
  return (
    <svg className="mf-option-preview-svg" viewBox="0 0 72 38" aria-hidden="true">
      <path d="M27 19 C21 19 20 9 14 9" className="mf-svg-edge" />
      <path d="M27 19 C21 19 20 29 14 29" className="mf-svg-edge" />
      <path d="M45 19 C51 19 52 9 58 9" className="mf-svg-edge" />
      <path d="M45 19 C51 19 52 29 58 29" className="mf-svg-edge" />
      <rect x="27" y="14" width="18" height="10" rx="3" className="mf-svg-root" />
      <rect x="3" y="5" width="11" height="8" rx="2.5" className="mf-svg-node" />
      <rect x="3" y="25" width="11" height="8" rx="2.5" className="mf-svg-node" />
      <rect x="58" y="5" width="11" height="8" rx="2.5" className="mf-svg-node" />
      <rect x="58" y="25" width="11" height="8" rx="2.5" className="mf-svg-node" />
    </svg>
  );
}

function renderConnectorPreviewSvg(style: ConnectorStyle) {
  let paths: [string, string];
  if (style === "orthogonal") {
    paths = ["M18 17 L34 17 L34 8 L50 8", "M18 17 L34 17 L34 26 L50 26"];
  } else if (style === "straight") {
    paths = ["M18 17 L50 8", "M18 17 L50 26"];
  } else {
    paths = ["M18 17 C33 17 34 8 50 8", "M18 17 C33 17 34 26 50 26"];
  }
  return (
    <svg className="mf-option-preview-svg" viewBox="0 0 72 34" aria-hidden="true">
      <path d={paths[0]} className="mf-svg-edge" />
      <path d={paths[1]} className="mf-svg-edge" />
      <rect x="4" y="12" width="14" height="10" rx="3" className="mf-svg-root" />
      <rect x="50" y="4" width="18" height="8" rx="2.5" className="mf-svg-node" />
      <rect x="50" y="22" width="18" height="8" rx="2.5" className="mf-svg-node" />
    </svg>
  );
}

/** Mini account avatar: photo when available, initial letter otherwise. */
function TopBarAvatar({ photoURL, initial }: { photoURL: string; initial: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  if (!photoURL || imageFailed) {
    return (
      <span className="mf-pill-avatar is-fallback" aria-hidden="true">
        {initial}
      </span>
    );
  }
  return (
    <span className="mf-pill-avatar" aria-hidden="true">
      <img src={photoURL} alt="" onError={() => setImageFailed(true)} />
    </span>
  );
}

const EXPORT_FORMATS = [
  { id: "json", label: "JSON (.json)" },
  { id: "md", label: "Markdown (.md)" },
  { id: "mup", label: "MindMup (.mup)" },
  { id: "mm", label: "FreeMind (.mm)" },
  { id: "svg", label: "Vector (.svg)" },
  { id: "png", label: "Image (.png)" },
];

/**
 * Toolbar adhering to modern-web-guidance `toolbar` rules:
 * - role="toolbar" with focusgroup="toolbar wrap"
 * - Roving-tabindex fallback ONLY when 'focusGroup' is not on HTMLElement.prototype
 * - aria-pressed only on true toggle buttons; aria-disabled instead of disabled
 * - Secondary workspace, layout, spacing, theme, and export settings organized inside a top-right MindMup-style hamburger menu
 */
export function TopToolbar({
  maps,
  activeMapId,
  canUndo,
  canRedo,
  tool,
  layout,
  theme,
  colorMode,
  connectorStyle,
  horizontalGap,
  backgroundPattern,
  isDark,
  saveState,
  syncStatus,
  lastSavedTime,
  saveError,
  autoSaveIntervalSec,
  account,
  accountLoading = false,
  accountSigningOut = false,
  onSelectMap,
  onCreateNewMap,
  onDeleteCurrentMap,
  onUndo,
  onRedo,
  onSetTool,
  onAddDetachedRootNode,
  onChangeLayout,
  onChangeTheme,
  onChangeColorMode,
  onChangeConnector,
  onChangeHorizontalGap,
  onChangeBackgroundPattern,
  onChangeAutoSaveInterval,
  onToggleDarkLight,
  onOpenLlmChat,
  onCloseLlmChat,
  onOpenSearch,
  onSaveNow,
  onExportAction,
  onImportFile,
  onOpenShortcuts,
  onOpenAuth,
  onOpenDonate,
  onOpenTerms,
  onOpenPrivacy,
  onOpenAdmin,
  onTidyUp,
}: TopToolbarProps) {
  const { t } = useI18n();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuCategory, setMenuCategory] = useState<MenuCategory>("all");
  const menuId = useId();

  useToolbarFocusGroup(toolbarRef);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [menuOpen]);

  const showSection = (cat: Exclude<MenuCategory, "all">) =>
    menuCategory === "all" || menuCategory === cat;

  const renderSaveIcon = () => {
    if (saveState === "saving") {
      return <Loader2 size={12} className="mf-spin" aria-hidden="true" />;
    }
    if (saveState === "error") {
      return <AlertTriangle size={12} aria-hidden="true" />;
    }
    if (saveState === "unsaved") {
      return <Clock size={12} aria-hidden="true" />;
    }
    return <CheckCircle2 size={12} aria-hidden="true" />;
  };

  const accountBusy = Boolean(accountLoading || accountSigningOut);

  return (
    <header className="mf-topbar">
      <LazyBearLockup size="sm" hideWordmarkOnMobile />

      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label={t("topbar.actionsAria")}
        className="mf-toolbar"
        {...({ focusgroup: "toolbar wrap" } as Record<string, string>)}
      >
        <div role="group" aria-label={t("topbar.createNodesAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-btn mf-btn-primary"
            aria-label={t("topbar.floatingAria")}
            title={t("topbar.floatingTitle")}
            onClick={onAddDetachedRootNode}
          >
            <PlusSquare size={18} aria-hidden="true" />
            <span className="mf-floating-label">{t("topbar.floating")}</span>
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-toolbar-sep" />

        <div role="group" aria-label={t("topbar.historyToolsAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-btn"
            aria-label={t("topbar.undoAria")}
            title={t("topbar.undoAria")}
            aria-disabled={!canUndo ? "true" : undefined}
            onClick={() => canUndo && onUndo()}
          >
            <Undo2 size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-btn"
            aria-label={t("topbar.redoAria")}
            title={t("topbar.redoAria")}
            aria-disabled={!canRedo ? "true" : undefined}
            onClick={() => canRedo && onRedo()}
          >
            <Redo2 size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-btn"
            aria-label={t("topbar.selectToolAria")}
            title={t("topbar.selectToolAria")}
            aria-pressed={tool === "select"}
            onClick={() => onSetTool("select")}
          >
            <MousePointer2 size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-btn"
            aria-label={t("topbar.handToolAria")}
            title={t("topbar.handToolAria")}
            aria-pressed={tool === "hand"}
            onClick={() => onSetTool("hand")}
          >
            <Hand size={18} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-toolbar-sep" />

        <div role="group" aria-label={t("topbar.searchAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-btn"
            aria-label={t("topbar.searchNodesAria")}
            title={t("topbar.searchNodesAria")}
            onClick={onOpenSearch}
          >
            <Search size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Right-aligned Save Status + MindMup Categorized Hamburger Menu */}
      <div className="mf-topbar-right" ref={menuWrapRef}>
        <button
          type="button"
          className={`mf-sync-pill is-${saveState}`}
          title={
            saveError
              ? t("topbar.syncRetryTitle", { error: saveError })
              : t("topbar.syncTitle", { seconds: autoSaveIntervalSec })
          }
          aria-label={
            saveState === "saved" && lastSavedTime
              ? t("topbar.syncStatusAtAria", { status: syncStatus, time: lastSavedTime })
              : t("topbar.syncStatusAria", { status: syncStatus })
          }
          onClick={onSaveNow}
        >
          {renderSaveIcon()}
          <span className="mf-sync-label">{syncStatus}</span>
          {saveState === "saved" && lastSavedTime && (
            <span className="mf-sync-time">· {lastSavedTime}</span>
          )}
        </button>

        <button
          type="button"
          className={`mf-btn mf-account-pill${account.authenticated && !accountBusy ? " is-signed-in" : ""}${accountBusy ? " is-loading" : ""}`}
          aria-busy={accountBusy || undefined}
          aria-disabled={accountBusy || undefined}
          title={
            accountBusy
              ? accountSigningOut
                ? t("auth.signingOut")
                : t("common.loading")
              : account.authenticated
              ? t("topbar.manageAccountTitle", { email: account.user?.email || t("topbar.account") })
              : t("topbar.signInTitle")
          }
          aria-label={
            accountBusy
              ? accountSigningOut
                ? t("auth.signingOut")
                : t("common.loading")
              : account.authenticated
              ? t("topbar.accountAria", {
                  name: account.user?.displayName || account.user?.email || t("topbar.account"),
                })
              : t("topbar.signIn")
          }
          onClick={() => {
            if (!accountBusy) onOpenAuth();
          }}
        >
          {accountBusy ? (
            <Loader2 size={14} className="mf-spin" aria-hidden="true" />
          ) : account.authenticated && account.user?.photoURL ? (
            <TopBarAvatar
              key={account.user.photoURL}
              photoURL={account.user.photoURL}
              initial={(account.user.displayName || account.user.email || "U")
                .slice(0, 1)
                .toUpperCase()}
            />
          ) : (
            <UserCircle2 size={15} aria-hidden="true" />
          )}
          <span className="mf-account-pill-label mf-account-label">
            {accountBusy
              ? accountSigningOut
                ? t("auth.signingOut")
                : t("common.loading")
              : account.authenticated
              ? account.user?.displayName ||
                account.user?.email?.split("@")[0] ||
                t("topbar.account")
              : t("topbar.signIn")}
          </span>
          {!accountBusy && account.authenticated && account.user?.emailVerified && (
            <span
              className="mf-account-status-dot"
              aria-hidden="true"
              title={t("topbar.emailVerified")}
            >
              <Check size={9} />
            </span>
          )}
        </button>

        <button
          type="button"
          className="mf-btn mf-donate-cta-btn"
          title={t("menu.supportDonate")}
          aria-label={t("menu.supportDonate")}
          onClick={onOpenDonate}
        >
          <Heart size={15} className="mf-donate-cta-icon" aria-hidden="true" />
          <span className="mf-donate-cta-label">{t("menu.supportDonate")}</span>
        </button>

        <button
          ref={menuTriggerRef}
          type="button"
          className="mf-btn mf-hamburger-btn"
          aria-label={t("topbar.menuAria")}
          aria-haspopup="true"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          title={t("topbar.menuTitle")}
          onClick={() => {
            onCloseLlmChat?.();
            setMenuOpen((o) => !o);
          }}
        >
          {menuOpen ? <X size={17} aria-hidden="true" /> : <Menu size={17} aria-hidden="true" />}
          <span className="mf-menu-label">{t("topbar.menu")}</span>
        </button>

        {menuOpen && (
          <div
            id={menuId}
            className="mf-hamburger-panel"
            role="region"
            aria-label={t("topbar.menuPanelAria")}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mf-menu-header">
              <div className="mf-menu-title">
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>{t("topbar.menuPanelTitle")}</span>
              </div>
              <button
                type="button"
                className="mf-btn"
                aria-label={t("topbar.closeMenuAria")}
                onClick={() => setMenuOpen(false)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="mf-menu-tabs" role="tablist" aria-label={t("menu.tabsAria")}>
              {(
                [
                  { id: "all", label: t("menu.tabAll") },
                  { id: "file", label: t("menu.tabFile") },
                  { id: "layout", label: t("menu.tabLayout") },
                  { id: "theme", label: t("menu.tabTheme") },
                  { id: "tools", label: t("menu.tabTools") },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={menuCategory === tab.id}
                  className={`mf-menu-tab ${menuCategory === tab.id ? "is-active" : ""}`}
                  onClick={() => setMenuCategory(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="mf-menu-body">
              {showSection("file") && (
                <section className="mf-menu-section" aria-label={t("menu.fileSection")}>
                  <h3 className="mf-menu-section-title">{t("menu.fileSection")}</h3>

                  <div className="mf-menu-row">
                    <label htmlFor="mf-map-switcher" className="mf-menu-label">
                      {t("menu.currentMap")}
                    </label>
                    <select
                      id="mf-map-switcher"
                      className="mf-select mf-map-switcher"
                      value={activeMapId}
                      onChange={(e) => {
                        onSelectMap(e.target.value);
                        setMenuOpen(false);
                      }}
                    >
                      {maps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title} ({m.nodeCount})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mf-menu-btn-grid">
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        onCreateNewMap();
                        setMenuOpen(false);
                      }}
                    >
                      <FilePlus2 size={14} aria-hidden="true" />
                      <span>{t("menu.newMap")}</span>
                    </button>
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        onSaveNow();
                      }}
                    >
                      <Save size={14} aria-hidden="true" />
                      <span>{t("menu.saveNow")}</span>
                      <span className="mf-menu-kbd">Ctrl+S</span>
                    </button>
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        onImportFile();
                        setMenuOpen(false);
                      }}
                    >
                      <Upload size={14} aria-hidden="true" />
                      <span>{t("menu.importMap")}</span>
                    </button>
                    <button
                      type="button"
                      className="mf-menu-item-btn is-danger"
                      onClick={() => {
                        onDeleteCurrentMap();
                        setMenuOpen(false);
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>{t("menu.deleteMap")}</span>
                    </button>
                  </div>

                  <div className="mf-menu-row">
                    <label htmlFor="mf-autosave-interval" className="mf-menu-label">
                      {t("menu.autoSaveInterval")}
                    </label>
                    <select
                      id="mf-autosave-interval"
                      className="mf-select"
                      value={autoSaveIntervalSec}
                      onChange={(e) => onChangeAutoSaveInterval(Number(e.target.value))}
                    >
                      <option value={15}>{t("menu.interval15")}</option>
                      <option value={45}>{t("menu.interval45")}</option>
                      <option value={90}>{t("menu.interval90")}</option>
                      <option value={180}>{t("menu.interval180")}</option>
                    </select>
                  </div>

                  <div className="mf-menu-sublabel">
                    <Download size={12} aria-hidden="true" />
                    <span>{t("menu.exportMap")}</span>
                  </div>
                  <div className="mf-menu-chip-grid">
                    {EXPORT_FORMATS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        className="mf-chip-btn"
                        onClick={() => {
                          onExportAction(fmt.id);
                          setMenuOpen(false);
                        }}
                      >
                        {t(
                          fmt.id === "json"
                            ? "menu.exportJson"
                            : fmt.id === "md"
                            ? "menu.exportMd"
                            : fmt.id === "mup"
                            ? "menu.exportMup"
                            : fmt.id === "mm"
                            ? "menu.exportMm"
                            : fmt.id === "svg"
                            ? "menu.exportSvg"
                            : "menu.exportPng"
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {showSection("layout") && (
                <section className="mf-menu-section" aria-label={t("menu.layoutSection")}>
                  <h3 className="mf-menu-section-title">{t("menu.layoutSection")}</h3>

                  <div className="mf-menu-sublabel">{t("menu.mapStructure")}</div>
                  <div className="mf-preview-chip-grid">
                    {(
                      [
                        { id: "mindmap", label: t("menu.layoutMindmap") },
                        { id: "tree-right", label: t("menu.layoutTreeRight") },
                        { id: "org-chart", label: t("menu.layoutOrgChart") },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={layout === mode.id}
                        className={`mf-chip-btn mf-preview-chip-btn ${layout === mode.id ? "is-active" : ""}`}
                        onClick={() => onChangeLayout(mode.id)}
                      >
                        <span className="mf-preview-chip-label">{mode.label}</span>
                        {renderLayoutPreviewSvg(mode.id)}
                      </button>
                    ))}
                  </div>

                  <div className="mf-menu-sublabel">{t("menu.connectorStyle")}</div>
                  <div className="mf-preview-chip-grid">
                    {(
                      [
                        { id: "bezier", label: t("menu.connectorBezier") },
                        { id: "orthogonal", label: t("menu.connectorOrthogonal") },
                        { id: "straight", label: t("menu.connectorStraight") },
                      ] as const
                    ).map((conn) => (
                      <button
                        key={conn.id}
                        type="button"
                        aria-pressed={connectorStyle === conn.id}
                        className={`mf-chip-btn mf-preview-chip-btn ${connectorStyle === conn.id ? "is-active" : ""}`}
                        onClick={() => onChangeConnector(conn.id)}
                      >
                        <span className="mf-preview-chip-label">{conn.label}</span>
                        {renderConnectorPreviewSvg(conn.id)}
                      </button>
                    ))}
                  </div>

                  <div className="mf-menu-sublabel">{t("menu.background")}</div>
                  <div className="mf-menu-chip-grid">
                    {BACKGROUND_OPTIONS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        aria-pressed={backgroundPattern === bg.id}
                        className={`mf-chip-btn ${backgroundPattern === bg.id ? "is-active" : ""}`}
                        onClick={() => onChangeBackgroundPattern(bg.id)}
                      >
                        {t(
                          bg.id === "dots"
                            ? "menu.bgDots"
                            : bg.id === "grid-sm"
                            ? "menu.bgGridSm"
                            : bg.id === "grid-md"
                            ? "menu.bgGridMd"
                            : bg.id === "grid-lg"
                            ? "menu.bgGridLg"
                            : "menu.bgPlain"
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="mf-menu-row" style={{ marginTop: 8 }}>
                    <label htmlFor="mf-edge-distance" className="mf-menu-label">
                      {t("menu.edgeDistance")}
                    </label>
                    <span className="mf-menu-value-badge">{horizontalGap}px</span>
                  </div>
                  <input
                    id="mf-edge-distance"
                    type="range"
                    className="mf-range-input"
                    min={MIN_HORIZONTAL_GAP}
                    max={MAX_HORIZONTAL_GAP}
                    step={4}
                    value={horizontalGap}
                    onChange={(e) => onChangeHorizontalGap(Number(e.target.value))}
                  />
                  <div className="mf-menu-chip-grid">
                    {EDGE_DISTANCE_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        className={`mf-chip-btn ${horizontalGap === preset.value ? "is-active" : ""}`}
                        onClick={() => onChangeHorizontalGap(preset.value)}
                      >
                        {t(
                          preset.value === 48
                            ? "menu.edgePresetCompact"
                            : preset.value === 80
                            ? "menu.edgePresetStandard"
                            : preset.value === 140
                            ? "menu.edgePresetMindMup"
                            : "menu.edgePresetWide"
                        )}{" "}
                        ({preset.value}px)
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="mf-menu-item-btn mf-tidy-menu-btn"
                    onClick={() => {
                      onTidyUp();
                      setMenuOpen(false);
                    }}
                  >
                    <LayoutGrid size={14} aria-hidden="true" />
                    <span>{t("menu.tidyUpArrange")}</span>
                    <span className="mf-menu-kbd">Alt+L</span>
                  </button>
                </section>
              )}

              {showSection("theme") && (
                <section className="mf-menu-section" aria-label={t("menu.themeSection")}>
                  <h3 className="mf-menu-section-title">{t("menu.themeSection")}</h3>

                  <div className="mf-menu-sublabel">{t("menu.colorMode")}</div>
                  <div className="mf-menu-chip-grid">
                    {(
                      [
                        {
                          id: "contrast",
                          label: isDark
                            ? t("menu.colorModeContrastLight")
                            : t("menu.colorModeContrastDark"),
                        },
                        { id: "colorful", label: t("menu.colorModeColorful") },
                        { id: "custom", label: t("menu.colorModeCustom") },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`mf-chip-btn ${colorMode === m.id ? "is-active" : ""}`}
                        onClick={() => onChangeColorMode(m.id)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="mf-menu-sublabel">{t("menu.colorPalette")}</div>
                  <div className="mf-menu-chip-grid">
                    {Object.values(MIND_THEMES).map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        className={`mf-chip-btn ${theme === th.id ? "is-active" : ""}`}
                        onClick={() => onChangeTheme(th.id)}
                      >
                        <span
                          className="mf-theme-dot"
                          style={{ background: th.rootBg }}
                          aria-hidden="true"
                        />
                        {t(
                          th.id === "ocean"
                            ? "menu.theme.ocean"
                            : th.id === "midnight"
                            ? "menu.theme.midnight"
                            : th.id === "pastel"
                            ? "menu.theme.pastel"
                            : th.id === "solarized"
                            ? "menu.theme.solarized"
                            : "menu.theme.emerald"
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="mf-menu-row" style={{ marginTop: 8 }}>
                    <span className="mf-menu-label">{t("menu.appearanceMode")}</span>
                    <button
                      type="button"
                      className="mf-chip-btn"
                      aria-pressed={isDark}
                      onClick={onToggleDarkLight}
                    >
                      {isDark ? (
                        <>
                          <Sun size={13} aria-hidden="true" /> {t("menu.lightMode")}
                        </>
                      ) : (
                        <>
                          <Moon size={13} aria-hidden="true" /> {t("menu.darkMode")}
                        </>
                      )}
                    </button>
                  </div>

                  <LanguageSwitcher />
                </section>
              )}

              {showSection("tools") && (
                <section className="mf-menu-section" aria-label={t("menu.toolsSection")}>
                  <h3 className="mf-menu-section-title">{t("menu.toolsSection")}</h3>
                  <div className="mf-menu-btn-grid">
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLlmChat();
                      }}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>{t("menu.aiAssistantChat")}</span>
                    </button>
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDonate();
                      }}
                    >
                      <Heart size={14} aria-hidden="true" />
                      <span>{t("menu.supportDonate")}</span>
                    </button>
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenTerms();
                      }}
                    >
                      <FileText size={14} aria-hidden="true" />
                      <span>{t("menu.terms")}</span>
                    </button>
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenPrivacy();
                      }}
                    >
                      <Scale size={14} aria-hidden="true" />
                      <span>{t("menu.privacy")}</span>
                    </button>
                    {account.isAdmin && (
                      <button
                        type="button"
                        className="mf-menu-item-btn"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenAdmin();
                        }}
                      >
                        <Shield size={14} aria-hidden="true" />
                        <span>{t("menu.adminDashboard")}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="mf-menu-item-btn"
                      title={t("menu.shortcutsTitle")}
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenShortcuts();
                      }}
                    >
                      <Keyboard size={14} aria-hidden="true" />
                      <span>{t("menu.shortcuts")}</span>
                      <span className="mf-menu-kbd">Ctrl+/</span>
                      <HelpCircle size={12} aria-hidden="true" />
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
