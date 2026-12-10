"use client";
import { Link, usePathname } from "@/i18n/navigation";

export function DashNav({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="mx-auto max-w-6xl overflow-x-auto px-2">
      <ul className="flex gap-1">
        {items.map((it) => {
          const active = it.href === "/dashboard" ? pathname === "/dashboard" || pathname.startsWith("/dashboard/bookings") : pathname.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`block whitespace-nowrap border-b-[3px] px-3 py-2.5 text-[15px] ${active ? "border-brass text-white" : "border-transparent text-white/65 hover:text-white"}`}
              >
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
