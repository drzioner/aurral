import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseResponse, type InferResponseType } from "hono/client";
import { ConfirmModal } from "../../../../components/ConfirmModal";
import { DotLoader } from "../../../../components/DotLoader";
import PillToggle from "../../../../components/PillToggle";
import { queryKeys } from "../../../../queryClient.ts";
import {
  downloadClientSettingsClient,
  managedSlskdInstallClient,
} from "../../../../utils/api/clients/downloadClientSettings.ts";
import { readApiError } from "../../../../utils/api/errors.ts";
import { useSettingsRoute } from "../../../../navigation/settingsRoute";
import { useServerSettings } from "../../SettingsProviders";
import {
  SettingsActions,
  SettingsAdvancedGroup,
  SettingsGroup,
  SettingsNote,
  SettingsPage,
  SettingsRow,
} from "../../SettingsLayout";
import { SettingsInput } from "../../components/SettingsField";
import {
  DownloadClientDetail,
  clientConfig,
  isClientEnabled,
  type DownloadClientDefinition,
} from "./DownloadClients";
import { t, tf } from "../../../../i18n/index.ts";

export type ManagedSlskdStatus = InferResponseType<
  typeof downloadClientSettingsClient.slskd.managed.$get,
  200
>;

function isManagedSlskdTransitioning(data: ManagedSlskdStatus) {
  if (data.status === "installing" || data.status === "starting" || data.scanningShares) {
    return true;
  }
  return data.status === "running" && !data.loggedIn;
}

function resolveManagedSlskdPollInterval(
  data: ManagedSlskdStatus | undefined,
  poll: boolean,
  desiredEnabled: boolean | undefined,
) {
  if (!poll || !data?.supported) return false;
  if (desiredEnabled !== undefined && data.mode === "managed" && data.enabled !== desiredEnabled) {
    return 1000;
  }
  if (isManagedSlskdTransitioning(data)) return 3000;
  if (data.mode === "managed" && data.enabled) return 10000;
  return false;
}

export function useManagedSlskd({
  poll = false,
  desiredEnabled,
}: {
  poll?: boolean;
  desiredEnabled?: boolean;
} = {}) {
  return useQuery({
    queryKey: queryKeys.managedSlskd,
    queryFn: () => parseResponse(downloadClientSettingsClient.slskd.managed.$get()),
    refetchInterval: (query) =>
      resolveManagedSlskdPollInterval(query.state.data, poll, desiredEnabled),
  });
}

export function ManagedSlskdPrompt({
  onlyYtdlp,
  slskdEnabled,
}: {
  onlyYtdlp: boolean;
  slskdEnabled: boolean;
}) {
  const { data: managed } = useManagedSlskd();
  const queryClient = useQueryClient();
  const route = useSettingsRoute();
  const [dismissing, setDismissing] = useState(false);

  if (!managed?.supported || managed.promptDismissed || slskdEnabled || !onlyYtdlp) {
    return null;
  }

  const dismiss = async () => {
    setDismissing(true);
    try {
      await parseResponse(downloadClientSettingsClient.slskd.managed["dismiss-prompt"].$post());
      queryClient.setQueryData<ManagedSlskdStatus>(queryKeys.managedSlskd, (current) =>
        current ? { ...current, promptDismissed: true } : current,
      );
    } finally {
      setDismissing(false);
    }
  };

  return (
    <SettingsGroup>
      <SettingsRow
        label={t("Want lossless downloads?")}
        help={t("Aurral can install and run slskd on this computer using your Soulseek account.")}
      >
        <div className="downloads-slskd-prompt-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={dismissing}
            onClick={dismiss}
          >
            {t("Dismiss")}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => route.open("downloads/slskd")}
          >
            {t("Set up slskd")}
          </button>
        </div>
      </SettingsRow>
    </SettingsGroup>
  );
}

