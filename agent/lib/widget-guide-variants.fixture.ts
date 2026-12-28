export const VARIANTS = "cold-email-agent/concepts/variants-and-ab-testing";

/** Foreman#882's Variants & A/B testing lines, from Acquisity 569f6be6fa55, without the manual route. */
export const PR_882_VARIANTS = [
  "- Variants: alternative subject and body pairs; sends rotate roughly evenly.",
  '- "Analytics": Sent, Replied, Interested, Meetings; "Not linked to an email" holds unlinked bookings; PRR = Interested ÷ Sent.',
  '- "Settings": Minimum Threshold 100, Base Threshold 250, Winner PRR 2%, Healthy PRR 1% (Direct, AI Business Audit: 0.6%, 0.3%).',
  "- Below Healthy PRR past minimum: DISABLE_VARIANTS; under: WAIT_FOR_VOLUME.",
  '- "Optimize email variants": "Run automatically", "Ask first", "Off".',
];
