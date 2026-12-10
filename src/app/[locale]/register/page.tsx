import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AuthShell, FormError } from "@/components/AuthShell";
import { registerAction } from "@/actions/auth";
import { errorKey } from "@/lib/errors";

export default async function RegisterPage({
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
  const own: Record<string, string> = { emailTaken: t("auth.emailTaken"), weakPassword: t("auth.weakPassword") };
  const message = error ? (own[error] ?? t(errorKey(error)!)) : null;
  return (
    <AuthShell title={t("auth.registerTitle")}>
      <FormError message={message} />
      <form action={registerAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="salonName">
            {t("auth.salonName")}
          </label>
          <input id="salonName" name="salonName" required maxLength={80} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="name">
            {t("auth.yourName")}
          </label>
          <input id="name" name="name" required maxLength={80} autoComplete="name" className="field" />
        </div>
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
            minLength={8}
            autoComplete="new-password"
            required
            className="field"
          />
          <p className="mt-1 text-sm text-mute">{t("auth.passwordHint")}</p>
        </div>
        <button className="btn-primary w-full">{t("auth.register")}</button>
      </form>
      <p className="mt-6 text-sm text-mute">
        {t("auth.haveAccount")}{" "}
        <Link href="/login" className="font-medium text-ink underline underline-offset-4">
          {t("auth.login")}
        </Link>
      </p>
    </AuthShell>
  );
}
