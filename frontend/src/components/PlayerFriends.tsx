import { lazy, Suspense, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { AlertCircle, Plus, Users } from "./icons";
import ArtworkImage from "./ArtworkImage";
import RelativeTime from "./RelativeTime";
import StatePanel from "./StatePanel";
import TooltipButton from "./TooltipButton";
import { ModalShell } from "./PlaylistModals";
import { useLounge } from "../contexts/LoungeContext";
import { t, tf } from "../i18n/index.ts";

const LoungeFriendsBanner = lazy(() =>
  import("./LoungeControls").then((module) => ({ default: module.LoungeFriendsBanner })),
);

function FriendsLoungeSlot({ onJoined }: { onJoined?: () => void }) {
  const { lounges, lounge } = useLounge();
  const hasJoinable = lounges.some((item) => item.id !== lounge?.id);
  if (!hasJoinable) return null;
  return (
    <Suspense fallback={null}>
      <LoungeFriendsBanner onJoined={onJoined} />
    </Suspense>
  );
}
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { SettingsLink } from "../navigation/settingsRoute";
import { queryKeys } from "../queryClient";
import { hubLinkClient } from "../utils/api/clients/hubLink.ts";
import { peopleClient } from "../utils/api/clients/people.ts";
import { mergeFriendRows } from "./friendRows.ts";
import { friendPath } from "../../../lib/profilePaths.ts";
import { resolveAuthenticatedApiAssetUrl } from "../utils/api/core.ts";
import { readApiError } from "../utils/api/errors.ts";

const SHARING = t("Friends see what you play and your top plays from the last 30 days.");

const friendRequests = (count: number) =>
  count === 1 ? tf("{count} friend request", { count }) : tf("{count} friend requests", { count });

const LIVE_MS = 60_000;

export function useLocalPeople(enabled = true, live = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: queryKeys.people(user?.id),
    queryFn: ({ signal }) => parseResponse(peopleClient.$get({}, { init: { signal } })),
    staleTime: 0,
    refetchInterval: live ? LIVE_MS : false,
    enabled,
  });
}

export function useFriends(enabled = true, live = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: queryKeys.friends(user?.id),
    queryFn: ({ signal }) => parseResponse(hubLinkClient.friends.$get({}, { init: { signal } })),
    staleTime: 0,
    refetchInterval: live ? LIVE_MS : false,
    enabled,
  });
}

export function useHubLink(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: queryKeys.hubLink(user?.id),
    queryFn: ({ signal }) => parseResponse(hubLinkClient.$get({}, { init: { signal } })),
    enabled,
  });
}

const at = (handle: string) => `@${handle.trim().replace(/^@/, "").toLowerCase()}`;

export function useFriendActions() {
  const { user } = useAuth();
  const { showError, showSuccess } = useToast();
  const queryClient = useQueryClient();
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.friends(user?.id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.inbox(user?.id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.hubProfiles(user?.id) });
  };
  const add = useMutation({
    mutationFn: (handle: string) =>
      parseResponse(
        hubLinkClient.friends[":handle"].$put({ param: { handle: encodeURIComponent(handle) } }),
      ),
    onSuccess: ({ status }, handle) => {
      showSuccess(
        status === "friends"
          ? tf("You and {handle} are friends.", { handle: at(handle) })
          : tf("Sent {handle} a request.", { handle: at(handle) }),
      );
      settle();
    },
    onError: (error) => showError(readApiError(error).error || t("Couldn't add that friend.")),
  });
  const remove = useMutation({
    mutationFn: ({ handle }: { handle: string; done: string }) =>
      parseResponse(
        hubLinkClient.friends[":handle"].$delete({ param: { handle: encodeURIComponent(handle) } }),
      ),
    onSuccess: (_result, { done }) => {
      showSuccess(done);
      settle();
    },
    onError: (error) => showError(readApiError(error).error || t("Couldn't reach aurral.org.")),
  });
  return { add, remove, busy: add.isPending || remove.isPending };
}

export const friendArtSrc = (src: string, width = 96) =>
  resolveAuthenticatedApiAssetUrl(`${src}&w=${width}`);

export function FriendArt({ src, round = false }: { src?: string | null; round?: boolean }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return (
    <span className={`player-queue__art${round ? " is-round" : ""}`} aria-hidden="true">
      {src && src !== failedSrc ? (
        <ArtworkImage
          src={friendArtSrc(src)}
          thumbnail={false}
          alt=""
          onError={() => setFailedSrc(src)}
        />
      ) : null}
    </span>
  );
}

function FriendRow({
  title,
  note,
  art,
  local = false,
  time,
}: {
  title: string;
  note?: string;
  art?: ReactNode;
  local?: boolean;
  time?: ReactNode;
}) {
  return (
    <span className="player-queue__now">
      {art ?? (
        <span className="player-queue__art" aria-hidden="true">
          <Users />
        </span>
      )}
      <span className="player-queue__copy">
        {local || time ? (
          <span className="player-friends__name">
            <span className="player-queue__name">{title}</span>
            {local ? <span className="player-friends__local">{t("Local")}</span> : null}
            {time ? <span className="player-friends__time">{time}</span> : null}
          </span>
        ) : (
          <span className="player-queue__name">{title}</span>
        )}
        {note ? <span className="player-queue__artist">{note}</span> : null}
      </span>
    </span>
  );
}

