import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);
const ALL_LOCALES = ["az", "ru"];

export default function middleware(req: NextRequest) {
  // A language that is switched off (see ENABLED_LOCALES) sends old links to the default language.
  const [, first, ...rest] = req.nextUrl.pathname.split("/");
  if (ALL_LOCALES.includes(first) && !(routing.locales as readonly string[]).includes(first)) {
    const url = req.nextUrl.clone();
    url.pathname = `/${routing.defaultLocale}${rest.length ? `/${rest.join("/")}` : ""}`;
    return NextResponse.redirect(url);
  }
  return intl(req);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
