import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { ConfirmModal } from "../../components/ConfirmModal";
import { RotateCcw } from "../../components/icons";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { queryClient, queryKeys } from "../../queryClient.ts";
import { playlistJobsClient } from "../../utils/api/clients/playlistJobs.ts";
import type { RetryAllStatus } from "../../../../lib/activity.ts";
import { t, tf } from "../../i18n/index.ts";

export default function ActivityRetryAll({
  status,
  count,
}: {
  status: RetryAllStatus;
  count: number;
}) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [confirming, setConfirming] = useState(false);
  const retryAll = useMutation({
    mutationFn: () => parseResponse(playlistJobsClient.jobs.retry.$post({ query: { status } })),
    onSuccess: ({ retried, skipped }) => {
      const queued =
        retried === 1
          ? tf("{count} download queued again", { count: retried })
          : tf("{count} downloads queued again", { count: retried });
      showSuccess(
        skipped > 0 ? tf("{queued}, {skipped} could not be retried", { queued, skipped }) : queued,
      );
    },
    onError: () => showError(t("Failed to retry downloads.")),
    onSettled: () => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.activityRequests(user?.id) });
    },
  });

  return (
    <div className="activity-toolbar__group activity-toolbar__group--end">
      <button
        type="button"
        className="btn btn-secondary activity-toolbar__action"
        onClick={() => setConfirming(true)}
      >
        <RotateCcw aria-hidden="true" />
        <span>{t("Retry all")}</span>
      </button>
      <ConfirmModal
        open={confirming}
        title={tf("Retry all {status} downloads?", { status: t(status) })}
        body={
          count === 1
            ? t("1 download will be queued again.")
            : tf("{count} downloads will be queued again.", { count })
        }
        confirmLabel={t("Retry all")}
        cancelLabel={t("Keep")}
        tone="primary"
        busyLabel={t("Retrying")}
        busy={retryAll.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => retryAll.mutate()}
      />
    </div>
  );
}
