import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { Check, Copy, Eye, EyeOff, RefreshCw } from "../../../components/icons";
import { ConfirmModal } from "../../../components/ConfirmModal";
import { DotLoader } from "../../../components/DotLoader";
import TooltipButton from "../../../components/TooltipButton";
import { useToast } from "../../../contexts/ToastContext";
import { copyText } from "../../../utils/shareLink.ts";
import { SettingsNote, SettingsRow } from "../SettingsLayout";
import { t } from "../../../i18n/index.ts";

type ApiKeyState = { apiKey: string; managedByEnv?: boolean };

const API_KEY_ENV_VAR = "AURRAL_API_KEY";

export function ApiKeyRow({
  queryKey,
  load,
  rotate,
  help,
}: {
  queryKey: QueryKey;
  load: (signal: AbortSignal) => Promise<ApiKeyState>;
  rotate: () => Promise<{ apiKey: string }>;
  help: ReactNode;
}) {
  const { showSuccess, showError } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey, queryFn: ({ signal }) => load(signal) });
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const rotation = useMutation({
    mutationFn: rotate,
    onSuccess: ({ apiKey }) => {
      queryClient.setQueryData<ApiKeyState>(queryKey, (prev) => ({ ...prev, apiKey }));
      setConfirming(false);
      showSuccess(t("API key rotated"));
    },
    onError: () => showError(t("Failed to rotate API key")),
  });
  const apiKey = query.data?.apiKey;
  const managedByEnv = query.data?.managedByEnv === true;

  const copy = async () => {
    if (!apiKey) return;
    if (!(await copyText(apiKey))) {
      showError(t("Could not copy the API key. Reveal it and copy manually."));
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  let control: ReactNode;
  if (query.isPending) {
    control = (
      <p className="settings-loading">
        <DotLoader size="sm" label={null} /> {t("Loading…")}
      </p>
    );
  } else if (apiKey) {
    control = (
      <>
        <code className="settings-code">{revealed ? apiKey : "•".repeat(apiKey.length)}</code>
        <TooltipButton
          label={revealed ? t("Hide API key") : t("Show API key")}
          className="btn btn-ghost btn-icon btn-sm"
          onClick={() => setRevealed((value) => !value)}
        >
          {revealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </TooltipButton>
        <TooltipButton
          label={copied ? t("Copied") : t("Copy API key")}
          className="btn btn-ghost btn-icon btn-sm"
          onClick={copy}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </TooltipButton>
        {managedByEnv ? null : (
          <TooltipButton
            label={t("Rotate API key")}
            className="btn btn-ghost btn-icon btn-sm"
            onClick={() => setConfirming(true)}
          >
            <RefreshCw aria-hidden="true" />
          </TooltipButton>
        )}
        <ConfirmModal
          open={confirming}
          title={t("Rotate API key?")}
          body={t("Apps using the current key stop working.")}
          confirmLabel={t("Rotate")}
          cancelLabel={t("Cancel")}
          busyLabel={t("Rotating…")}
          busy={rotation.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => rotation.mutate()}
        />
      </>
    );
  } else {
    control = <SettingsNote tone="error">{t("Couldn't load the API key.")}</SettingsNote>;
  }

  return (
    <SettingsRow
      label={t("API key")}
      help={
        <>
          {help}{" "}
          {managedByEnv ? (
            <>
              {t("Set by the")} <code>{API_KEY_ENV_VAR}</code> {t("environment variable.")}
            </>
          ) : (
            t("Keep it private.")
          )}
        </>
      }
      stack
    >
      {control}
    </SettingsRow>
  );
}
