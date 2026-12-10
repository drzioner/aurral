import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { queryKeys } from "../queryClient";
import { parseResponse, type InferResponseType } from "hono/client";
import { shareLinksClient } from "../utils/api/clients/shareLinks.ts";
import { getApiErrorText } from "../utils/api/errors.ts";
import { Select } from "./Select";
import { shareLink, type ShareItem, type ShareKind } from "../utils/shareLink";
import { formatDateTime } from "../utils/dateTime.ts";
import { DotLoader } from "./DotLoader";
import PillToggle from "./PillToggle";
import { ModalShell } from "./PlaylistModals";
import { parseShareManifest } from "../../../lib/shareManifest.ts";
import { t, tc, tf } from "../i18n/index.ts";

const EXPIRY_OPTIONS = [
  { value: "1d", label: t("In 1 day") },
  { value: "7d", label: t("In 7 days") },
  { value: "30d", label: t("In 30 days") },
  { value: "never", label: t("Never") },
];

// One full sentence per kind: Spanish agrees in gender with the noun, so a {kind} slot would not do.
const SHARE_TITLES: Record<ShareKind, string> = {
  artist: t("Share artist"),
  album: t("Share album"),
  track: t("Share track"),
  playlist: t("Share playlist"),
};

const MISSING_NAME_MESSAGES: Record<ShareKind, string> = {
  artist: t("This artist is missing the name needed to share it."),
  album: t("This album is missing the name needed to share it."),
  track: t("This track is missing the name needed to share it."),
  playlist: t("This playlist is missing the name needed to share it."),
};

const NOT_IN_LIBRARY_MESSAGES: Record<ShareKind, string> = {
  artist: t("Nothing from this artist is in your Library yet."),
  album: t("Nothing from this album is in your Library yet."),
  track: t("Nothing from this track is in your Library yet."),
  playlist: t("Nothing from this playlist is in your Library yet."),
};

type ShareRequest = { item: ShareItem; label?: string };
type ShareAvailability = InferResponseType<typeof shareLinksClient.availability.$get, 200>;
type CreatedShareLink = Pick<
  InferResponseType<typeof shareLinksClient.$post, 201>["link"],
  "url" | "shareFiles" | "expiresAt"
>;

const errorMessage = (error: unknown, fallback: string) =>
  getApiErrorText(error, "message") || getApiErrorText(error, "error") || fallback;

function libraryRefs(item: ShareItem | undefined) {
  return Object.fromEntries(
    [
      "kind",
      "trackMbid",
      "albumMbid",
      "artistMbid",
      "libraryTrackId",
      "libraryAlbumId",
      "libraryArtistId",
      "playlistId",
      "title",
      "artistName",
      "albumTitle",
    ]
      .map((field) => [field, item?.[field] == null ? "" : String(item[field]).trim()] as const)
      .filter(([, value]) => value),
  );
}

const trackCountLabel = (kind: ShareKind, count: number) =>
  kind === "track"
    ? t("this track")
    : tf(count === 1 ? "{count} track" : "{count} tracks", { count });

function ListenHint({
  kind,
  availability,
  onRetry,
}: {
  kind: ShareKind;
  availability: UseQueryResult<ShareAvailability>;
  onRetry: () => void;
}) {
  if (availability.isPending) {
    return <p className="settings-page__hint">{t("Checking your Library…")}</p>;
  }
  if (availability.isError) {
    return (
      <p className="settings-page__hint settings-page__hint--warning">
        {t("Could not check your Library.")}{" "}
        <button type="button" className="settings-page__link" onClick={onRetry}>
          {t("Try again")}
        </button>
      </p>
    );
  }
  const count = availability.data.trackCount || 0;
  if (count && availability.data.tunnelAvailable === false) {
    return (
      <p className="settings-page__hint">
        {t("Install cloudflared on your server to share playback.")}
      </p>
    );
  }
  if (!count) {
    return <p className="settings-page__hint">{NOT_IN_LIBRARY_MESSAGES[kind]}</p>;
  }
  return (
    <p className="settings-page__hint">
      {tf("Anyone with the link can play {what}. Your server address stays hidden.", {
        what: trackCountLabel(kind, count),
      })}
    </p>
  );
}

function describeFileExpiry(shareFiles: boolean, expiresAt: string | number | null | undefined) {
  if (!shareFiles) return null;
  if (expiresAt) {
    return tf("File access ends {date}.", { date: formatDateTime(new Date(expiresAt)) });
  }
  return t("File access has no expiry.");
}

function describeCreated(
  kind: ShareKind,
  { shareFiles, expiresAt }: Pick<CreatedShareLink, "shareFiles" | "expiresAt">,
) {
  const files = describeFileExpiry(shareFiles, expiresAt);
  if (kind === "playlist")
    return [t("Updates daily."), files, t("Stop sharing in Profile → Shared links.")]
      .filter(Boolean)
      .join(" ");
  return files
    ? `${files} ${t("Stop file access in Profile → Shared links. The link keeps working.")}`
    : t("This link does not expire.");
}

