"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

export function CancelButton({ token }: { token: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    const r = await fetch(`/api/manage/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setError(t.has(`errors.${d.error}`) ? t(`errors.${d.error}`) : t("errors.generic"));
      setBusy(false);
      return;
    }
    router.refresh();
  }

  if (!confirming)
    return (
      <button type="button" className="btn-danger w-full" onClick={() => setConfirming(true)}>
        {t("manage.cancel")}
      </button>
    );
  return (
    <div className="rounded-lg border border-rust/40 p-3">
      <p className="mb-3 font-medium">{t("manage.cancelConfirm")}</p>
      {error && <p role="alert" className="mb-3 text-sm text-rust">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-danger flex-1" disabled={busy} onClick={cancel}>
          {t("common.yes")}
        </button>
        <button type="button" className="btn-ghost flex-1" onClick={() => setConfirming(false)}>
          {t("common.no")}
        </button>
      </div>
    </div>
  );
}
