import { parseResponse } from "hono/client";
import { DotLoader } from "../../../components/DotLoader";
import { Select } from "../../../components/Select";
import { useDiscoveryStatus } from "../../../hooks/useDiscoveryStatus";
import { useStorageHealth } from "../../../hooks/useStorageHealth";
import { t, tf } from "../../../i18n/index.ts";
import { queryKeys } from "../../../queryClient.ts";
import { authClient } from "../../../utils/api/clients/auth.ts";
import { formatDateTime, setDateTimeFormat } from "../../../utils/dateTime.ts";
import { ApiKeyRow } from "../components/ApiKeyRow";
import {
  SettingsActions,
  SettingsGroup,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsServiceRow,
  useSettingsItem,
} from "../SettingsLayout";
import { useServerSettings } from "../SettingsProviders";
import { formatBytes } from "../utils/formatBytes";
import { BackupGroup } from "./BackupGroup";
import { AboutGroup } from "./status/AboutGroup";
import { LogsPage, logsServiceStatus, useLogProblems } from "./status/LogsPage";
import { StoragePage, storageServiceStatus } from "./status/StoragePage";
import { TasksPage, tasksServiceStatus, useTasksStatus } from "./status/TasksPage";
import "./status.css";

function formatDiscoveryRefreshLabel(
  status: ReturnType<typeof useDiscoveryStatus>["status"],
): string {
  if (status?.isUpdating) {
    const message = status.updateProgressMessage || t("Refreshing");
    const suffix = typeof status.updateProgress === "number" ? ` ${status.updateProgress}%` : "";
    return `${message}${suffix}`;
  }
  if (status?.lastUpdated) {
    return formatDateTime(new Date(status.lastUpdated));
  }
  return t("Never");
}

function CacheGroup() {
  const {
    health,
    requestingDiscoveryRefresh,
    clearingCache,
    handleRefreshDiscovery,
    handleClearCache,
  } = useServerSettings();
  const { status } = useDiscoveryStatus();
  const updating = Boolean(status?.isUpdating);
  const discovery = health?.discovery;
  const cacheSummary = discovery
    ? tf("{size}, {count} links", {
        size: String(formatBytes(discovery.nativeImageCacheSizeBytes)),
        count: discovery.artworkLinkCount,
      })
    : t("Unknown");
  const refreshing = updating || requestingDiscoveryRefresh;
  const errorMessage = !updating ? status?.error : null;

  return (
    <SettingsGroup title="Cache">
      <SettingsRow label={t("Discovery refresh")}>
        <span className="settings-row__value">{formatDiscoveryRefreshLabel(status)}</span>
      </SettingsRow>
      <SettingsRow label={t("Cached data")} help={t("Artwork, metadata, and API responses.")}>
        <span className="settings-row__value">{cacheSummary}</span>
      </SettingsRow>
      {errorMessage ? (
        <SettingsNote tone="error">
          {t("Last refresh failed:")} {errorMessage}
        </SettingsNote>
      ) : null}
      <SettingsActions>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefreshDiscovery}
          disabled={refreshing}
        >
          {refreshing ? <DotLoader size="xs" label={null} /> : null}
          {t("Refresh discovery")}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={handleClearCache}
          disabled={clearingCache}
        >
          {clearingCache ? <DotLoader size="xs" label={null} /> : null}
          {t("Clear cache")}
        </button>
      </SettingsActions>
    </SettingsGroup>
  );
}

function SystemOverview() {
  const { settings, updateSettings } = useServerSettings();
  const storage = useStorageHealth({ enabled: true, pollMs: 120000 });
  const tasks = useTasksStatus();
  const problems = useLogProblems();

  return (
    <SettingsPage title="System">
      <SettingsGroup>
        <SettingsServiceRow
          to="system/storage"
          name={t("Storage")}
          status={storageServiceStatus(storage.result)}
        />
        <SettingsServiceRow
          to="system/tasks"
          name={t("Tasks")}
          status={tasksServiceStatus(tasks.data)}
        />
        <SettingsServiceRow
          to="system/logs"
          name={t("Logs")}
          status={logsServiceStatus(problems.data)}
        />
      </SettingsGroup>
      <SettingsGroup title="General">
        <SettingsRow
          label={t("Date and time format")}
          htmlFor="date-time-format"
          help={t("Applies to all users.")}
        >
          <Select
            id="date-time-format"
            value={settings.dateTimeFormat}
            onChange={(dateTimeFormat) => {
              setDateTimeFormat(dateTimeFormat);
              updateSettings({ ...settings, dateTimeFormat });
            }}
            options={[
              { value: "browser", label: t("Browser default") },
              { value: "day-first", label: "14:30 09/08/2026" },
              { value: "year-first", label: "2026/08/09 14:30" },
            ]}
          />
        </SettingsRow>
        <ApiKeyRow
          queryKey={queryKeys.apiKey}
          load={(signal) => parseResponse(authClient["api-key"].$get({}, { init: { signal } }))}
          rotate={() => parseResponse(authClient["api-key"].rotate.$post())}
          help={
            <>
              {t("Gives admin access. Send it as an")} <code>X-Api-Key</code> {t("header or")}{" "}
              <code>api_key</code> {t("query parameter.")}
            </>
          }
        />
      </SettingsGroup>
      <CacheGroup />
      <BackupGroup />
      <AboutGroup />
    </SettingsPage>
  );
}

export function SystemSection() {
  const item = useSettingsItem();
  if (item === "storage") return <StoragePage />;
  if (item === "tasks") return <TasksPage />;
  if (item === "logs") return <LogsPage />;
  return <SystemOverview />;
}