function buildShareManifest(item: ShareItem | undefined) {
  if (!item) return null;
  let tracks: unknown[] = [];
  if (item.kind === "track") {
    tracks = [{ ...item, albumTitle: item.albumTitle || item.albumName }];
  } else if (Array.isArray(item.tracks)) {
    tracks = item.tracks;
  }
  return parseShareManifest({
    ...item,
    title: item.title || item.name || item.artistName,
    tracks,
  });
}

function ShareModalFooter({
  created,
  busy,
  listen,
  submitDisabled,
  onClose,
  onSendLink,
  onCreate,
}: {
  created: CreatedShareLink | null;
  busy: boolean;
  listen: boolean;
  submitDisabled: boolean;
  onClose: () => void;
  onSendLink: (url: string, message: string) => void;
  onCreate: () => void;
}) {
  if (created) {
    return (
      <>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {tc("share", "Done")}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            onSendLink(created.url, created.shareFiles ? t("Listen link copied") : t("Link copied"))
          }
        >
          {t("Share link")}
        </button>
      </>
    );
  }
  const idleLabel = listen ? t("Create link") : t("Share link");
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
        {t("Cancel")}
      </button>
      <button
        type="button"
        className="btn btn-primary"
        onClick={onCreate}
        disabled={submitDisabled}
      >
        {busy ? <DotLoader size="sm" label={t("Creating link")} /> : idleLabel}
      </button>
    </>
  );
}

function ShareFormFields({
  kind,
  hasAccount,
  hasManifest,
  availability,
  canListen,
  listen,
  allowDownload,
  expiresIn,
  busy,
  error,
  ids,
  onListenChange,
  onAllowDownloadChange,
  onExpiresChange,
}: {
  kind: ShareKind;
  hasAccount: boolean;
  hasManifest: boolean;
  availability: UseQueryResult<ShareAvailability>;
  canListen: boolean;
  listen: boolean;
  allowDownload: boolean;
  expiresIn: string;
  busy: boolean;
  error: unknown;
  ids: { listen: string; download: string; expires: string };
  onListenChange: (checked: boolean) => void;
  onAllowDownloadChange: (checked: boolean) => void;
  onExpiresChange: (value: string) => void;
}) {
  return (
    <div className="playlist-modal__fields">
      {!hasManifest ? (
        <p className="artist-error-text" role="alert">
          {MISSING_NAME_MESSAGES[kind]}
        </p>
      ) : null}
      <div className="share-modal__option">
        <label className="share-modal__label" htmlFor={ids.listen}>
          {t("Share my files")}
        </label>
        <PillToggle
          id={ids.listen}
          checked={listen && canListen}
          disabled={!canListen || busy}
          onChange={(event) => onListenChange(event.target.checked)}
          aria-label={t("Share my files")}
        />
        {hasAccount ? (
          <ListenHint
            kind={kind}
            availability={availability}
            onRetry={() => availability.refetch()}
          />
        ) : (
          <p className="settings-page__hint">{t("Sign in to share files or playlists.")}</p>
        )}
      </div>
      {listen && canListen ? (
        <>
          <div className="share-modal__option">
            <label className="share-modal__label" htmlFor={ids.download}>
              {t("Allow downloads")}
            </label>
            <PillToggle
              id={ids.download}
              checked={allowDownload}
              disabled={busy}
              onChange={(event) => onAllowDownloadChange(event.target.checked)}
              aria-label={t("Allow downloads")}
            />
            <p className="settings-page__hint">
              {kind === "track"
                ? t("Anyone with the link can download the original file.")
                : t("Anyone with the link can download the original files.")}
            </p>
          </div>
          <div className="share-modal__option">
            <label className="share-modal__label" htmlFor={ids.expires}>
              {t("Expires")}
            </label>
            <div className="artist-modal-field share-modal__select">
              <Select
                id={ids.expires}
                className="artist-modal-select"
                value={expiresIn}
                disabled={busy}
                onChange={onExpiresChange}
                options={EXPIRY_OPTIONS}
              />
            </div>
          </div>
        </>
      ) : null}
      {kind === "playlist" && hasAccount ? (
        <p className="settings-page__hint">
          {t("Playlist links update daily, so people who import them stay in sync.")}
        </p>
      ) : null}
      {error ? (
        <p className="artist-error-text" role="alert">
          {errorMessage(error, t("Could not create the link. Try again."))}
        </p>
      ) : null}
    </div>
  );
}

function canListenToShare(hasAccount: boolean, data: ShareAvailability | undefined) {
  return hasAccount && (data?.trackCount || 0) > 0 && data?.tunnelAvailable !== false;
}

