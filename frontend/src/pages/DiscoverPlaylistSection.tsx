import { Link } from "react-router";
import { DiscoverRail } from "../components/DiscoverRail";
import PlaylistCard from "../components/PlaylistCard";
import { browsePlaylistPath } from "../navigation/playlistPaths.ts";
import { resolveAuthenticatedApiAssetUrl } from "../utils/api/core.ts";
import { t, tf } from "../i18n/index.ts";
import type { BrowseProvider } from "../../../lib/browsePlaylists.ts";
import { usePlaylistClaims } from "./usePlaylistShelf";
import { friendPath } from "../../../lib/profilePaths.ts";

export interface BrowseShelfPlaylist {
  provider: BrowseProvider;
  id: string;
  name: string;
  artworkUrl: string | null;
  trackCount: number;
  curator: string | null;
}

export function CuratorLink({ curator }: { curator: string }) {
  return (
    <Link className="playlist-card__curator" to={friendPath(curator.replace(/^@/, ""))}>
      {curator}
    </Link>
  );
}

// The shared formatTrackTotal helper lives in a read-only module and returns an
// English count; the Discover shelves translate it here.
const discoverTrackTotal = (count: number) =>
  count === 1 ? t("1 track") : tf("{count} tracks", { count });

export const browsePlaylistMeta = (playlist: BrowseShelfPlaylist) =>
  playlist.provider === "community" && playlist.curator ? (
    <>
      <CuratorLink curator={playlist.curator} /> · {discoverTrackTotal(playlist.trackCount)}
    </>
  ) : (
    discoverTrackTotal(playlist.trackCount)
  );

export function DiscoverPlaylistSection({
  title,
  playlists = [],
  viewAllTo,
}: {
  title: string;
  playlists?: BrowseShelfPlaylist[];
  viewAllTo?: string;
}) {
  const claimOf = usePlaylistClaims();
  if (playlists.length === 0) return null;
  return (
    <DiscoverRail title={title} viewAllTo={viewAllTo}>
      <div className="discover-playlist-cards">
        {playlists.map((playlist) => {
          const artworkUrl = resolveAuthenticatedApiAssetUrl(playlist.artworkUrl) || null;
          return (
            <PlaylistCard
              key={`${playlist.provider}:${playlist.id}`}
              to={browsePlaylistPath(playlist.provider, playlist.id)}
              state={{
                seed: {
                  name: playlist.name,
                  artworkUrl: playlist.artworkUrl,
                  trackCount: playlist.trackCount,
                },
              }}
              name={playlist.name}
              artworkUrl={artworkUrl}
              meta={browsePlaylistMeta(playlist)}
              claim={claimOf(playlist)}
            />
          );
        })}
      </div>
    </DiscoverRail>
  );
}
