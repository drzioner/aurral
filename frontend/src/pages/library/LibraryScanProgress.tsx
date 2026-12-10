import TooltipButton from "../../components/TooltipButton";
import { useOptionalAuth } from "../../contexts/AuthContext";
import { userToggle } from "../../hooks/userToggle.ts";
import { t, tf } from "../../i18n/index.ts";
import type { LibraryScanStatus } from "./libraryShared.tsx";

const barOnlyToggle = userToggle("library-scan-bar-only", false);

const count = (value: number) => value.toLocaleString();

function describe(status: LibraryScanStatus | null, subject: string | undefined) {
  const progress = status?.progress;
  if (!progress) {
    if (status?.status === "queued")
      return subject ? tf("Waiting to rescan {subject}", { subject }) : t("Waiting to scan");
    return subject ? tf("Rescanning {subject}", { subject }) : t("Starting scan");
  }
  const { stage, done, total } = progress;
  if (stage === "counting")
    return total
      ? tf("Counting files: {done} of {total} folders", { done: count(done), total: count(total) })
      : t("Counting files");
  if (stage === "files") {
    const action = subject ? tf("Rescanning {subject}", { subject }) : t("Scanning files");
    return total
      ? tf("{action}: {done} of {total}", { action, done: count(done), total: count(total) })
      : action;
  }
  return t("Finishing up");
}

function resolveScanProgress(status: LibraryScanStatus | null, subject: string | undefined) {
  const { done = 0, total = 0 } = status?.progress ?? {};
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const label = describe(status, subject) + (total ? ` (${percent}%)` : "");
  return { percent, label };
}

export function LibraryScanProgress({
  status,
  subject,
}: {
  status: LibraryScanStatus | null;
  subject?: string;
}) {
  const { percent, label } = resolveScanProgress(status, subject);
  const userId = useOptionalAuth()?.user?.id;
  const barOnly = barOnlyToggle.use();
  const action = barOnly ? t("Show scan details") : t("Show only the bar");
  return (
    <TooltipButton
      className={`native-library-scan${barOnly ? " is-bar-only" : ""}`}
      label={barOnly ? label : action}
      aria-label={`${label}. ${action}`}
      onClick={() => barOnlyToggle.set(userId, !barOnly)}
    >
      {barOnly ? null : <span>{label}</span>}
      <span className="native-library-scan__bar" aria-hidden="true">
        <span className="native-library-scan__fill" style={{ width: `${percent}%` }} />
      </span>
    </TooltipButton>
  );
}
