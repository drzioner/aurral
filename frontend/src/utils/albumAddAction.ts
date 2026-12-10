import { isUnreleased } from "../../../lib/releaseDate.ts";
import { Download } from "../components/icons";
import { formatCalendarDate } from "./dateTime.ts";
import { t, tf } from "../i18n/index.ts";

type ReleaseLibraryInfo = {
  trackCount?: number | null;
  managed?: boolean;
  monitored?: boolean | null;
  trackFileCount?: number | null;
  percentOfTracks?: number | null;
};

type AlbumRequestResult = {
  status?: string;
  queued?: boolean;
  triggeredSearch?: boolean;
  albumStatus?: { status?: string } | null;
  album?: { releaseDate?: string | null } | null;
};

export const buildAlbumAddAction = (releaseDate?: string | null) => ({
  label: isUnreleased(releaseDate) ? t("Download when it's out") : t("Download album"),
  icon: Download,
});

export const getAlbumAddAction = ({ releaseDate }: { releaseDate?: string | null } = {}) =>
  buildAlbumAddAction(releaseDate);

export const isAlbumCompleteInLibrary = ({
  status = "",
  hasFiles = false,
  percentOfTracks = 0,
  sizeOnDisk = 0,
  trackFileCount = 0,
}: {
  status?: string | null;
  hasFiles?: boolean;
  percentOfTracks?: number;
  sizeOnDisk?: number;
  trackFileCount?: number;
} = {}) =>
  hasFiles ||
  status === "available" ||
  status === "added" ||
  Number(percentOfTracks) >= 100 ||
  Number(sizeOnDisk) > 0 ||
  Number(trackFileCount) > 0;

export const countReleaseTracks = <T extends ReleaseLibraryInfo>(
  libraryInfo: T | null | undefined,
  releaseTrackCount: number,
) => {
  const trackCount = Number(libraryInfo?.trackCount || 0);
  if (!libraryInfo?.managed || libraryInfo.monitored !== false || releaseTrackCount <= trackCount) {
    return libraryInfo;
  }
  return {
    ...libraryInfo,
    trackCount: releaseTrackCount,
    percentOfTracks: (Number(libraryInfo.trackFileCount || 0) / releaseTrackCount) * 100,
  };
};

const describeUnreleasedAlbumMessage = (
  title: string | null | undefined,
  rawReleaseDate: string | null | undefined,
) => {
  const releaseDate = formatCalendarDate(rawReleaseDate);
  const name = title ?? "";
  return releaseDate
    ? tf("{title} comes out {date}. Aurral will download it then.", {
        title: name,
        date: releaseDate,
      })
    : tf("{title} isn't out yet. Aurral will download it when it comes out.", { title: name });
};

export const describeAlbumRequestResult = (
  result: AlbumRequestResult | null | undefined,
  title: string | null | undefined,
) => {
  const name = title ?? "";
  if (!result) return { kind: "success", message: tf("Added {name} to your library", { name }) };
  const status = result.status;
  const albumStatus = result.albumStatus?.status;
  if (status === "blocked" || albumStatus === "blocked") {
    return {
      kind: "info",
      message: tf(
        "{title} is in your library, but nothing is downloading. Open the album to see why.",
        { title: name },
      ),
    };
  }
  if (albumStatus === "unreleased") {
    return {
      kind: "success",
      message: describeUnreleasedAlbumMessage(title, result.album?.releaseDate),
    };
  }
  if (result.queued || status === "queued") {
    return { kind: "success", message: tf("Downloading {name}", { name }) };
  }
  if (result.triggeredSearch || status === "searching") {
    return { kind: "success", message: tf("Searching for {name}", { name }) };
  }
  return { kind: "success", message: tf("Added {name} to your library", { name }) };
};