function statusDisplay(managed: ManagedSlskdStatus) {
  const versionSuffix = managed.version ? ` (${managed.version})` : "";
  if (managed.status === "error") {
    return { label: t("Error"), tone: "error" as const };
  }
  if (managed.status === "installing") {
    return { label: t("Installing…"), tone: "muted" as const };
  }
  if (managed.status === "starting") {
    return { label: t("Starting…"), tone: "muted" as const };
  }
  if (managed.status === "running") {
    if (managed.connected && managed.loggedIn) {
      return { label: tf("Connected{version}", { version: versionSuffix }), tone: "ok" as const };
    }
    return {
      label: tf("Connecting to Soulseek…{version}", { version: versionSuffix }),
      tone: "warning" as const,
    };
  }
  return { label: t("Stopped"), tone: "muted" as const };
}

function sharedLibraryLabel(managed: ManagedSlskdStatus) {
  if (managed.status !== "running") return { text: t("Not running"), warn: false };
  if (managed.scanningShares) return { text: t("Scanning…"), warn: false };
  if (managed.sharedFiles === null) return { text: t("Checking…"), warn: false };
  if (managed.sharedFiles === 0) return { text: t("0 files shared"), warn: true };
  // The count keeps the locale formatting it had before the translation was added.
  const filesLabel =
    managed.sharedFiles === 1
      ? tf("{count} file", { count: managed.sharedFiles.toLocaleString() })
      : tf("{count} files", { count: managed.sharedFiles.toLocaleString() });
  if (managed.sharedFolders && managed.sharedFolders > 0) {
    const foldersLabel =
      managed.sharedFolders === 1
        ? tf("{count} folder", { count: managed.sharedFolders })
        : tf("{count} folders", { count: managed.sharedFolders });
    return {
      text: tf("{files} in {folders}", { files: filesLabel, folders: foldersLabel }),
      warn: false,
    };
  }
  return { text: filesLabel, warn: false };
}

type SlskdTestStatus =
  | { tone: "success" | "error"; message: string }
  | { tone: "warning"; message: string }
  | null;

function shouldShowManualSlskd(
  manualOverride: boolean | null,
  isManagedConfigured: boolean,
  managed: ManagedSlskdStatus,
  config: Record<string, unknown>,
) {
  if (manualOverride !== null) return manualOverride;
  if (isManagedConfigured) return false;
  return managed.mode === "external" && Boolean(String(config.url || "").trim());
}

function isManagedSlskdConfigured(managed: ManagedSlskdStatus) {
  if (managed.mode !== "managed" || !managed.username) return false;
  return (
    managed.installed ||
    managed.status === "running" ||
    managed.status === "starting" ||
    managed.status === "installing"
  );
}

function managedSetupNote(isUpdating: boolean, enabled: boolean) {
  if (!isUpdating) {
    return t(
      "Aurral installs official slskd and shares your Library folder automatically. Enter a Soulseek login or pick a new username and password.",
    );
  }
  return enabled
    ? t("Enter your Soulseek username and password. slskd restarts with the new login.")
    : t("Enter your Soulseek username and password. slskd stays off until you enable it.");
}

function managedSetupSubmitLabel(installing: boolean, isUpdating: boolean, enabled: boolean) {
  if (installing) {
    if (!isUpdating) return t("Installing slskd…");
    return enabled ? t("Reconnecting…") : t("Saving…");
  }
  if (!isUpdating) return t("Install and connect");
  return enabled ? t("Save and reconnect") : t("Save login");
}

