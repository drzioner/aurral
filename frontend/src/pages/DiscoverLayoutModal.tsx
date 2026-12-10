import { useMemo } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { GripVertical, X } from "../components/icons";
import type { DragEndEvent } from "@dnd-kit/core";
import { DotLoader } from "../components/DotLoader";
import { useModalDialog } from "../hooks/useModalDialog.ts";
import TooltipButton from "../components/TooltipButton";
import type { DiscoverSection } from "../utils/discoverUtils";
import { isStyledSection, type DiscoverFeedStyle } from "../../../lib/discoverLayout.ts";
import { ModalBackdrop } from "../components/ModalBackdrop";
import { t, tf } from "../i18n/index.ts";

const FEED_STYLE_OPTIONS = [
  { value: "list", label: t("List"), name: t("List") },
  { value: "square", label: "1:1", name: t("Square") },
  { value: "wide", label: "16:9", name: t("Wide") },
] as const satisfies readonly { value: DiscoverFeedStyle; label: string; name: string }[];

function SortableSectionRow({
  item,
  onToggle,
  onStyleChange,
  showUnavailable,
}: {
  item: DiscoverSection;
  onToggle: (id: string) => void;
  onStyleChange: (id: string, style: DiscoverFeedStyle) => void;
  showUnavailable: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`artist-customize-section-row ${
        item.enabled
          ? "artist-customize-section-row--enabled"
          : "artist-customize-section-row--disabled"
      } ${
        isDragging ? "artist-customize-section-row--dragging" : ""
      } ${showUnavailable ? "artist-customize-section-row--unavailable" : ""}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="artist-customize-drag-handle"
        aria-label={tf("Reorder {label}", { label: item.label })}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="artist-icon-sm" />
      </button>
      <div className="artist-customize-section-content">
        <span className="artist-customize-section-title">{item.label}</span>
        {showUnavailable && (
          <span className="artist-customize-section-subtitle">{t("Not enough data yet")}</span>
        )}
      </div>
      {isStyledSection(item.id) ? (
        <div
          className="artist-segmented discover-feed-style-picker"
          role="group"
          aria-label={tf("{label} style", { label: item.label })}
        >
          {FEED_STYLE_OPTIONS.map((option) => {
            const active = (item.style ?? "list") === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={`artist-segmented-button${active ? " is-active" : ""}`}
                aria-pressed={active}
                aria-label={option.name}
                onClick={() => onStyleChange(item.id, option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => onToggle(item.id)}
        className={`btn btn-xs artist-customize-section-toggle${item.enabled ? " is-active" : ""}`}
        aria-pressed={item.enabled}
        aria-label={
          item.enabled
            ? tf("Hide {label}", { label: item.label })
            : tf("Show {label}", { label: item.label })
        }
      >
        {item.enabled ? t("Active") : t("Hidden")}
      </button>
    </div>
  );
}

export function DiscoverLayoutModal({
  open,
  sections,
  onSectionsChange,
  sectionAvailability,
  isSaving,
  onClose,
  onSave,
  onReset,
}: {
  open: boolean;
  sections: DiscoverSection[];
  onSectionsChange: (update: (prev: DiscoverSection[]) => DiscoverSection[]) => void;
  sectionAvailability: Record<string, boolean | undefined>;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const sectionIds = useMemo(() => sections.map((item) => item.id), [sections]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const { dialogRef, handleBackdropClick } = useModalDialog({
    open,
    onClose,
    closeDisabled: isSaving,
  });

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onSectionsChange((prev) => {
      const oldIndex = prev.findIndex((item) => item.id === active.id);
      const newIndex = prev.findIndex((item) => item.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  if (!open) return null;

  return (
    <ModalBackdrop onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="artist-customize-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="discover-layout-modal-title"
        tabIndex={-1}
      >
        <div className="artist-customize-modal__header">
          <div>
            <h3 id="discover-layout-modal-title" className="artist-customize-modal__title">
              {t("Customize Discover")}
            </h3>
            <p className="artist-customize-modal__subtitle">{t("Drag to reorder.")}</p>
          </div>
          <TooltipButton
            type="button"
            className="btn btn-ghost btn-icon-square"
            onClick={onClose}
            disabled={isSaving}
            aria-label={t("Close")}
            title={t("Close")}
          >
            <X className="artist-icon-md" />
          </TooltipButton>
        </div>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={handleDragEnd}
        >
          <div className="artist-customize-modal__body">
            <SortableContext items={sectionIds} strategy={verticalListSortingStrategy}>
              <div className="artist-customize-sections-list">
                {sections.map((item) => (
                  <SortableSectionRow
                    key={item.id}
                    item={item}
                    onToggle={(id) =>
                      onSectionsChange((prev) =>
                        prev.map((section) =>
                          section.id === id ? { ...section, enabled: !section.enabled } : section,
                        ),
                      )
                    }
                    onStyleChange={(id, style) =>
                      onSectionsChange((prev) =>
                        prev.map((section) =>
                          section.id === id ? { ...section, style } : section,
                        ),
                      )
                    }
                    showUnavailable={!sectionAvailability[item.id]}
                  />
                ))}
              </div>
            </SortableContext>
          </div>
        </DndContext>

        <div className="artist-customize-modal__footer">
          <button type="button" onClick={onReset} className="btn btn-ghost" disabled={isSaving}>
            {t("Reset to default")}
          </button>
          <div className="artist-customize-modal__actions">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary"
              disabled={isSaving}
            >
              {t("Cancel")}
            </button>
            <button type="button" onClick={onSave} className="btn btn-primary" disabled={isSaving}>
              {isSaving ? <DotLoader size="sm" label={null} /> : null}
              {isSaving ? t("Saving...") : t("Save layout")}
            </button>
          </div>
        </div>
      </div>
    </ModalBackdrop>
  );
}
