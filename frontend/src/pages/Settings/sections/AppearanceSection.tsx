import { useState } from "react";
import PillToggle from "../../../components/PillToggle";
import {
  getSidebarStageBackdropEnabled,
  resolveSidebarStageBackdropVariant,
  setSidebarStageBackdropEnabled,
} from "../../../components/SidebarStageBackdrop";
import { useAuth } from "../../../contexts/AuthContext";
import { setArtistVideos, useArtistVideos } from "../../ArtistDetails/artistVideosSetting.ts";
import { useToast } from "../../../contexts/ToastContext";
import { getLanguage, t, writeStoredLanguage } from "../../../i18n/index.ts";
import { ThemeSettings } from "../components/ThemeSettings";
import { SettingsGroup, SettingsPage, SettingsRow } from "../SettingsLayout";

export function AppearanceSection() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [sidebarArt, setSidebarArt] = useState(() => getSidebarStageBackdropEnabled(user?.id));
  const artistVideos = useArtistVideos();

  return (
    <SettingsPage title="Appearance">
      <ThemeSettings showSuccess={showSuccess} showError={showError} />
      <SettingsGroup title="Language">
        <SettingsRow
          label={t("Spanish interface")}
          help={t("Show the interface in Spanish. The page reloads to apply the change.")}
          htmlFor="appearance-spanish"
        >
          <PillToggle
            id="appearance-spanish"
            checked={getLanguage() === "es"}
            aria-label={t("Spanish interface")}
            onChange={(event) => {
              writeStoredLanguage(event.target.checked ? "es" : "en");
              window.location.reload();
            }}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="Artist pages">
        <SettingsRow
          label={t("YouTube videos")}
          help={t("Music videos for an artist's popular tracks.")}
          htmlFor="appearance-artist-videos"
        >
          <PillToggle
            id="appearance-artist-videos"
            checked={artistVideos}
            aria-label={t("YouTube videos")}
            onChange={(event) => setArtistVideos(user?.id, event.target.checked)}
          />
        </SettingsRow>
      </SettingsGroup>
      {resolveSidebarStageBackdropVariant() ? (
        <SettingsGroup title="Sidebar">
          <SettingsRow label={t("Environment art")} htmlFor="appearance-sidebar-art">
            <PillToggle
              id="appearance-sidebar-art"
              checked={sidebarArt}
              aria-label={t("Environment art")}
              onChange={(event) =>
                setSidebarArt(setSidebarStageBackdropEnabled(user?.id, event.target.checked))
              }
            />
          </SettingsRow>
        </SettingsGroup>
      ) : null}
    </SettingsPage>
  );
}
