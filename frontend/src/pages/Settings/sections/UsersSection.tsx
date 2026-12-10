import { useState } from "react";
import { t, tf } from "../../../i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { ConfirmModal } from "../../../components/ConfirmModal";
import PillToggle from "../../../components/PillToggle";
import { queryKeys } from "../../../queryClient.ts";
import { connectClient } from "../../../utils/api/clients/connect.ts";
import { DotLoader } from "../../../components/DotLoader";
import { useAuth } from "../../../contexts/AuthContext";
import { SettingsInput } from "../components/SettingsField";
import { useSettingsUsers } from "../hooks/useSettingsUsers";
import { useServerSettings } from "../SettingsProviders";
import { SettingsLink } from "../../../navigation/settingsRoute";
import type { SettingsState } from "../utils";
import { providerStatus } from "../utils/serviceStatus";
import {
  SettingsGroup,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsServiceRow,
  useSettingsItem,
} from "../SettingsLayout";
import { GRANULAR_PERMISSIONS } from "../constants";
import { EditUserPage, NewUserPage, PermissionsGroup, describeUser } from "./users/UserPages";
import { serverUrl } from "../../../utils/server.ts";

type GoogleSettings = NonNullable<SettingsState["integrations"]["google"]>;
type AutoLoginStatus = NonNullable<
  ReturnType<typeof useServerSettings>["health"]
>["localNetworkBypass"];

const AUTO_LOGIN_UNAVAILABLE: Partial<Record<string, string>> = {
  not_single_user: t("Unavailable while more than one user exists."),
  sole_user_not_admin: t("Unavailable because the only user isn't an admin."),
  not_trusted_network: t("Unavailable because the local IPv4 network couldn't be determined."),
  not_onboarded: t("Unavailable until onboarding is finished."),
};

function autoLoginState(status: AutoLoginStatus) {
  if (!status) return { help: t("Couldn't check auto-login status."), canToggle: false };
  if (status.active) {
    return { help: t("This device signs in automatically as the only admin."), canToggle: true };
  }
  if (status.enabled) {
    return {
      help: t("The only admin signs in automatically on the trusted local network."),
      canToggle: true,
    };
  }
  if (status.reason === "disabled") {
    return {
      help: t(
        "Signs in the only admin on the trusted local network. Adding another user turns it off.",
      ),
      canToggle: true,
    };
  }
  return {
    help: AUTO_LOGIN_UNAVAILABLE[status.reason ?? ""] ?? t("Unavailable."),
    canToggle: false,
  };
}

function useSaveSecurity() {
  const { settings, updateSettings, handleSaveSettings } = useServerSettings();
  return async (patch: Partial<SettingsState["security"]>) => {
    const saved = await handleSaveSettings(null, {
      ...settings,
      security: { ...settings.security, ...patch },
    });
    if (!saved) updateSettings(settings);
  };
}

const googleCallbackUrl = () => serverUrl("/sso/google/callback");

