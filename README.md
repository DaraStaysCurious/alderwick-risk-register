# Alderwick Chart Risk Register

A fictional enterprise risk register for **Alderwick Chart**, a made-up cloud-based electronic health record (EHR) used by hospital staff to track patient care. It demonstrates GRC (governance, risk and compliance) analyst work.

> **All data is synthetic.** Alderwick Health Systems is invented. Never enter real patient or company information.

![Dashboard preview: summary tiles and risk heat map](docs/screenshot.png)

**Live demo:** https://DaraStaysCurious.github.io/alderwick-risk-register/ (replace with your link once GitHub Pages is on)

**What to look at:** a summary dashboard, a 5 by 5 heat map (before and after controls), a sortable and filterable register, and a detail page for each risk. See [CASE-STUDY.md](CASE-STUDY.md) for the analyst thinking behind it.

**Where the project is:** the scoring and validation module, the data file, the register page, the risk detail page and the standalone dashboard file are done. An edit form and CSV export are possible next steps.

## Standalone file with summary dashboard (the live demo)

`npm run build` writes `dist/alderwick-risk-register.html` and a copy at `docs/index.html`, which GitHub Pages serves as the live demo: one file with the data, styles and script inside it. Double-click it to open it; no server and no internet are needed.

It contains a summary dashboard (seven figure tiles), a 5 by 5 heat map with a residual/inherent toggle and a plain table version, a before/after controls table, the next ten dated items, the filterable and sortable register, and the full risk detail for each risk (address form `#risk/R-001`).

Security: the Content-Security-Policy allows only the file's own script and style by SHA-256 hash and no network access. Data is shown as plain text only.

The standalone page reuses `src/` and `js/` modules, so scoring and sorting rules are the same as the multi-page site. Re-run `npm run build` after editing `data/risks.json`.

## Run the multi-page version locally

You need Node.js 20 or newer.

```
npm install     # once; installs test tools only, nothing that ships to the page
npm start       # then open http://127.0.0.1:8080/
```

The page loads its data from a file, so it must be served over http. Opening `index.html` directly from your computer will show a message explaining this.

## Run the tests

```
npm test
```

| Test file | What it checks |
| --- | --- |
| `scoring.test.js` | Score, bands, boundaries, all seven validation rules (AT-01, AT-02, AT-13 to AT-15) |
| `data.test.js` | The synthetic data passes every rule and matches the planning pack |
| `register-model.test.js` | Default order and sorting (AT-03, AT-05), date formatting |
| `detail-model.test.js` | Finding a risk by ID, control summary, history order, page titles |
| `detail-page.test.js` | The rendered detail page for all five risks (AT-10, AT-11), not-found states, safe rendering of markup (AT-26), axe scan (AT-25) |
| `register-page.test.js` | The rendered page: sort buttons, announcements, banner, headings, safe rendering of markup (AT-05, AT-24, AT-26, AT-28) and an automated axe accessibility scan (AT-25) |
| `contrast.test.js` | Colour contrast calculated from the colours in the stylesheet |
| `site.test.js` | Both pages: weight under 200 KB, no outside requests, Content Security Policy, no inline scripts or HTML injection, unique titles |

The browser tools used for testing (`jsdom` and `axe-core`) are development-only and pinned to exact versions.

## What is not automated

Automated scanners catch roughly a third to a half of accessibility problems. Before publishing, still do the manual checks in the planning pack: complete every task with the keyboard alone, and listen to the page with a screen reader (AT-21, AT-22).

## How scoring works

Every risk is scored twice:

- **Inherent risk**: the risk before any safeguards (controls).
- **Residual risk**: the risk that remains after controls.

Each score is **likelihood × impact**. Both are whole numbers from 1 to 5. The score is always calculated by the code, never typed in.

