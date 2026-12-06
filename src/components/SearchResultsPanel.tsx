import { ChevronLeft, ChevronRight, X } from "lucide-react";
import lazyBear404Url from "../assets/lazy-bear-404.webp";
import { useI18n } from "../i18n/I18nContext";
import {
  formatSearchIndexBadge,
  paginateSearchResults,
  SEARCH_PAGE_SIZE,
  splitTextByQuery,
  type SearchResultItem,
} from "../utils/searchUtils";

interface SearchResultsPanelProps {
  query: string;
  matches: SearchResultItem[];
  activeIndex: number;
  page: number;
  onPageChange: (page: number) => void;
  onSelectMatch: (globalIndex: number) => void;
  onClose: () => void;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = splitTextByQuery(text, query);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.match ? (
          <mark key={idx} className="mf-search-mark">
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </>
  );
}

export function SearchResultsPanel({
  query,
  matches,
  activeIndex,
  page,
  onPageChange,
  onSelectMatch,
  onClose,
}: SearchResultsPanelProps) {
  const { t } = useI18n();
  const pageSlice = paginateSearchResults(matches, page, SEARCH_PAGE_SIZE);
  const trimmedQuery = query.trim();

  return (
    <aside
      className="mf-search-panel"
      aria-label={t("search.panelAria")}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mf-search-panel-header">
        <div className="mf-search-panel-title-wrap">
          <h2 className="mf-search-panel-title">{t("search.resultsTitle")}</h2>
          <span className="mf-search-panel-count" aria-live="polite">
            {formatSearchIndexBadge(activeIndex, matches.length)}
          </span>
        </div>
        <button
          type="button"
          className="mf-btn mf-search-panel-close"
          aria-label={t("search.closePanelAria")}
          title={t("search.closeTitle")}
          onClick={onClose}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {matches.length === 0 ? (
        <div className="mf-search-panel-empty">
          <img
            src={lazyBear404Url}
            alt={t("canvas.notFoundAlt")}
            width={128}
            height={128}
            loading="lazy"
            decoding="async"
            className="mf-bear-illustration is-compact"
          />
          <p className="mf-search-panel-empty-text">
            {t("search.emptyText", { query: trimmedQuery })}
          </p>
        </div>
      ) : (
        <>
          <div className="mf-search-panel-list" role="list">
            {pageSlice.items.map((item, offset) => {
              const globalIndex = pageSlice.startIndex + offset;
              const isActive = globalIndex === activeIndex;
              const breadcrumbText = item.breadcrumb.join(" › ");

              return (
                <button
                  key={item.nodeId}
                  type="button"
                  role="listitem"
                  aria-current={isActive ? "true" : undefined}
                  className={`mf-search-result-card ${isActive ? "is-active" : ""}`}
                  onClick={() => onSelectMatch(globalIndex)}
                >
                  <div className="mf-search-result-meta">
                    <span className="mf-search-result-num">#{globalIndex + 1}</span>
                    <span className="mf-search-result-breadcrumb" title={breadcrumbText}>
                      {breadcrumbText}
                    </span>
                  </div>

                  {(item.isHiddenByCollapse || (item.matchedInNotes && !item.matchedInText)) && (
                    <div className="mf-search-result-badges">
                      {item.isHiddenByCollapse && (
                        <span className="mf-search-result-badge">{t("search.hiddenBranch")}</span>
                      )}
                      {item.matchedInNotes && !item.matchedInText && (
                        <span className="mf-search-result-badge">{t("search.inNotes")}</span>
                      )}
                    </div>
                  )}

                  <div className="mf-search-result-text">
                    <HighlightedText text={item.node.text || t("common.untitled")} query={trimmedQuery} />
                  </div>

                  {item.matchedInNotes && item.node.notes && (
                    <div className="mf-search-result-notes">
                      <span className="mf-search-result-notes-label">{t("search.notesLabel")}</span>
                      <div className="mf-search-result-notes-body">
                        <HighlightedText text={item.node.notes} query={trimmedQuery} />
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mf-search-pagination">
            <button
              type="button"
              className="mf-chip-btn mf-search-page-btn"
              disabled={!pageSlice.hasPrevPage}
              onClick={() => onPageChange(pageSlice.page - 1)}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>{t("common.prev")}</span>
            </button>
            <span className="mf-search-page-info">
              {t("search.pageInfo", { page: pageSlice.page, total: pageSlice.totalPages })}
            </span>
            <button
              type="button"
              className="mf-chip-btn mf-search-page-btn"
              disabled={!pageSlice.hasNextPage}
              onClick={() => onPageChange(pageSlice.page + 1)}
            >
              <span>{t("common.next")}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
