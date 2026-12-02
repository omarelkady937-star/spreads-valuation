# Spreads & Valuation

A desktop app for financial spreading, projections, credit analysis and DCF valuation.

It rebuilds the line items and formula logic of a bank-style spreading workbook. The workbook has five sheets: Spreads, Inc Stat Proj, Fixed Assets Proj, LTD Runoff and New Finance. No numbers were taken from the workbook. The app also adds a valuation.

The app ships with a **fictional demo company** so every screen works right away. **New blank** starts an empty template.

## Install / run

- **Install as an app:** run `powershell -ExecutionPolicy Bypass -File install.ps1`. It copies the app to `%LOCALAPPDATA%\Programs\SpreadsValuation` and adds **Spreads & Valuation** shortcuts to the Start menu and the desktop. The app opens in its own Microsoft Edge window and needs no server.
- **Remove:** run `uninstall.ps1` from the install folder.
- **Develop:** run `python tools/serve.py 8767` (a local server with caching off), then open http://127.0.0.1:8767/.
- **Tests:** open `tests/engine.test.html`. It runs 22 engine checks.

## Using the app

The left sidebar walks you through five steps, and each page explains what to do. A **Next** button leads to the following step. Ticks (✓) and warnings (!) in the sidebar show which steps are complete and which need attention.