function HubPanel({
  friends,
  onRetry,
}: {
  friends: ReturnType<typeof useFriends>;
  onRetry: () => void;
}) {
  const data = friends.data;
  if (friends.isError && !data) {
    return (
      <StatePanel
        icon={<AlertCircle />}
        title={t("Couldn't load friends")}
        role="alert"
        onRetry={onRetry}
        retrying={friends.isFetching}
      />
    );
  }
  if (!data) return null;
  return data.state === "off" ? (
    <StatePanel
      icon={<Users />}
      title={t("Friends are off")}
      message={t("An admin turned off aurral.org accounts on this server.")}
    />
  ) : (
    <StatePanel
      icon={<Users />}
      title={
        data.state === "broken"
          ? t("Your aurral.org link stopped working")
          : t("Not linked to aurral.org")
      }
      message={
        data.state === "broken"
          ? t("Relink to see your friends.")
          : t("Link an aurral.org account to add friends and see what they're playing.")
      }
    >
      <SettingsLink to="profile" className="btn btn-secondary">
        {data.state === "broken" ? t("Relink in Profile") : t("Link in Profile")}
      </SettingsLink>
    </StatePanel>
  );
}

function HubFooter({ friends }: { friends: ReturnType<typeof useFriends> }) {
  const state = friends.data?.state;
  if (friends.isError && !friends.data) {
    return <p className="player-friends__hint">{t("Couldn't load friends on aurral.org.")}</p>;
  }
  if (state === "none") {
    return (
      <p className="player-friends__hint">
        <SettingsLink to="profile">{t("Link aurral.org")}</SettingsLink>{" "}
        {t("to add friends on other servers.")}
      </p>
    );
  }
  if (state === "broken") {
    return (
      <p className="player-friends__hint">
        {t("Your aurral.org link stopped working.")}{" "}
        <SettingsLink to="profile">{t("Relink in Profile")}</SettingsLink>
      </p>
    );
  }
  return null;
}

function LocalPeopleHint({ people }: { people: ReturnType<typeof useLocalPeople> }) {
  if (people.isError && !people.data) {
    return <p className="player-friends__hint">{t("Couldn't load people on this server.")}</p>;
  }
  if (people.data?.sharing === false) {
    return (
      <p className="player-friends__hint">
        {t("To see people on this server, turn on")}{" "}
        <SettingsLink to="profile">{t("Share listening on this server")}</SettingsLink>{" "}
        {t("in Profile.")}
      </p>
    );
  }
  return null;
}

