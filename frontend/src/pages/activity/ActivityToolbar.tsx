import { Search, X } from "../../components/icons";
import { useState } from "react";
import type { ReactNode } from "react";
import TooltipButton from "../../components/TooltipButton";
import { t } from "../../i18n/index.ts";

interface ActivityToolbarProps {
  filterValue: string;
  onFilterChange: (value: string) => void;
  action?: ReactNode;
  placeholder?: string;
}

export default function ActivityToolbar({
  filterValue,
  onFilterChange,
  action = null,
  placeholder = t("Filter activity"),
}: ActivityToolbarProps) {
  const [filterOpen, setFilterOpen] = useState(Boolean(filterValue));
  const isFilterOpen = filterOpen || Boolean(filterValue);

  const toggleFilter = () => {
    if (isFilterOpen) {
      onFilterChange("");
      setFilterOpen(false);
    } else {
      setFilterOpen(true);
    }
  };

  return (
    <div className="activity-toolbar">
      <div className="activity-toolbar__group activity-toolbar__group--end">
        {isFilterOpen ? (
          <label className="activity-toolbar__filter">
            <Search aria-hidden="true" />
            <input
              type="search"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={filterValue}
              onChange={(event) => onFilterChange(event.target.value)}
              placeholder={placeholder}
              aria-label={placeholder}
              autoFocus
            />
            {filterValue ? (
              <TooltipButton
                label={t("Clear filter")}
                onClick={() => onFilterChange("")}
                className="btn"
              >
                <X aria-hidden="true" />
              </TooltipButton>
            ) : null}
          </label>
        ) : null}
        <TooltipButton
          className={`native-library-icon-button${filterOpen ? " is-active" : ""}`}
          onClick={toggleFilter}
          label={filterOpen ? t("Close filter") : t("Filter")}
          aria-label={filterOpen ? t("Close activity filter") : t("Filter activity")}
          aria-pressed={filterOpen}
        >
          <Search aria-hidden="true" />
        </TooltipButton>
        {action}
      </div>
    </div>
  );
}