function isShareSubmitDisabled({
  busy,
  hasManifest,
  hasAccount,
  kind,
  listen,
  canListen,
}: {
  busy: boolean;
  hasManifest: boolean;
  hasAccount: boolean;
  kind: ShareKind;
  listen: boolean;
  canListen: boolean;
}) {
  return busy || !hasManifest || (!hasAccount && kind === "playlist") || (listen && !canListen);
}

function useResetOnOpen<T>(open: boolean, value: T, onReset: () => void) {
  const [prev, setPrev] = useState({ open: false, value });
  if (prev.open !== open || prev.value !== value) {
    setPrev({ open, value });
    if (open) onReset();
  }
}

export function ShareModal({
  request,
  onClose,
}: {
  request: ShareRequest | null;
  onClose: () => void;
}) {
  const open = Boolean(request);
  const item = request?.item;
  const label = request?.label || "";
  const kind = item?.kind || "track";
  const { user } = useAuth();
  const hasAccount = user?.id != null && Number(user.id) > 0;
  const { showSuccess, showError } = useToast();
  const queryClient = useQueryClient();
  const [listen, setListen] = useState(false);
  const [allowDownload, setAllowDownload] = useState(false);
  const [expiresIn, setExpiresIn] = useState("7d");
  const [created, setCreated] = useState<CreatedShareLink | null>(null);
  const ids = { listen: useId(), download: useId(), expires: useId() };
  const refs = libraryRefs(item);
  const manifest = buildShareManifest(item);

  const availability = useQuery({
    queryKey: ["share-links", "availability", refs],
    queryFn: ({ signal }) =>
      parseResponse(shareLinksClient.availability.$get({ query: refs }, { init: { signal } })),
    enabled: open && hasAccount,
    staleTime: 0,
  });
  const canListen = canListenToShare(hasAccount, availability.data);

  const create = useMutation({
    mutationFn: async () => {
      if (!hasAccount) return parseResponse(shareLinksClient.plain.$post({ json: { manifest } }));
      return parseResponse(
        shareLinksClient.$post({
          json: {
            ...refs,
            manifest,
            shareFiles: listen && canListen,
            allowDownload: listen && canListen && allowDownload,
            expiresIn,
          },
        }),
      );
    },
    onSuccess: (data) => {
      setCreated(data.link);
      if (hasAccount) queryClient.invalidateQueries({ queryKey: queryKeys.shareLinks(user.id) });
    },
  });

  const { reset: resetCreate } = create;
  useResetOnOpen(open, request, () => {
    setListen(false);
    setAllowDownload(false);
    setExpiresIn("7d");
    setCreated(null);
  });
  useEffect(() => {
    if (!open) return;
    resetCreate();
  }, [open, request, resetCreate]);

  const sendLink = async (url: string, successMessage: string) => {
    try {
      const outcome = await shareLink(url, label);
      if (outcome === "copied") showSuccess(successMessage);
      if (outcome !== "cancelled") onClose();
    } catch {
      showError({
        message: t("Could not copy the link. Open it to copy the address."),
        action: { label: t("Open link"), onClick: () => window.open(url, "_blank", "noopener") },
        duration: 8000,
      });
    }
  };

  if (!open) return null;

  const busy = create.isPending;
  const submitDisabled = isShareSubmitDisabled({
    busy,
    hasManifest: Boolean(manifest),
    hasAccount,
    kind,
    listen,
    canListen,
  });

  return (
    <ModalShell
      open
      title={SHARE_TITLES[kind]}
      description={label}
      onClose={onClose}
      disableClose={busy}
      footer={
        <ShareModalFooter
          created={created}
          busy={busy}
          listen={listen}
          submitDisabled={submitDisabled}
          onClose={onClose}
          onSendLink={sendLink}
          onCreate={() => create.mutate()}
        />
      }
      className="playlist-modal--create share-modal"
    >
      {created ? (
        <div className="playlist-modal__fields">
          <input
            className="artist-input"
            value={created.url}
            readOnly
            aria-label={t("Listen link")}
            onFocus={(event) => event.target.select()}
          />
          <p className="settings-page__hint">{describeCreated(kind, created)}</p>
        </div>
      ) : (
        <ShareFormFields
          kind={kind}
          hasAccount={hasAccount}
          hasManifest={Boolean(manifest)}
          availability={availability}
          canListen={canListen}
          listen={listen}
          allowDownload={allowDownload}
          expiresIn={expiresIn}
          busy={busy}
          error={create.isError ? create.error : null}
          ids={ids}
          onListenChange={setListen}
          onAllowDownloadChange={setAllowDownload}
          onExpiresChange={setExpiresIn}
        />
      )}
    </ModalShell>
  );
}
