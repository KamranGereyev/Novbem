import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getDb } from "@/db";
import { getPublicSalon } from "@/lib/public";
import { SalonHeader } from "@/components/booking/SalonHeader";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { BRAND } from "@/config/brand";

type Params = Promise<{ locale: "az" | "ru"; slug: string }>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const data = await getPublicSalon(getDb(), slug, locale);
  return { title: data?.salon.name ?? BRAND.name };
}

export default async function SalonBookingPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const data = await getPublicSalon(getDb(), slug, locale);
  if (!data) notFound();
  const t = await getTranslations("booking");
  return (
    <main className="min-h-dvh pb-16">
      <SalonHeader name={data.salon.name} address={data.salon.address} phone={data.salon.phone} />
      <div className="mx-auto max-w-lg px-4 pt-5">
        {data.salon.acceptsBookings ? (
          <BookingFlow mode="book" salon={data.salon} services={data.services} masters={data.masters} />
        ) : (
          <p className="panel px-4 py-6 text-mute">{t("closed")}</p>
        )}
        <p className="mt-10 text-center text-xs text-mute">{BRAND.name}</p>
      </div>
    </main>
  );
}
