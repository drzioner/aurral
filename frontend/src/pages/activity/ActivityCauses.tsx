import type { ActivityCauseGroup } from "../../../../lib/activity.ts";
import {
  AudioWaveform,
  Bell,
  Download,
  ListMusic,
  Search,
  Share,
  TrendUp,
  type IconComponent,
} from "../../components/icons";
import RouteLink from "../../components/RouteLink";
import { SettingsLink } from "../../navigation/settingsRoute";
import { flowPath, playlistPath } from "../../navigation/playlistPaths";
import { formatDate } from "../../utils/dateTime.ts";
import { formatTimelineTime } from "./activityListUtils";
import { t, tf } from "../../i18n/index.ts";

const CAUSE_ICONS = {
  request: Download,
  monitoring: Bell,
  missing: Search,
  upgrade: TrendUp,
  flow: AudioWaveform,
  playlist: ListMusic,
  share: Share,
} satisfies Record<ActivityCauseGroup["kind"], IconComponent>;

type CauseLink = { to: string; label: string; settings?: true };

// `pluralTemplate` is a full tf() key such as "{count} albums".
const subjectText = ({ subject, subjects }: ActivityCauseGroup, pluralTemplate: string) =>
  subject ?? (subjects > 1 ? tf(pluralTemplate, { count: subjects }) : null);

function describePlaylistOrFlowCause(group: ActivityCauseGroup) {
  if (group.kind === "flow") {
    return {
      title: group.name ?? t("Flow"),
      why: t("flow refresh"),
      link: group.playlistId ? { to: flowPath(group.playlistId), label: t("Open flow") } : null,
    };
  }
  return {
    title: group.name ?? t("Playlist"),
    why: group.syncedFrom
      ? tf("synced from {name}", { name: group.syncedFrom })
      : t("added to the playlist"),
    link: group.playlistId
      ? { to: playlistPath(group.playlistId), label: t("Open playlist") }
      : null,
  };
}

function describeCause(
  group: ActivityCauseGroup,
  isAdmin: boolean,
): { title: string; why: string | null; link: CauseLink | null } {
  if (group.kind === "flow" || group.kind === "playlist") {
    return describePlaylistOrFlowCause(group);
  }
  if (group.kind === "upgrade") {
    return {
      title: t("Quality upgrades"),
      why: t("below your quality cutoff"),
      link: isAdmin
        ? { to: "downloads/quality", label: t("Quality settings"), settings: true }
        : null,
    };
  }
  if (group.kind === "missing") {
    const albums = subjectText(group, "{count} albums");
    return {
      title: t("Missing tracks"),
      why: albums && tf("searching again on {albums}", { albums }),
      link: { to: "/activity/missing", label: t("Missing") },
    };
  }
  if (group.kind === "monitoring") {
    const artists = subjectText(group, "{count} artists");
    return {
      title: t("Artist monitoring"),
      why: artists && tf("new music from {artists}", { artists }),
      link: null,
    };
  }
  if (group.kind === "share") {
    return { title: t("Share links"), why: t("music shared with you"), link: null };
  }
  return { title: t("Requests"), why: null, link: null };
}

function CauseActionLink({ link }: { link: CauseLink | null }) {
  if (!link) return null;
  if (link.settings) {
    return (
      <SettingsLink to={link.to} className="activity-cause__link">
        {link.label}
      </SettingsLink>
    );
  }
  return (
    <RouteLink to={link.to} className="activity-cause__link">
      {link.label}
    </RouteLink>
  );
}

function formatSince(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toDateString() === new Date().toDateString()
    ? formatTimelineTime(value)
    : formatDate(date, { month: "short", day: "numeric" });
}

export default function ActivityCauses({
  causes,
  active,
  isAdmin,
  onSelect,
}: {
  causes: ActivityCauseGroup[];
  active: string | null;
  isAdmin: boolean;
  onSelect: (key: string | null) => void;
}) {
  if (!causes.length) return null;
  return (
    <div className="activity-causes" role="group" aria-label={t("Why downloads are queued")}>
      {causes.map((group) => {
        const { title, why, link } = describeCause(group, isAdmin);
        const Icon = CAUSE_ICONS[group.kind];
        const selected = group.key === active;
        const since = formatSince(group.since);
        return (
          <div key={group.key} className={`activity-cause${selected ? " is-active" : ""}`}>
            <button
              type="button"
              className="activity-cause__filter"
              aria-pressed={selected}
              onClick={() => onSelect(selected ? null : group.key)}
            >
              <Icon className="activity-cause__icon" aria-hidden="true" />
              <span className="activity-cause__text">
                <span className="activity-cause__title">{title}</span>
                {why ? <span className="activity-cause__why">{why}</span> : null}
              </span>
              <span className="activity-cause__count">
                {group.count}
                {since ? ` ${tf("· since {date}", { date: since })}` : null}
              </span>
            </button>
            <CauseActionLink link={link} />
          </div>
        );
      })}
    </div>
  );
}