function ManagedSlskdSetupView({
  definition,
  isUpdating,
  enabled,
  username,
  password,
  installing,
  installError,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
  onCancelEdit,
  onSwitchManual,
}: {
  definition: DownloadClientDefinition;
  isUpdating: boolean;
  enabled: boolean;
  username: string;
  password: string;
  installing: boolean;
  installError: string | null;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onCancelEdit: () => void;
  onSwitchManual: () => void;
}) {
  return (
    <SettingsPage title={definition.label} back="Downloads">
      <form onSubmit={onSubmit}>
        <SettingsGroup note={managedSetupNote(isUpdating, enabled)}>
          <SettingsRow label={t("Username")} htmlFor="managed-slskd-username">
            <SettingsInput
              id="managed-slskd-username"
              placeholder="username"
              autoComplete="username"
              required
              disabled={installing}
              value={username}
              onChange={(event) => onUsernameChange(event.target.value)}
            />
          </SettingsRow>
          <SettingsRow label={t("Password")} htmlFor="managed-slskd-password">
            <SettingsInput
              id="managed-slskd-password"
              type="password"
              placeholder="password"
              autoComplete="new-password"
              required
              disabled={installing}
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
            />
          </SettingsRow>
          <SettingsActions status={installError ? { tone: "error", message: installError } : null}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={installing}>
              {installing ? <DotLoader size="xs" label={null} /> : null}
              {managedSetupSubmitLabel(installing, isUpdating, enabled)}
            </button>
            {isUpdating ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={installing}
                onClick={onCancelEdit}
              >
                {t("Cancel")}
              </button>
            ) : null}
          </SettingsActions>
        </SettingsGroup>
      </form>
      {!isUpdating ? (
        <button
          type="button"
          className="downloads-slskd-switch"
          disabled={installing}
          onClick={onSwitchManual}
        >
          {t("Already running slskd? Connect manually")}
        </button>
      ) : null}
    </SettingsPage>
  );
}

function ManagedSlskdStatusNotes({
  managed,
  testStatus,
}: {
  managed: ManagedSlskdStatus;
  testStatus: SlskdTestStatus;
}) {
  const showEmptyShareWarning =
    managed.status === "running" &&
    managed.sharedFiles === 0 &&
    managed.skippedFiles === 0 &&
    !managed.scanningShares;
  return (
    <>
      {showEmptyShareWarning ? (
        <SettingsNote tone="warning">
          {t(
            "Your Library is empty. Some Soulseek peers block accounts with 0 shared files until music lands.",
          )}
        </SettingsNote>
      ) : null}
      {managed.skippedFiles > 0 ? (
        <SettingsNote tone="warning">
          {managed.skippedFiles === 1
            ? tf(
                "{count} Library file on another drive or unsupported filesystem could not be shared.",
                { count: managed.skippedFiles.toLocaleString() },
              )
            : tf(
                "{count} Library files on another drive or unsupported filesystem could not be shared.",
                { count: managed.skippedFiles.toLocaleString() },
              )}
        </SettingsNote>
      ) : null}
      {managed.error ? <SettingsNote tone="error">{managed.error}</SettingsNote> : null}
      {testStatus?.tone === "warning" ? (
        <SettingsNote tone="warning">{testStatus.message}</SettingsNote>
      ) : null}
    </>
  );
}

function updateSlskdButtonLabel(managed: ManagedSlskdStatus) {
  return tf("Update to {version}", { version: String(managed.latestVersion ?? "") });
}

