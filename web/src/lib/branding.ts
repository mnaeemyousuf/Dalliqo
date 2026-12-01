import { hexToRgbTriplet, readableOn, shadeHex } from '@recrm/shared';
import type { PublicBranding } from '@/api/platform';

const STYLE_ID = 'tenant-brand';
const DEFAULT_TITLE = 'Stateown — Real Estate CRM';
let defaultIcons: { el: HTMLLinkElement; href: string }[] | null = null;

/** CSS variables for one theme from a single brand colour (the Tailwind brand-* scale reads them). */
function vars(primary: string, dark: boolean): string {
  const tone = (amount: number) => hexToRgbTriplet(shadeHex(primary, amount))!;
  const rows = dark
    ? { 50: tone(-0.72), 100: tone(-0.6), 500: tone(0.2), 600: tone(0.32), 700: tone(0.52), ink: tone(0.52), on: hexToRgbTriplet(readableOn(shadeHex(primary, 0.32)))! }
    : { 50: tone(0.92), 100: tone(0.84), 500: tone(0.15), 600: hexToRgbTriplet(primary)!, 700: tone(-0.18), ink: tone(-0.18), on: hexToRgbTriplet(readableOn(primary))! };
  return `--brand-50:${rows[50]};--brand-100:${rows[100]};--brand-500:${rows[500]};--brand-600:${rows[600]};--brand-700:${rows[700]};--brand-ink:${rows.ink};--on-brand:${rows.on};`;
}

/**
 * Applies a tenant's white-label branding at run time: brand colours (light and dark), accent,
 * tab title and favicon. Passing null restores the Stateown defaults (sign-out, non-white-label plan).
 */
export function applyBranding(b: PublicBranding | null | undefined): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  const primary = b?.primaryColor && hexToRgbTriplet(b.primaryColor) ? b.primaryColor : null;
  const accent = b?.accentColor ? hexToRgbTriplet(b.accentColor) : null;
  if (primary || accent) {
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    const a = accent ? `--accent:${accent};` : '';
    // Same specificity as brand.css, injected later, so it wins in both themes.
    style.textContent = `:root{${primary ? vars(primary, false) : ''}${a}}.dark{${primary ? vars(primary, true) : ''}${a}}`;
  } else {
    style?.remove();
  }

  const custom = !!(b && (b.logoUrl || b.primaryColor || b.hidePoweredBy));
  document.title = custom && b?.name ? b.name : DEFAULT_TITLE;

  const icons = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
  defaultIcons ??= icons.map((el) => ({ el, href: el.getAttribute('href') ?? '' }));
  for (const { el, href } of defaultIcons) el.setAttribute('href', b?.faviconUrl ? b.faviconUrl : href);
}