| Score | Band | What it means |
| --- | --- | --- |
| 1–4 | Low | Owner may accept; review every 12 months |
| 5–9 | Medium | Owner may accept, CISO told; review every 6 months |
| 10–16 | High | Needs a dated plan approved by the CISO; cannot be accepted; review every 3 months |
| 17–25 | Critical | Escalated to the executive risk committee within 5 business days; cannot be accepted; review monthly |

(CISO: chief information security officer.) Decisions use the **residual** score. The full likelihood and impact scales are in the MVP specification, section 3.

## Validation rules

`validateRisk` checks a risk against these rules and returns a list of `{ field, message }`. An empty list means the risk is valid. Every message starts with the field name and says how to fix the problem.

1. Required fields are filled in (ID like `R-001`, title up to 80 characters, category, cause, event and consequence up to 240 characters each, owner, analyst, rationales, at least one complete control, a decision, a status).
2. Likelihood and impact are whole numbers from 1 to 5.
3. Residual likelihood and impact cannot be higher than inherent.
4. A decision of **Accept** is not allowed when the residual score is High or Critical.
5. **Accept** needs an approver, an approval date and an expiry date after approval and no more than 12 months out. The status must be Accepted.
6. **Mitigate** or **Transfer** needs at least one action, and every action needs a description, an owner and a due date.
7. Review dates are real `YYYY-MM-DD` dates, and the next review is after the last review.

`validateRegister` runs the same checks on a list of risks and also reports duplicate IDs. The register page runs it on load and shows a notice if the data fails.

## Folder map

| Path | Purpose |
| --- | --- |
| `index.html` | The register page |
| `detail.html` | The risk detail page; reads the risk from the address, such as `detail.html?id=R-001` |
| `css/styles.css` | Styles; every colour is a named variable so contrast can be tested |
| `js/register.js` | Loads the data file and starts the page |
| `js/render.js` | Draws the register table and handles sorting |
| `js/detail.js`, `js/detail-render.js` | Load the data and draw the detail page |
| `js/dom.js` | Shared helpers that set everything as plain text |
| `src/scoring.js` | Scoring and validation rules; no DOM, storage or network |
| `src/register-model.js` | Shapes data into rows and sorts them; no DOM |
| `src/detail-model.js` | Finds a risk by ID and prepares detail page text; no DOM |
| `data/risks.json` | The five synthetic risks |
| `scripts/serve.js` | Local web server for development (serves only the site files) |
| `test/` | Automated tests |

## Design notes

- Static site, no build step, no runtime dependencies (ADR-001).
- A Content Security Policy blocks inline scripts, inline styles and any request to another domain. GitHub Pages cannot set HTTP headers, so the policy is set in a meta tag.
- Data is written to the page as text only, never as HTML.
- Bands are always written out as words; colour is a second signal.
- The table scrolls inside its own box on narrow screens, so the page itself never scrolls sideways (WCAG reflow).
- Dates are `YYYY-MM-DD` text, so there are no time zone surprises.

## Decisions made while building

- **"Next review after last review" is strict.** The data model says *after* and the validation rule says *cannot be before*. I used *after*, so the same day is rejected.
- **Status must match the decision.** Accept requires status Accepted (or Closed), and status Accepted requires the decision Accept. Mitigate, Transfer and Avoid cannot have status Accepted.
- **Expiry counts from the approval date.** Twelve months from 29 Feb rounds down to 28 Feb.
- **Ties in any sort fall back to the default order** (residual high to low, inherent high to low, then ID), so results never shuffle.
- **The risk title is the link to the detail page.** Making the whole row clickable would hide the link from keyboard and screen reader users.
- **Unknown or malformed IDs show a plain "Risk not found" page.** The ID from the address is never shown back, so it cannot be used to inject text.
- **Acceptance section only appears when there is an acceptance record.** Other risks omit it rather than showing an empty box.
- **Review history is newest first.**

## Related documents

The PRD, MVP specification, ADR-001, acceptance tests and PR review checklist are in the planning pack.