function ManagedSlskdStatusActions({
  managed,
  updatingSlskd,
  uninstalling,
  testing,
  testStatus,
  onUpdateSlskd,
  onTest,
  onEditAccount,
  onRequestUninstall,
}: {
  managed: ManagedSlskdStatus;
  updatingSlskd: boolean;
  uninstalling: boolean;
  testing: boolean;
  testStatus: SlskdTestStatus;
  onUpdateSlskd: () => void;
  onTest: () => void;
  onEditAccount: () => void;
  onRequestUninstall: () => void;
}) {
  const actionStatus = testStatus?.tone === "warning" ? null : testStatus;
  const showUpdateButton = Boolean(managed.updateAvailable && managed.latestVersion);
  const showLoginButton = managed.status === "running" && !managed.loggedIn;

  return (
    <SettingsActions status={actionStatus}>
      {showUpdateButton ? (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={updatingSlskd || uninstalling}
          onClick={onUpdateSlskd}
        >
          {updatingSlskd ? (
            <>
              <DotLoader size="xs" label={null} />
              {t("Updating…")}
            </>
          ) : (
            updateSlskdButtonLabel(managed)
          )}
        </button>
      ) : null}
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={testing || updatingSlskd || managed.status !== "running"}
        onClick={onTest}
      >
        {testing ? (
          <>
            <DotLoader size="xs" label={null} />
            {t("Testing…")}
          </>
        ) : (
          t("Test connection")
        )}
      </button>
      {showLoginButton ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onEditAccount}>
          {t("Update login")}
        </button>
      ) : null}
      <button
        type="button"
        className="btn btn-ghost-danger btn-sm"
        disabled={uninstalling}
        onClick={onRequestUninstall}
      >
        {t("Uninstall slskd")}
      </button>
    </SettingsActions>
  );
}

function ManagedSlskdStatusGroup({
  managed,
  rescanning,
  updatingSlskd,
  uninstalling,
  testing,
  testStatus,
  onRescan,
  onUpdateSlskd,
  onTest,
  onEditAccount,
  onRequestUninstall,
}: {
  managed: ManagedSlskdStatus;
  rescanning: boolean;
  updatingSlskd: boolean;
  uninstalling: boolean;
  testing: boolean;
  testStatus: SlskdTestStatus;
  onRescan: () => void;
  onUpdateSlskd: () => void;
  onTest: () => void;
  onEditAccount: () => void;
  onRequestUninstall: () => void;
}) {
  const status = statusDisplay(managed);
  const shared = sharedLibraryLabel(managed);
  const scanning = rescanning || managed.scanningShares;
  const toneSuffix = status.tone !== "ok" ? ` downloads-slskd-status--${status.tone}` : "";
  const dotSuffix = status.tone !== "ok" ? ` downloads-slskd-dot--${status.tone}` : "";

  return (
    <SettingsGroup
      title="Managed slskd"
      actions={
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={scanning || managed.status !== "running"}
          onClick={onRescan}
        >
          {scanning ? t("Scanning…") : t("Rescan shares")}
        </button>
      }
    >
      <SettingsRow label={t("Status")}>
        <span className={`downloads-slskd-status${toneSuffix}`}>
          <span className={`downloads-slskd-dot${dotSuffix}`} aria-hidden="true" />
          {status.label}
        </span>
      </SettingsRow>
      <SettingsRow label={t("Account")}>
        <span className="downloads-slskd-mono">{managed.username || t("Not set")}</span>
      </SettingsRow>
      <SettingsRow label={t("Shared library")}>
        <span
          className={`downloads-slskd-status${shared.warn ? " downloads-slskd-status--warning" : ""}`}
        >
          {shared.text}
        </span>
      </SettingsRow>
      <ManagedSlskdStatusNotes managed={managed} testStatus={testStatus} />
      <ManagedSlskdStatusActions
        managed={managed}
        updatingSlskd={updatingSlskd}
        uninstalling={uninstalling}
        testing={testing}
        testStatus={testStatus}
        onUpdateSlskd={onUpdateSlskd}
        onTest={onTest}
        onEditAccount={onEditAccount}
        onRequestUninstall={onRequestUninstall}
      />
    </SettingsGroup>
  );
}

