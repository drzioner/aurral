import { DiscoverPlaylistSection } from "../DiscoverPlaylistSection";
import { useMadeForYou } from "../usePlaylistShelf";
import { t } from "../../i18n/index.ts";

export function LibraryHomeMixes() {
  const { data } = useMadeForYou();
  return <DiscoverPlaylistSection title={t("Your mixes")} playlists={data?.mixes} />;
}
