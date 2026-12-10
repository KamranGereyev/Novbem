import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AuthShell, FormError } from "@/components/AuthShell";
import { loginAction } from "@/actions/auth";
import { errorKey } from "@/lib/errors";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { error } = await searchParams;
  const t = await getTranslations();
  const own: Record<string, string> = { invalid: t("auth.invalid"), noSalon: t("auth.noSalon") };
  const message = error ? (own[error] ?? t(errorKey(error)!)) : null;
  return (
    <AuthShell title={t("auth.loginTitle")}>
      <FormError message={message} />
      <form action={loginAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">
            {t("auth.email")}
          </label>
          <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        </div>
        <div>
          <label className="label" htmlFor="password">
            {t("auth.password")}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="field"
          />
        </div>
        <button className="btn-primary w-full">{t("auth.login")}</button>
      </form>
      <p className="mt-6 text-sm text-mute">
        {t("auth.noAccount")}{" "}
        <Link href="/register" className="font-medium text-ink underline underline-offset-4">
          {t("auth.register")}
        </Link>
      </p>
    </AuthShell>
  );
}