function GooglePage() {
  const { settings, updateSettings } = useServerSettings();
  const google: GoogleSettings = settings.integrations.google ?? {};
  const update = (
    patch: Partial<Pick<GoogleSettings, "enabled" | "clientId" | "clientSecret" | "redirectUri">>,
  ) =>
    updateSettings({
      ...settings,
      integrations: { ...settings.integrations, google: { ...google, ...patch } },
    });

  return (
    <SettingsPage title="Google" back="Users">
      <SettingsGroup
        note={
          <>
            {t("Users sign in after linking Google in their")}{" "}
            <SettingsLink to="profile" className="settings-link">
              {t("Profile")}
            </SettingsLink>
            {t(". Google can't create accounts or change roles.")}
          </>
        }
      >
        <SettingsRow label={t("Enabled")} htmlFor="users-google-enabled">
          <PillToggle
            id="users-google-enabled"
            checked={google.enabled === true}
            aria-label={t("Enabled")}
            onChange={(event) => update({ enabled: event.target.checked })}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        title="OAuth client"
        note={
          <>
            {t("Create one in")}{" "}
            <a
              href="https://console.cloud.google.com/apis/credentials"
              target="_blank"
              rel="noopener noreferrer"
              className="settings-link"
            >
              Google Cloud Console
            </a>{" "}
            {t("and add the redirect URI below as an authorized redirect URI.")}
          </>
        }
      >
        <SettingsRow label={t("Client ID")} htmlFor="users-google-client-id">
          <SettingsInput
            id="users-google-client-id"
            type="text"
            placeholder={"123456789-abcdefg.apps.googleusercontent.com"}
            autoComplete="off"
            value={google.clientId || ""}
            onChange={(event) => update({ clientId: event.target.value })}
          />
        </SettingsRow>
        <SettingsRow label={t("Client secret")} htmlFor="users-google-client-secret">
          <SettingsInput
            id="users-google-client-secret"
            type="password"
            autoComplete="off"
            value={google.clientSecret || ""}
            onChange={(event) => update({ clientSecret: event.target.value })}
          />
        </SettingsRow>
        <SettingsRow
          label={t("Redirect URI")}
          htmlFor="users-google-redirect-uri"
          help={
            <>
              {t("Usually")} <span className="settings-code">{googleCallbackUrl()}</span>
            </>
          }
        >
          <SettingsInput
            id="users-google-redirect-uri"
            type="url"
            placeholder="https://aurral.example.com/sso/google/callback"
            autoComplete="off"
            value={google.redirectUri || ""}
            onChange={(event) => update({ redirectUri: event.target.value })}
          />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}

function DefaultPermissionsPage() {
  const { settings } = useServerSettings();
  const saveSecurity = useSaveSecurity();

  return (
    <SettingsPage title="Default permissions" back="Users">
      <PermissionsGroup
        title="New users"
        note={t(
          "New accounts start with these, including SSO and proxy sign-ins. Existing users keep theirs.",
        )}
        permissions={{ ...GRANULAR_PERMISSIONS, ...settings.security.defaultPermissions }}
        onChange={(defaultPermissions) => void saveSecurity({ defaultPermissions })}
      />
    </SettingsPage>
  );
}

function UsersGroup({ users }: { users: ReturnType<typeof useSettingsUsers> }) {
  const { user: me } = useAuth();

  return (
    <SettingsGroup
      title="Users"
      actions={
        <SettingsLink to="users/new" className="btn btn-secondary btn-sm">
          {t("Add user")}
        </SettingsLink>
      }
    >
      <UsersListBody users={users} meId={me?.id} />
      <SettingsServiceRow to="users/defaults" name="Default permissions" />
    </SettingsGroup>
  );
}

import { isGoogleOAuthConfigured } from "../settingsIndicators";
export { isGoogleOAuthConfigured } from "../settingsIndicators";

function UsersListBody({
  users,
  meId,
}: {
  users: ReturnType<typeof useSettingsUsers>;
  meId: number | undefined;
}) {
  if (users.isPending) {
    return (
      <p className="settings-loading">
        <DotLoader size="sm" label={null} /> {t("Loading users…")}
      </p>
    );
  }
  if (users.isError) {
    return (
      <SettingsNote tone="warning">
        {t("Couldn't load users.")}{" "}
        <button type="button" className="settings-link" onClick={() => users.refetch()}>
          {t("Try again")}
        </button>
      </SettingsNote>
    );
  }
  if (users.data.length === 0) {
    return <p className="settings-group__note">{t("No users yet.")}</p>;
  }
  return (
    <>
      {users.data.map((user) => (
        <SettingsServiceRow
          key={user.id}
          to={user.id === meId ? "profile" : `users/${user.id}`}
          name={user.username}
          status={{ label: describeUser(user) }}
        />
      ))}
    </>
  );
}

function buildDisableAccountsConfirmBody(
  connectHost: string | null,
  connectLoaded: boolean,
  otherHubOnlyCount: number,
) {
  const parts: string[] = [];
  if (connectHost || !connectLoaded) {
    parts.push(
      tf("Aurral Connect goes offline, so {address} stops working.", {
        address: connectHost ?? t("its address"),
      }),
    );
  }
  parts.push(
    t("Friends stop working, nobody can publish new playlists, and aurral.org sign-in turns off."),
  );
  if (otherHubOnlyCount > 0) {
    parts.push(
      otherHubOnlyCount === 1
        ? t("1 user has no local password and won't be able to sign in until you set one for them.")
        : tf(
            "{count} users have no local password and won't be able to sign in until you set one for them.",
            { count: otherHubOnlyCount },
          ),
    );
  } else {
    parts.push(t("People with local passwords can still sign in at home."));
  }
  return parts.join(" ");
}

function resolveConnectHost(data: { enabled?: boolean; connectUrl?: string | null } | undefined) {
  if (!data?.enabled || !data.connectUrl) return null;
  return new URL(data.connectUrl).host;
}

function countHubOnlyUsers(
  userList: ReturnType<typeof useSettingsUsers>["data"],
  currentUserId: number | undefined,
) {
  const entries = userList ?? [];
  const selfNeedsHub = Boolean(entries.find((entry) => entry.id === currentUserId)?.hubSignInOnly);
  const otherHubOnlyCount = entries.filter(
    (entry) => entry.id !== currentUserId && entry.hubSignInOnly,
  ).length;
  return { selfNeedsHub, otherHubOnlyCount };
}

function SignInAndAccessGroup({ users }: { users: ReturnType<typeof useSettingsUsers> }) {
  const { user } = useAuth();
  const { settings, health } = useServerSettings();
  const saveSecurity = useSaveSecurity();
  const queryClient = useQueryClient();
  const [confirmOff, setConfirmOff] = useState(false);
  const [saving, setSaving] = useState(false);
  const google: GoogleSettings = settings.integrations.google ?? {};
  const showGoogle = isGoogleOAuthConfigured(google);
  const { help: autoLoginHelp, canToggle: canToggleAutoLogin } = autoLoginState(
    health?.localNetworkBypass,
  );
  const connect = useQuery({
    queryKey: queryKeys.connectStatus,
    queryFn: ({ signal }) => parseResponse(connectClient.$get({}, { init: { signal } })),
  });
  const connectHost = resolveConnectHost(connect.data);
  const { selfNeedsHub, otherHubOnlyCount } = countHubOnlyUsers(users.data, user?.id);
  const accountsOn = settings.security.aurralAccounts !== false;
  const lockAccountsOn = accountsOn && selfNeedsHub;

  const saveAccounts = async (aurralAccounts: boolean) => {
    setSaving(true);
    await saveSecurity({ aurralAccounts });
    setSaving(false);
    setConfirmOff(false);
    void queryClient.invalidateQueries({ queryKey: queryKeys.connectStatus });
    void queryClient.invalidateQueries({ queryKey: queryKeys.mySessions(user?.id) });
  };

  const confirmBody = buildDisableAccountsConfirmBody(
    connectHost,
    connect.isSuccess,
    otherHubOnlyCount,
  );
  const needsConfirmOff = [Boolean(connectHost), !connect.isSuccess, otherHubOnlyCount > 0].some(
    Boolean,
  );
  const googleConfigured = Boolean(google.clientId && google.clientSecret && google.redirectUri);

  return (
    <SettingsGroup title="Sign-in & access">
      <SettingsRow
        label={t("Local network auto-login")}
        htmlFor="users-auto-login"
        help={autoLoginHelp}
      >
        <PillToggle
          id="users-auto-login"
          checked={settings.security.localNetworkBypass.enabled === true}
          disabled={!canToggleAutoLogin}
          aria-label={t("Local network auto-login")}
          onChange={(event) =>
            void saveSecurity({ localNetworkBypass: { enabled: event.target.checked } })
          }
        />
      </SettingsRow>
      <SettingsRow
        label={t("Allow aurral.org accounts")}
        htmlFor="users-aurral-accounts"
        help={
          lockAccountsOn
            ? t("Set a local password in Profile before turning this off.")
            : t(
                "People here can link a free aurral.org account for sign-in, friends, public playlists, and Connect. Turning this off also takes Connect offline.",
              )
        }
      >
        <PillToggle
          id="users-aurral-accounts"
          checked={accountsOn}
          disabled={saving || lockAccountsOn}
          aria-label={t("Allow aurral.org accounts")}
          onChange={(event) => {
            if (!event.target.checked && needsConfirmOff) {
              setConfirmOff(true);
            } else {
              void saveAccounts(event.target.checked);
            }
          }}
        />
      </SettingsRow>
      {showGoogle ? (
        <SettingsServiceRow
          to="users/google"
          name="Google"
          status={providerStatus(google.enabled === true, googleConfigured)}
        />
      ) : null}
      <ConfirmModal
        open={confirmOff}
        title={t("Turn off aurral.org accounts?")}
        body={confirmBody}
        confirmLabel={t("Turn off")}
        busyLabel={t("Turning off…")}
        tone="danger"
        busy={saving}
        onCancel={() => setConfirmOff(false)}
        onConfirm={() => void saveAccounts(false)}
      />
    </SettingsGroup>
  );
}

export function UsersSection() {
  const item = useSettingsItem();
  const { user: me } = useAuth();
  const { settings } = useServerSettings();
  const users = useSettingsUsers();

  if (item === "new") return <NewUserPage />;
  if (item === "google" && isGoogleOAuthConfigured(settings.integrations.google)) {
    return <GooglePage />;
  }
  if (item === "defaults") return <DefaultPermissionsPage />;
  if (item && /^\d+$/.test(item)) {
    const user = users.data?.find((entry) => String(entry.id) === item && entry.id !== me?.id);
    if (user) return <EditUserPage key={user.id} user={user} />;
    if (users.isPending) {
      return (
        <SettingsPage title="User" back="Users">
          <p className="settings-loading">
            <DotLoader size="sm" label={null} /> {t("Loading…")}
          </p>
        </SettingsPage>
      );
    }
  }

  return (
    <SettingsPage title="Users">
      <UsersGroup users={users} />
      <SignInAndAccessGroup users={users} />
    </SettingsPage>
  );
}
