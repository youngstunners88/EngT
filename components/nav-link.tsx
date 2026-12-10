"use client"

/**
 * Link between the game's pages. Normal build: Next's client-side Link. Static (itch) build: a plain anchor, because the
 * export is served from a CDN sub-folder where the client router's absolute payload fetches would 404.
 */
import Link from "next/link"
import type { ComponentProps } from "react"
import { IS_STATIC } from "@/lib/static-build"

export function NavLink({ href, ...rest }: { href: string } & Omit<ComponentProps<"a">, "href">) {
  // eslint-disable-next-line @next/next/no-html-link-for-pages
  if (IS_STATIC) return <a href={href} {...rest} />
  return <Link href={href} {...rest} />
}