function ManagedSlskdAdvancedGroup({
  config,
  defaultPriority,
  switchingManual,
  onEditAccount,
  onUpdateSlskd,
  onSwitchManual,
}: {
  config: Record<string, unknown>;
  defaultPriority: unknown;
  switchingManual: boolean;
  onEditAccount: () => void;
  onUpdateSlskd: (patch: Record<string, unknown>) => void;
  onSwitchManual: () => void;
}) {
  return (
    <SettingsAdvancedGroup>
      <SettingsRow
        label={t("Soulseek login")}
        help={t("Change the account managed slskd signs in with.")}
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={onEditAccount}>
          {t("Update login")}
        </button>
      </SettingsRow>
      <SettingsRow label={t("Track priority")} htmlFor="managed-slskd-priority">
        <SettingsInput
          id="managed-slskd-priority"
          type="number"
          min={1}
          max={1000}
          value={String(config.priority ?? defaultPriority)}
          onChange={(event) => {
            const next = event.target.value;
            onUpdateSlskd({ priority: next === "" ? 10 : Number(next) });
          }}
        />
      </SettingsRow>
      <SettingsRow
        label={t("Album priority")}
        htmlFor="managed-slskd-album-priority"
        help={t("Empty uses track priority.")}
      >
        <SettingsInput
          id="managed-slskd-album-priority"
          type="number"
          min={1}
          max={1000}
          value={String(config.albumPriority ?? "")}
          onChange={(event) => {
            const next = event.target.value;
            onUpdateSlskd({ albumPriority: next === "" ? null : Number(next) });
          }}
        />
      </SettingsRow>
      <SettingsRow
        label={t("Connection mode")}
        help={t("Stop the managed process and connect to your own slskd server instead.")}
      >
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={switchingManual}
          onClick={onSwitchManual}
        >
          {switchingManual ? t("Switching…") : t("Switch to manual")}
        </button>
      </SettingsRow>
    </SettingsAdvancedGroup>
  );
}

function useManagedSlskdActions({
  refreshSettings,
  onClearedAccount,
  onSwitchedManual,
}: {
  refreshSettings: () => Promise<void>;
  onClearedAccount: () => void;
  onSwitchedManual: () => void;
}) {
  const { showSuccess, showError, showInfo } = useServerSettings();
  const queryClient = useQueryClient();
  const [rescanning, setRescanning] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<SlskdTestStatus>(null);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);
  const [uninstallError, setUninstallError] = useState<string | null>(null);
  const [switchingManual, setSwitchingManual] = useState(false);
  const [updatingSlskd, setUpdatingSlskd] = useState(false);

  const handleUpdateSlskd = async () => {
    setUpdatingSlskd(true);
    try {
      const nextStatus = await parseResponse(managedSlskdInstallClient.update.$post());
      queryClient.setQueryData(queryKeys.managedSlskd, nextStatus);
      await Promise.all([
        refreshSettings(),
        queryClient.invalidateQueries({ queryKey: ["updates"] }),
      ]);
      showSuccess(
        nextStatus.version
          ? tf("Updated slskd to {version}.", { version: nextStatus.version })
          : t("Managed slskd updated."),
      );
    } catch (error) {
      const failure = readApiError(error);
      showError(failure.message || failure.error || t("Could not update slskd."));
    } finally {
      setUpdatingSlskd(false);
    }
  };

  const handleRescan = async () => {
    setRescanning(true);
    try {
      const nextStatus = await parseResponse(
        downloadClientSettingsClient.slskd.managed.rescan.$post(),
      );
      queryClient.setQueryData(queryKeys.managedSlskd, nextStatus);
      showInfo(t("Share rescan started."));
    } catch (error) {
      const failure = readApiError(error);
      showError(failure.message || failure.error || t("Could not start share rescan."));
    } finally {
      setRescanning(false);
    }
  };

  const handleTest = async () => {
    setTestStatus(null);
    setTesting(true);
    try {
      const result = await parseResponse(downloadClientSettingsClient.slskd.test.$post());
      if (result.warning || ("soulseekConnected" in result && result.soulseekConnected === false)) {
        const message = result.message || t("slskd is running, but not connected to Soulseek yet.");
        setTestStatus({ tone: "warning", message });
        showInfo(message);
      } else {
        setTestStatus({ tone: "success", message: t("Connected.") });
        showSuccess(result.message || t("slskd connection OK"));
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.managedSlskd });
    } catch (error) {
      const failure = readApiError(error);
      const message = failure.message || failure.error || t("slskd connection failed.");
      setTestStatus({ tone: "error", message });
      showError(message);
    } finally {
      setTesting(false);
    }
  };

  const handleUninstall = async () => {
    setUninstalling(true);
    setUninstallError(null);
    try {
      const nextStatus = await parseResponse(
        downloadClientSettingsClient.slskd.managed.uninstall.$post(),
      );
      queryClient.setQueryData(queryKeys.managedSlskd, nextStatus);
      await refreshSettings();
      setConfirmUninstall(false);
      onClearedAccount();
      showSuccess(t("Managed slskd uninstalled."));
    } catch (error) {
      const failure = readApiError(error);
      setUninstallError(failure.message || failure.error || t("Could not uninstall slskd."));
    } finally {
      setUninstalling(false);
    }
  };

  const handleSwitchManual = async () => {
    setSwitchingManual(true);
    try {
      const nextStatus = await parseResponse(
        downloadClientSettingsClient.slskd.managed["switch-manual"].$post(),
      );
      queryClient.setQueryData(queryKeys.managedSlskd, nextStatus);
      await refreshSettings();
      onSwitchedManual();
      showInfo(t("Switched to manual slskd configuration."));
    } catch (error) {
      const failure = readApiError(error);
      showError(failure.message || failure.error || t("Could not switch to manual setup."));
    } finally {
      setSwitchingManual(false);
    }
  };

  return {
    rescanning,
    testing,
    testStatus,
    setTestStatus,
    confirmUninstall,
    setConfirmUninstall,
    uninstalling,
    uninstallError,
    setUninstallError,
    switchingManual,
    updatingSlskd,
    handleUpdateSlskd,
    handleRescan,
    handleTest,
    handleUninstall,
    handleSwitchManual,
  };
}

