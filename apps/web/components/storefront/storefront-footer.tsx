/**
 * Storefront footer: the merchant's copyright and a quiet "Ordering by Foodo"
 * mark. The store is the brand here; Foodo signs off underneath.
 */
export function StorefrontFooter({ restaurantName }: { restaurantName: string }) {
  return (
    <footer className="mt-12 flex flex-col items-center gap-1.5 pb-8 text-center">
      <p className="px-4 text-[12px] text-ink-400">
        © {new Date().getFullYear()} {restaurantName}
      </p>
      <a
        href="https://foodo.ng"
        target="_blank"
        rel="noopener"
        className="text-[12px] font-medium text-ink-400 hover:text-ink-600"
      >
        Ordering by <span className="font-semibold text-ink-600">Foodo</span>
      </a>
    </footer>
  );
}
