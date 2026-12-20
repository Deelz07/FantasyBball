import Link from "next/link";

const LINKS = [
  { href: "/", id: "week", label: "Week" },
  { href: "/trades", id: "trades", label: "Trades" },
] as const;

export function SiteNav({ current }: { current: (typeof LINKS)[number]["id"] }) {
  return (
    <nav className="site-nav" aria-label="Sections">
      {LINKS.map((link) => (
        <Link
          key={link.id}
          href={link.href}
          aria-current={link.id === current ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
