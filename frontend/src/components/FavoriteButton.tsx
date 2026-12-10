import { Heart } from "./icons";
import TooltipButton from "./TooltipButton";
import { t, tf } from "../i18n/index.ts";

export function FavoriteButton({
  active,
  pending,
  label,
  onClick,
  className = "",
}: {
  active: boolean;
  pending: boolean;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <TooltipButton
      className={"native-library-favorite " + className + (active ? " is-active" : "")}
      onClick={onClick}
      disabled={pending}
      label={active ? t("Remove from favorites") : t("Add to favorites")}
      aria-label={
        active
          ? tf("Remove {name} from favorites", { name: label })
          : tf("Add {name} to favorites", { name: label })
      }
      aria-pressed={active}
    >
      <Heart aria-hidden="true" fill={active ? "currentColor" : "none"} />
    </TooltipButton>
  );
}
