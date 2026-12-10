import { LocaleSwitch } from "@/components/LocaleSwitch";
import { formatPhone } from "@/lib/phone";

export function SalonHeader({ name, address, phone }: { name: string; address?: string | null; phone?: string | null }) {
  return (
    <header className="bg-ink text-white">
      <div className="mx-auto max-w-lg px-5 pb-7 pt-4">
        <div className="flex justify-end">
          <LocaleSwitch tone="dark" />
        </div>
        <h1 className="h-display mt-4 text-[32px] leading-[1.05] break-words">{name}</h1>
        {(address || phone) && (
          <p className="mt-3 text-[15px] text-white/75">
            {address}
            {address && phone && <br />}
            {phone && (
              <a href={`tel:${phone}`} className="underline-offset-4 hover:underline">
                {formatPhone(phone)}
              </a>
            )}
          </p>
        )}
      </div>
      <div className="pole" aria-hidden />
    </header>
  );
}
