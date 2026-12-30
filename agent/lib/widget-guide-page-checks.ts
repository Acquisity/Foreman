import { GUIDE_CORRECTIONS } from "./widget-guide-correction-data.js";
import type { GuideCorrection } from "./widget-guide-correction-type.js";
import {
  COLD_EMAIL_TAB_MENTION,
  COLD_EMAIL_TABS_UNSCOPED,
} from "./widget-guide-part-gate-checks.js";
import { labelsIn } from "./widget-guide-sidebar.js";

// Checks on the Help Centre pages and the corrections together, made once
// before any model call, so a gap stops the run and files its failure ticket.

const COLD_EMAIL_SECTION = /^cold-email-agent(?:\/|$)/u;

/**
 * A page's text without its spelled-out "with Cold Email Agent" gates: the
 * gate notes already hold their lines to that condition (ENG-26201).
 */
const COLD_EMAIL_AGENT_GATE =
  /^Note: Only on workspaces (?:with|where) (?:the )?Cold Email Agent\b(?! has not)[\s\S]*?^\(End of the part that is only on workspaces [^\n]*$/gmu;

const withoutColdEmailAgentGates = (text: string) =>
  text.replace(COLD_EMAIL_AGENT_GATE, "");

const SETTINGS_PATH_START = '"Settings" > ';

/**
 * Each correction whose pinned "Get here:" path opens a Settings page the
 * app's settings menu no longer has, or names a tab or section further along
 * that its Help Centre page no longer names. A pinned path is set with no
 * model call, so a renamed page stays in the guide until someone spots it:
 * the app renamed "Cold Email Agent" to "Acquisity Agent" and only the guide
 * review caught it (ENG-26088).
 */
export const staleSettingsPaths = (
  menu: string,
  pages: readonly { slug: string; text: string }[],
  corrections: readonly GuideCorrection[] = GUIDE_CORRECTIONS
): string[] => {
  const menuPages = new Set(labelsIn(menu).map(({ label }) => label));
  const textOf = new Map(pages.map((p) => [p.slug, p.text.toLowerCase()]));
  return corrections.flatMap((c) =>
    [c.path, ...Object.values(c.partPaths ?? {})].flatMap((path) => {
      if (!path?.startsWith(SETTINGS_PATH_START)) {
        return [];
      }
      const [, page, ...further] = labelsIn(path).map(({ label }) => label);
      const pinned = `the correction for ${c.slugs.join(", ")} pins ${path}`;
      if (!menuPages.has(page)) {
        return [`${pinned}, but the settings menu has no "${page}"`];
      }
      const texts = c.slugs.flatMap((slug) => textOf.get(slug) ?? []);
      return texts.length
        ? further
            .filter(
              (label) => !texts.some((t) => t.includes(label.toLowerCase()))
            )
            .map(
              (label) =>
                `${pinned}, but its Help Centre page never names "${label}"`
            )
        : [];
    })
  );
};

/**
 * Each Help Centre page outside the Cold Email section, whose sidebar gate
 * already holds the condition, that names the agent settings' "Cold email" or
 * "Blocklist" tab while no correction refuses that tab without its Cold Email
 * Agent condition. Three such pages went unchecked after ENG-26198 covered the
 * rest (ENG-26201).
 */
export const uncheckedColdEmailTabPages = (
  pages: readonly { slug: string; text: string }[],
  corrections: readonly GuideCorrection[] = GUIDE_CORRECTIONS
): string[] => {
  const checked = new Set(
    corrections
      .filter((c) => c.reject?.includes(COLD_EMAIL_TABS_UNSCOPED))
      .flatMap((c) => c.slugs)
  );
  return pages
    .filter(
      ({ slug, text }) =>
        !(COLD_EMAIL_SECTION.test(slug) || checked.has(slug)) &&
        COLD_EMAIL_TAB_MENTION.test(withoutColdEmailAgentGates(text))
    )
    .map(({ slug }) => slug);
};

/**
 * Stops the run, naming each correction or page, on any problem
 * staleSettingsPaths or uncheckedColdEmailTabPages finds.
 */
export const checkGuidePages = (
  menu: string,
  pages: readonly { slug: string; text: string }[]
) => {
  const stale = staleSettingsPaths(menu, pages);
  if (stale.length) {
    throw new Error(`Stale correction paths: ${stale.join("; ")}`);
  }
  const unchecked = uncheckedColdEmailTabPages(pages);
  if (unchecked.length) {
    throw new Error(
      `Pages naming the "Cold email" or "Blocklist" tab with no correction rejecting COLD_EMAIL_TABS_UNSCOPED: ${unchecked.join(", ")}`
    );
  }
};
