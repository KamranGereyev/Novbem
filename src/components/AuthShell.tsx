import { BRAND } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { LocaleSwitch } from "./LocaleSwitch";

export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="min-h-dvh">
      <div className="bg-ink text-white">
        <div className="mx-auto flex max-w-md items-center justify-between px-5 py-4">
          <Link href="/" className="h-display text-lg">
            {BRAND.name}
          </Link>
          <LocaleSwitch tone="dark" />
        </div>
        <div className="pole" aria-hidden />
      </div>
      <div className="mx-auto max-w-md px-5 py-10">
        <h1 className="h-display text-2xl">{title}</h1>
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mb-4 rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">
      {message}
    </p>
  );
}

export function FormNotice({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="status" className="mb-4 rounded-lg bg-teal-soft px-3 py-2 text-sm text-teal">
      {message}
    </p>
  );
}