| Page | What it does |
|---|---|
| Overview | A written summary of the plan ("What the model says"), the key figures, charts, a valuation summary, and the checks and covenants. |
| 1 · Company & history | Years, currency and units, then the actual income statement and balance sheet (up to 10 years). It shows whether each year balances. Unused lines are hidden; tick **Show all lines** to see them. |
| 2 · Forecast assumptions | **Simple** view: about 15 key drivers as cards, each with one value for every year, its historical average and the resulting first-year figure. **Detailed** view: every line and every year, with a choice of forecasting method. |
| 3 · Sales by product (optional) | Sales and cost of sales built up as volume × price per product (the template's *Inc Stat Proj* sheet). |
| 4 · Investment (capex) | Additions and disposals for each asset class, with gains on sale (*Fixed Assets Proj*). |
| 5 · Debt & funding | Runoff of existing debt (*LTD Runoff*), leases, a revolver and new loans (*New Finance*). Shows any funding gap. |
| Financial statements | Income statement, balance sheet and cash flow for every year. |
| Ratios & covenants | The full fact sheet and your own covenant tests, marked pass or fail. |
| Valuation | WACC build-up, FCFF, terminal value, the bridge from enterprise to equity value, value per share and a sensitivity grid. |

### Your own line items

Every section of the income statement and balance sheet has **+ Add line** buttons: on *Company & history*, and on *Financial statements* (where clicking one takes you to *Company & history*). The income statement offers two kinds, **+ Operating cost** (above EBIT) and **+ Other income / expense** (below EBIT). You can rename or remove added lines.

Added lines are summed into their section's totals. Changes in balance-sheet lines flow into the cash flow, and the lines are forecast like any other line. A new line starts as "hold last year"; you can change that in *Forecast assumptions*.

### Rates and growth

- **Growth % on any line.** Every forecast driver can use *Growth %*: value = last year × (1 + rate).
- **Implied growth.** The detailed assumptions view shows the growth each driver produces in each year. Each simple-view card shows the first forecast year's growth.
- **↗ Ramp.** Fills a driver with a starting value plus a fixed change each year, for example 9% rising 0.5 points a year.
- **Rate change per year.** Each loan and the revolver can have a yearly rate step (percentage points per year), and each loan shows its rate for every year.
- **Add interest to principal (PIK).** A loan's interest can be capitalised into the long-term balance instead of paid in cash. The cash flow shows it as non-cash interest, and the balance sheet still balances.

## Ask Claude

Click **✦ Ask Claude** to open a chat panel. The first time, paste your Anthropic API key (get one at console.anthropic.com). You can tick *Remember the key on this computer*. The default model is Claude Opus 5.5; Sonnet 5.5 and Haiku 5.5 are faster and cheaper options in settings.

Claude can:
- read every part of the model (statements, ratios, valuation, assumptions, debt, checks)
- explain results in plain language, in any language
- change forecast drivers, valuation inputs and loan terms
- open a page for you

Every reply that changes the model has an **Undo these changes** button.

How it connects:
- The app calls the Claude API directly with Anthropic's official SDK (`@anthropic-ai/sdk` 1.6.0, loaded from jsDelivr), so it needs an internet connection.
- The parts of the model Claude reads are sent to Anthropic to produce the answer, and usage is billed to your Anthropic account.
- With Opus and Sonnet, server-side refusal fallbacks are switched on: if the model declines a request, Anthropic's API automatically retries it on a fallback model.

## PDF report

Click **PDF report** at the top right, choose which sections to include, and click **Create PDF**. In the print window, set the printer to **Save as PDF**.

The report is A4 landscape, about 10 pages for the demo company, and has a footer with page numbers on every page:

1. **Cover.** Key figures, a written summary of growth, funding, covenants and value, a model-check line, and a key-figures table.
2. **Performance at a glance.** Charts of sales, EBITDA and profit, and of free cash flow.
3. **Key forecast assumptions** for each year.
4. **Income statement, balance sheet and cash flow** (empty lines are left out, and the cash flow is shown in a condensed format).
5. **Key ratios**, each with a one-line explanation, plus the covenant test results.
6. **Valuation (DCF).** The cash flows, WACC, enterprise-to-equity bridge and sensitivity grid.
7. **Glossary and method notes.**

With more than 13 years in the model, the tables show the last 2 actual years plus the forecast unless you pick **All years**. `docs/sample-report.pdf` is an example made from the demo company.

## How the model works (template logic)

- **Signs.** Internally, expenses, contra accounts and dividends are negative, as in the template. You type them as positive numbers. Lines marked ± take their sign.
- **Drivers.** Each projected line uses one of these methods: growth %, an amount, hold last year, % of sales, % of COGS, days of sales, days of COGS, days of COGS + SG&A, % of gross plant, % of goodwill or intangibles, % of receivables, tax rate, payout ratio, coupon, yield on securities, % of tax expense, or % of dividends. The template switched between "ratio" and "amount" with its |x| < 1 rule; here you pick the method explicitly.
- **Depreciation** = rate × (prior gross plant + net book additions).
- **Current tax** = rate × (NPBT − provisions). **Deferred tax** = rate × (NPBT − goodwill impairment). Both are charged only when NPBT is positive.
- **Common dividends** = payout × NPAUI, when NPAUI is positive. **Retained earnings** = opening + NPAUI − dividends + other adjustments.
- **Debt runoff.** Each year the LT balance falls by that year's current portion, and the current portion is repaid the following year. Interest = (CP + LT + ½ prior CP) × rate.
- **Leases.** Interest = opening PV × rate. Principal = payment − interest − executory costs.
- **Balance-sheet plug.** If assets exceed liabilities and equity, the shortfall appears as a *new money need* liability. A surplus appears as *excess marketable securities*. **Size to funding gap** sets the revolver to close the gap, iterating because the revolver's interest also widens it. The projected cash flow reconciles to the change in cash.
- **DCF.** FCFF = EBIT × (1 − t) + D&A + net capex (including disposal proceeds and intangibles) + change in operating working capital. WACC uses a CAPM cost of equity and a target debt weight. Mid-year discounting is optional, and the terminal value is discounted from year N. The equity bridge, at the end of the last historical year, deducts funded debt, minority interest and preferred stock, and adds cash, marketable securities and (optionally) investments.

### Template issues fixed

- Some projection formulas referred back two years (`F` instead of `G`) for building and accumulated depreciation. Here every roll-forward uses the prior year.
- `#REF!` errors in the down-payment and due-to-sister-company rows (cash flow, days and structure ratios) are rebuilt from the intended lines.
- Advance payments and dividends payable used the signed COGS and dividends. Here they use the absolute base.
- The new-money-need plug is now a balance-sheet liability, so projected balance sheets balance and the cash flow reconciles.

## Data

The model saves itself automatically inside the app. **Export model** writes a JSON file and **Import…** reads it back. **Export CSV** writes the statements, cash flow, ratios and DCF for every year.

## Code layout

```
index.html             page shell
css/styles.css         light/dark theme and layout
js/model.js            calculation engine (pure functions, also loads in Node)
js/store.js            demo company, blank template, persistence
js/charts.js           dependency-free SVG charts
js/app.js              UI
tests/engine.test.html engine tests
tools/serve.py         no-cache dev server
install.ps1 / uninstall.ps1
```