export function SlskdDetail({ definition }: { definition: DownloadClientDefinition }) {
  const { settings, updateSettings, fetchSettings, showSuccess, showError, showInfo } =
    useServerSettings();
  const queryClient = useQueryClient();
  const config = clientConfig(settings, definition);
  const enabled = isClientEnabled(definition, config);
  const { data: managed, isPending } = useManagedSlskd({ poll: true, desiredEnabled: enabled });
  const [manualOverride, setManualOverride] = useState<boolean | null>(null);
  const [editingAccount, setEditingAccount] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

  const refreshSettings = async () => {
    await Promise.all([
      fetchSettings(),
      queryClient.invalidateQueries({ queryKey: queryKeys.managedSlskd }),
    ]);
  };

  const actions = useManagedSlskdActions({
    refreshSettings,
    onClearedAccount: () => {
      setUsername("");
      setPassword("");
    },
    onSwitchedManual: () => setManualOverride(true),
  });

  if (isPending) {
    return (
      <SettingsPage title={definition.label} back="Downloads">
        <p className="settings-loading">
          <DotLoader size="xs" label={null} /> {t("Loading…")}
        </p>
      </SettingsPage>
    );
  }

  if (!managed?.supported) {
    return <DownloadClientDetail definition={definition} />;
  }

  const isManagedConfigured = isManagedSlskdConfigured(managed);
  const showManual = shouldShowManualSlskd(manualOverride, isManagedConfigured, managed, config);

  if (showManual) {
    return (
      <DownloadClientDetail
        definition={definition}
        footer={
          <button
            type="button"
            className="downloads-slskd-switch"
            onClick={() => setManualOverride(false)}
          >
            {t("Want Aurral to manage slskd instead? Set up automatically")}
          </button>
        }
      />
    );
  }

  const updateSlskd = (patch: Record<string, unknown>) => {
    actions.setTestStatus(null);
    updateSettings({
      ...settings,
      integrations: {
        ...settings.integrations,
        [definition.key]: { ...config, ...patch },
      },
    });
  };

  if (!isManagedConfigured || editingAccount) {
    const isUpdating = isManagedConfigured && editingAccount;
    const handleInstall = async (event: FormEvent) => {
      event.preventDefault();
      setInstallError(null);
      setInstalling(true);
      try {
        const nextStatus = await parseResponse(
          downloadClientSettingsClient.slskd.managed.setup.$post({
            json: { username, password, updateOnly: isUpdating },
          }),
        );
        queryClient.setQueryData(queryKeys.managedSlskd, nextStatus);
        await refreshSettings();
        setPassword("");
        setEditingAccount(false);
        if (isUpdating && !nextStatus.enabled) {
          showSuccess(t("Soulseek login updated."));
        } else if (nextStatus.connected && nextStatus.loggedIn) {
          showSuccess(
            isUpdating ? t("Soulseek login updated.") : t("slskd installed and connected."),
          );
        } else {
          showInfo(
            t(
              "slskd started, waiting for Soulseek login. Check your username and password if it stays disconnected.",
            ),
          );
        }
      } catch (error) {
        const failure = readApiError(error);
        const message = failure.message || failure.error || t("Could not install slskd.");
        setInstallError(message);
        showError(message);
      } finally {
        setInstalling(false);
      }
    };

    return (
      <ManagedSlskdSetupView
        definition={definition}
        isUpdating={isUpdating}
        enabled={enabled}
        username={username}
        password={password}
        installing={installing}
        installError={installError}
        onUsernameChange={(value) => {
          setInstallError(null);
          setUsername(value);
        }}
        onPasswordChange={(value) => {
          setInstallError(null);
          setPassword(value);
        }}
        onSubmit={handleInstall}
        onCancelEdit={() => {
          setEditingAccount(false);
          setInstallError(null);
          setPassword("");
        }}
        onSwitchManual={() => setManualOverride(true)}
      />
    );
  }

  const startEditAccount = () => {
    setUsername(managed.username);
    setPassword("");
    setInstallError(null);
    setEditingAccount(true);
  };

  return (
    <SettingsPage title={definition.label} back="Downloads">
      <SettingsGroup>
        <SettingsRow label={t("Enable slskd")} htmlFor="managed-slskd-enabled">
          <PillToggle
            id="managed-slskd-enabled"
            checked={enabled}
            aria-label={t("Enable slskd")}
            onChange={(event) => updateSlskd({ enabled: event.target.checked })}
          />
        </SettingsRow>
      </SettingsGroup>

      <ManagedSlskdStatusGroup
        managed={managed}
        rescanning={actions.rescanning}
        updatingSlskd={actions.updatingSlskd}
        uninstalling={actions.uninstalling}
        testing={actions.testing}
        testStatus={actions.testStatus}
        onRescan={actions.handleRescan}
        onUpdateSlskd={actions.handleUpdateSlskd}
        onTest={actions.handleTest}
        onEditAccount={startEditAccount}
        onRequestUninstall={() => {
          actions.setUninstallError(null);
          actions.setConfirmUninstall(true);
        }}
      />

      <ManagedSlskdAdvancedGroup
        config={config}
        defaultPriority={definition.defaults.priority}
        switchingManual={actions.switchingManual}
        onEditAccount={startEditAccount}
        onUpdateSlskd={updateSlskd}
        onSwitchManual={actions.handleSwitchManual}
      />

      <ConfirmModal
        open={actions.confirmUninstall}
        title={t("Uninstall managed slskd?")}
        body={t(
          "This stops slskd, removes its downloaded binary and app data, and disconnects your Soulseek account from Aurral. Your Library files stay untouched.",
        )}
        confirmLabel={t("Uninstall")}
        busyLabel={t("Uninstalling…")}
        busy={actions.uninstalling}
        error={actions.uninstallError}
        onCancel={() => actions.setConfirmUninstall(false)}
        onConfirm={actions.handleUninstall}
      />
    </SettingsPage>
  );
}
