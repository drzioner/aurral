import { useCallback, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { useStaticPlaylists } from "./useStaticPlaylists";
import { downloadTrackToLibrary } from "../utils/api/endpoints/library.ts";
import { parseResponse } from "hono/client";
import { staticPlaylistsClient } from "../utils/api/clients/staticPlaylists.ts";
import { getApiErrorMessage } from "../utils/api/errors.ts";
import {
  reserveUniquePlaylistName,
  normalizePlaylistTrackEntry,
} from "../utils/staticPlaylists.ts";
import { t, tf } from "../i18n/index.ts";

type SaveTrack = {
  id: string;
  artistName: string;
  trackName: string;
  libraryTrackId?: string | number | null;
  libraryAlbumId?: string | number | null;
};
type PlaylistSaveTarget =
  | { mode: "new"; name?: string | null }
  | { mode?: "existing"; playlistId: string };

export function useTrackSaveActions() {
  const { hasPermission } = useAuth();
  const { showSuccess, showError } = useToast();
  const {
    staticPlaylists,
    setStaticPlaylists,
    playlistsLoading,
    playlistsError,
    setPlaylistsError,
    loadStaticPlaylists,
  } = useStaticPlaylists();
  const [playlistSavingKey, setPlaylistSavingKey] = useState("");
  const [libraryTrackSavingKey, setLibraryTrackSavingKey] = useState("");
  const [bulkActionLoading, setBulkActionLoading] = useState(false);

  const getDefaultPlaylistName = useCallback(
    (track: Pick<SaveTrack, "artistName"> | undefined) =>
      reserveUniquePlaylistName(
        staticPlaylists,
        tf("{name} Picks", { name: track?.artistName || t("Artist") }),
      ),
    [staticPlaylists],
  );

  const saveToPlaylist = useCallback(
    async (tracks: SaveTrack[], target: PlaylistSaveTarget) => {
      const payloads = tracks
        .map(normalizePlaylistTrackEntry)
        .filter((payload) => payload !== null);
      if (payloads.length === 0) {
        showError(t("No valid tracks to add"));
        return;
      }
      setPlaylistsError("");
      try {
        let name;
        if (target.mode === "new") {
          const requested = String(target.name || "").trim() || getDefaultPlaylistName(payloads[0]);
          await parseResponse(
            staticPlaylistsClient["static-playlists"].$post({
              json: { name: requested, tracks: payloads },
            }),
          );
          name = requested;
        } else {
          await parseResponse(
            staticPlaylistsClient["static-playlists"][":playlistId"].tracks.$post({
              param: { playlistId: encodeURIComponent(target.playlistId) },
              json: { tracks: payloads },
            }),
          );
          name =
            staticPlaylists.find((entry) => entry.id === target.playlistId)?.name || t("playlist");
        }
        const [only] = payloads;
        showSuccess(
          payloads.length === 1 && only
            ? tf("Added {track} to {playlist}", { track: only.trackName, playlist: name })
            : tf("Added {count} tracks to {playlist}", {
                count: payloads.length,
                playlist: name,
              }),
        );
        const nextPlaylists = await loadStaticPlaylists();
        if (nextPlaylists) setStaticPlaylists(nextPlaylists);
      } catch (error) {
        const message = getApiErrorMessage(
          error,
          t("Couldn't add to the playlist. Nothing was added."),
        );
        setPlaylistsError(message);
        showError(message);
      }
    },
    [
      getDefaultPlaylistName,
      loadStaticPlaylists,
      setPlaylistsError,
      setStaticPlaylists,
      staticPlaylists,
      showError,
      showSuccess,
    ],
  );

  const handleAddTrackToPlaylist = useCallback(
    async (track: SaveTrack, target: PlaylistSaveTarget) => {
      setPlaylistSavingKey(String(track.id));
      try {
        await saveToPlaylist([track], target);
      } finally {
        setPlaylistSavingKey("");
      }
    },
    [saveToPlaylist],
  );

  const handleBulkAddToPlaylist = useCallback(
    async (tracks: SaveTrack[], target: PlaylistSaveTarget) => {
      setBulkActionLoading(true);
      try {
        await saveToPlaylist(tracks, target);
      } finally {
        setBulkActionLoading(false);
      }
    },
    [saveToPlaylist],
  );

  const handleAddTrackToLibrary = useCallback(
    async (track: SaveTrack) => {
      if (libraryTrackSavingKey) return;
      const payload = normalizePlaylistTrackEntry(track);
      if (!payload) {
        showError(t("Track details are incomplete"));
        return;
      }
      setLibraryTrackSavingKey(String(track.id));
      try {
        const result = await downloadTrackToLibrary(payload);
        showSuccess(
          result.alreadyOwned
            ? tf("{name} is already in your library", { name: payload.trackName })
            : tf("Queued {name} for your library", { name: payload.trackName }),
        );
      } catch (error) {
        showError(getApiErrorMessage(error, t("Couldn't add the track to your library")));
      } finally {
        setLibraryTrackSavingKey("");
      }
    },
    [libraryTrackSavingKey, showError, showSuccess],
  );

  const handleBulkAddToLibrary = useCallback(
    async (tracks: SaveTrack[]) => {
      const payloads = tracks
        .map(normalizePlaylistTrackEntry)
        .filter((payload) => payload !== null);
      if (payloads.length === 0) return;
      setBulkActionLoading(true);
      let queued = 0;
      let owned = 0;
      let failed = 0;
      for (const payload of payloads) {
        try {
          const result = await downloadTrackToLibrary(payload);
          if (result.alreadyOwned) owned += 1;
          else queued += 1;
        } catch {
          failed += 1;
        }
      }
      setBulkActionLoading(false);
      const parts = [];
      if (queued)
        parts.push(
          tf(
            queued === 1
              ? "Queued {count} track for your library"
              : "Queued {count} tracks for your library",
            {
              count: queued,
            },
          ),
        );
      if (owned) parts.push(tf("{count} already in your library", { count: owned }));
      if (failed) {
        const summary = tf(
          failed === 1 ? "{count} track couldn't be added" : "{count} tracks couldn't be added",
          { count: failed },
        );
        showError(
          summary + (parts.length ? " " + tf("{parts}.", { parts: parts.join(". ") }) : ""),
        );
      } else {
        showSuccess(tf("{parts}.", { parts: parts.join(". ") }));
      }
    },
    [showError, showSuccess],
  );

  const canUsePlaylists = hasPermission("accessPlaylists");
  const canAddToLibrary = hasPermission("addAlbum");
  return {
    playlists: staticPlaylists,
    playlistsLoading,
    playlistMenuError: playlistsError,
    playlistSavingKey,
    getDefaultPlaylistName,
    onLoadPlaylists: loadStaticPlaylists,
    onAddTrackToPlaylist: canUsePlaylists ? handleAddTrackToPlaylist : undefined,
    allowBulkEdit: canUsePlaylists || canAddToLibrary,
    onBulkAddToPlaylist: canUsePlaylists ? handleBulkAddToPlaylist : undefined,
    bulkAddLabel: t("Add to playlist"),
    onBulkAddToLibrary: canAddToLibrary ? handleBulkAddToLibrary : undefined,
    bulkActionLoading,
    onAddTrackToLibrary: canAddToLibrary ? handleAddTrackToLibrary : undefined,
    libraryTrackSavingKey,
  };
}