function PlayerFriendsRows({
  rows,
  hasIncoming,
  onManage,
}: {
  rows: ReturnType<typeof mergeFriendRows>;
  hasIncoming: boolean;
  onManage: () => void;
}) {
  if (rows.length > 0) {
    return (
      <ul className="player-friends__list">
        {rows.map((row) => {
          const track = row.nowPlaying ?? row.lastPlayed;
          return (
            <li key={row.key}>
              <Link className="player-friends__friend" to={row.to}>
                <FriendRow
                  title={row.name}
                  local={row.local}
                  note={track ? `${track.title} · ${track.artist}` : undefined}
                  time={
                    !row.nowPlaying && row.lastPlayed ? (
                      <RelativeTime value={row.lastPlayed.at} />
                    ) : undefined
                  }
                  art={<FriendArt src={track?.artworkUrl} />}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  if (hasIncoming) return null;
  return (
    <StatePanel icon={<Users />} title={t("No friends yet")} message={SHARING}>
      <button type="button" className="btn btn-secondary" onClick={onManage}>
        {t("Add friends")}
      </button>
    </StatePanel>
  );
}

function PlayerFriendsSheetHeader({
  showAdd,
  onManage,
}: {
  showAdd: boolean;
  onManage: () => void;
}) {
  return (
    <div className="player-friends__header">
      <h3 className="player-queue__heading">{t("Friends")}</h3>
      {showAdd ? (
        <TooltipButton
          label={t("Add friends")}
          className="btn btn-ghost btn-icon btn-xs"
          onClick={onManage}
        >
          <Plus className="artist-icon-sm" aria-hidden="true" />
        </TooltipButton>
      ) : null}
    </div>
  );
}

function PlayerFriendsContent({
  className,
  variant,
  friends,
  linked,
  rows,
  localHint,
  onManage,
  onJoinedLounge,
}: {
  className: string;
  variant: "panel" | "sheet";
  friends: ReturnType<typeof useFriends>;
  linked: Extract<NonNullable<ReturnType<typeof useFriends>["data"]>, { state: "linked" }> | null;
  rows: ReturnType<typeof mergeFriendRows>;
  localHint: ReactNode;
  onManage: () => void;
  onJoinedLounge?: () => void;
}) {
  const incoming = linked?.incoming ?? [];
  return (
    <div className={className}>
      {variant === "sheet" ? (
        <PlayerFriendsSheetHeader showAdd={Boolean(linked)} onManage={onManage} />
      ) : null}
      <FriendsLoungeSlot onJoined={onJoinedLounge} />
      {incoming.length ? (
        <button type="button" className="player-friends__requests" onClick={onManage}>
          <FriendRow
            title={friendRequests(incoming.length)}
            note={incoming.map((friend) => `@${friend.handle}`).join(", ")}
          />
        </button>
      ) : null}
      <PlayerFriendsRows rows={rows} hasIncoming={incoming.length > 0} onManage={onManage} />
      {linked && !linked.sharing ? (
        <p className="player-friends__hint">
          {t("Friends can't see what you play.")}{" "}
          <SettingsLink to="profile">{t("Share in Profile")}</SettingsLink>
        </p>
      ) : null}
      <HubFooter friends={friends} />
      {localHint}
    </div>
  );
}

function isFriendsPanelLoading(
  peoplePending: boolean,
  friendsPending: boolean,
  hasRows: boolean,
  isLinked: boolean,
) {
  return peoplePending || (!hasRows && !isLinked && friendsPending);
}

export default function PlayerFriends({
  variant,
  onManage,
  onJoinedLounge,
}: {
  variant: "panel" | "sheet";
  onManage: () => void;
  onJoinedLounge?: () => void;
}) {
  const friends = useFriends(true, true);
  const people = useLocalPeople(true, true);
  const className = `player-friends player-friends--${variant}`;
  const linked = friends.data?.state === "linked" ? friends.data : null;
  const rows = mergeFriendRows(people.data?.people ?? [], linked?.friends ?? []);
  const localHint = <LocalPeopleHint people={people} />;

  if (
    isFriendsPanelLoading(people.isPending, friends.isPending, rows.length > 0, Boolean(linked))
  ) {
    return <div className={className} aria-busy="true" />;
  }
  if (!rows.length && !linked) {
    return (
      <div className={className}>
        <FriendsLoungeSlot onJoined={onJoinedLounge} />
        <HubPanel
          friends={friends}
          onRetry={() => {
            void friends.refetch();
            void people.refetch();
          }}
        />
        {localHint}
      </div>
    );
  }

  return (
    <PlayerFriendsContent
      className={className}
      variant={variant}
      friends={friends}
      linked={linked}
      rows={rows}
      localHint={localHint}
      onManage={onManage}
      onJoinedLounge={onJoinedLounge}
    />
  );
}

export function FriendsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const friends = useFriends(open);
  const [handle, setHandle] = useState("");
  const { add, remove, busy } = useFriendActions();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (handle.trim()) add.mutate(handle, { onSuccess: () => setHandle("") });
  };
  const lists = friends.data?.state === "linked" ? friends.data : null;
  const profile = (name: string, note?: string) => (
    <Link className="player-friends__friend" to={friendPath(name)} onClick={onClose}>
      <FriendRow title={`@${name}`} note={note} />
    </Link>
  );

  return (
    <ModalShell open={open} title={t("Friends")} description={SHARING} onClose={onClose}>
      <div className="friends-dialog">
        <form className="friends-dialog__add" onSubmit={submit}>
          <input
            type="text"
            className="input"
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            placeholder="@handle"
            aria-label={t("Friend's handle")}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={21}
            autoFocus
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !handle.trim()}>
            {t("Add")}
          </button>
        </form>
        {friends.isError ? (
          <p className="artist-error-text" role="alert">
            {t("Couldn't load friends.")}
          </p>
        ) : null}
        {lists?.incoming.length || lists?.outgoing.length ? (
          <section className="friends-dialog__section" aria-label={t("Requests")}>
            <h4 className="player-queue__heading">{t("Requests")}</h4>
            {lists.incoming.map(({ handle: name }) => (
              <div key={name} className="friends-dialog__row">
                {profile(name, t("Wants to be friends"))}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => add.mutate(name)}
                >
                  {t("Accept")}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() =>
                    remove.mutate({
                      handle: name,
                      done: tf("Declined @{handle}.", { handle: name }),
                    })
                  }
                >
                  {t("Decline")}
                </button>
              </div>
            ))}
            {lists.outgoing.map(({ handle: name }) => (
              <div key={name} className="friends-dialog__row">
                {profile(name, t("Requested"))}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() =>
                    remove.mutate({
                      handle: name,
                      done: tf("Canceled your request to @{handle}.", { handle: name }),
                    })
                  }
                >
                  {t("Cancel")}
                </button>
              </div>
            ))}
          </section>
        ) : null}
        {lists?.friends.length ? (
          <section className="friends-dialog__section" aria-label={t("Friends")}>
            <h4 className="player-queue__heading">{t("Friends")}</h4>
            {lists.friends.map(({ handle: name }) => (
              <div key={name} className="friends-dialog__row">
                {profile(name)}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() =>
                    remove.mutate({
                      handle: name,
                      done: tf("Removed @{handle}.", { handle: name }),
                    })
                  }
                >
                  {t("Remove")}
                </button>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </ModalShell>
  );
}
