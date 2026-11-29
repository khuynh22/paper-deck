"use client";

import Link from "next/link";
import { useRef } from "react";

export function ClearDiscoveryFilters({ href }: { href: string }) {
  const link = useRef<HTMLAnchorElement>(null);

  function clearFields() {
    const form = link.current?.closest("form");
    if (!form) return;

    for (const name of ["topic", "venue", "from", "to"]) {
      const input = form.elements.namedItem(name);
      if (input instanceof HTMLInputElement) input.defaultValue = "";
    }
    form.reset();
  }

  return (
    <Link ref={link} href={href} onNavigate={clearFields} className="text-muted-foreground underline">
      Clear filters
    </Link>
  );
}
