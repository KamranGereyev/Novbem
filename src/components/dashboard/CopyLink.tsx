"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

export function CopyLink({ url, label }: { url: string; label: string }) {
  const t = useTranslations("calendar");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={url}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt(label, url);
        }
      }}
      className="min-h-9 rounded-md border border-white/25 px-2.5 text-sm text-white hover:border-white"
    >
      {copied ? t("copied") : label}
    </button>
  );
}
