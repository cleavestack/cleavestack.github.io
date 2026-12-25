# cleavestack.com

Marketing site for Cleavestack, the commercial home of [MMCA](https://github.com/ivanball/MMCA.Common),
the open-source modular monolith framework for .NET.

Static site, no build step. Published via GitHub Pages with the custom domain `cleavestack.com`
(see `CNAME`). Fonts are self-hosted in `assets/fonts/` (Inter Variable + JetBrains Mono, latin
subsets); the site makes no third-party requests, except on `/start/` once its Cal.com
link is set (`window.CAL_LINK` in `start/index.html`), which loads the Cal.com booking embed
when a visitor first presses a booking button.

Brand source of truth: the Cleavestack brand book (positioning, messaging, verbal and visual
identity) in the private workspace at `Personal/Cleavestack/Cleavestack-Brand.md`.

## Checks

CI runs on every pull request: local links and anchors, WCAG 2.1 AA in light and dark, and no
sideways scrolling on a phone. To run the same checks locally:

```bash
cd .github/checks && npm install && npm test
npm run external    # outbound links; advisory in CI
```

They live under `.github/` because GitHub Pages publishes everything else in this repo.

## Being found by AI assistants

- The "Questions teams ask first" section on the home page answers buyers' questions directly. Keep each
  answer true without the text around it, and keep `llms.txt` and the JSON-LD block in step with the
  services on the page.
- `.github/workflows/indexnow.yml` submits both pages to Bing after each deploy. The `<key>.txt` file at
  the root proves ownership: do not delete it.
- `robots.txt` allows everyone on purpose, AI search bots included.
- `googlea0ee71d2797450c7.html` keeps the site verified in Google Search Console: do not delete it.
