# Spreads & Valuation

A financial model and valuation app for company finance teams, small business owners and financial analysts: actuals, forecast, the three financial statements, about 20 KPIs and a DCF valuation.

It started from the line items and formula logic of a bank-style spreading workbook (no numbers were taken from the workbook). Version 2 reshapes it for companies: a standard chart of about 60 lines, a standard indirect cash flow statement, and company KPIs instead of bank credit ratios. Models saved in the old layout open and are upgraded automatically.

The app ships with a **fictional demo company** so every screen works right away. **New blank** starts an empty template.

## Install / run

- **Install as an app:** run `powershell -ExecutionPolicy Bypass -File install.ps1`. It copies the app to `%LOCALAPPDATA%\Programs\SpreadsValuation` and adds **Spreads & Valuation** shortcuts to the Start menu and the desktop. The app opens in its own Microsoft Edge window and needs no server.
- **Remove:** run `uninstall.ps1` from the install folder.
- **Develop:** run `python tools/serve.py 8767` (a local server with caching off), then open http://127.0.0.1:8767/ (home page) or http://127.0.0.1:8767/app.html (the app).
- **Tests:** open `tests/engine.test.html`. It runs 30 engine checks.

## Using the app

The website opens on a home page; **Open the app** goes to the model. The desktop shortcut and the phone home-screen icon open the app directly.

- **Top menu.** Overview, the five build steps and the three results pages sit in a menu bar across the top.
- **Ask or do anything (Ctrl K).** Type a page name ("cash flow", "KPIs"), an action ("PDF", "export") or a year ("2029") to jump there, or type a question to send it to Claude.
- **Year strip.** Drag across the years (or use the arrow keys) to choose the focus year. The figures at the top, the cash river and the highlighted column in tables follow it.
- **Cash river.** On Overview, the chosen year's revenue flows through costs to EBITDA, then to tax, interest, investment, working capital and free cash flow.

The top menu walks you through five steps, and each page explains what to do. A **Next** button leads to the following step. Ticks (✓) and warnings (!) in the menu show which steps are complete and which need attention.

| Page | What it does |
|---|---|
| Overview | A written summary of the plan ("What the model says"), the key figures, charts, a valuation summary, and the checks and any loan covenants. |
| 1 · Company & actuals | Years, currency and units, then the actual income statement and balance sheet (up to 10 years). It shows whether each year balances. Unused lines are hidden; tick **Show all lines** to see them. |
| 2 · Forecast assumptions | **Simple** view: about 15 key drivers as cards, each with one value for every year, its historical average and the resulting first-year figure. **Detailed** view: every line and every year, with a choice of forecasting method. |
| 3 · Revenue by product (optional) | Revenue and cost of sales built up as volume × price per product. |
| 4 · Investment (capex) | Additions and disposals for each asset class, with gains on sale. |
| 5 · Loans & financing | Repayment of existing loans, leases (IFRS 16), a credit line and new loans. Shows any cash shortfall that still needs financing. |
| Financial statements | Income statement, balance sheet and a standard cash flow statement (operating, investing, financing, free cash flow) for every year. |
| KPIs | About 20 KPIs in six groups (growth, profitability, efficiency incl. the cash conversion cycle, liquidity, leverage, returns), plus optional loan covenant tests marked pass or fail. |
| Valuation | WACC build-up, FCFF, terminal value, the bridge from enterprise to equity value, value per share and a sensitivity grid. |

### Your own line items

Every section of the income statement and balance sheet has **+ Add line** buttons: on *Company & actuals*, and on *Financial statements* (where clicking one takes you to *Company & actuals*). The income statement offers two kinds, **+ Operating cost** (above EBIT) and **+ Other income / expense** (below EBIT). You can rename or remove added lines.

Added lines are summed into their section's totals. Changes in balance-sheet lines flow into the cash flow, and the lines are forecast like any other line. A new line starts as "hold last year"; you can change that in *Forecast assumptions*.

### Rates and growth

- **Growth % on any line.** Every forecast driver can use *Growth %*: value = last year × (1 + rate).
- **Implied growth.** The detailed assumptions view shows the growth each driver produces in each year. Each simple-view card shows the first forecast year's growth.
- **↗ Ramp.** Fills a driver with a starting value plus a fixed change each year, for example 9% rising 0.5 points a year.
- **Rate change per year.** Each loan and the credit line can have a yearly rate step (percentage points per year), and each loan shows its rate for every year.
- **Add interest to principal (PIK).** A loan's interest can be capitalised into the long-term balance instead of paid in cash. The cash flow shows it as non-cash interest, and the balance sheet still balances.

## Ask Claude

Click **✦ Ask Claude** to open a chat panel. The first time, paste your Anthropic API key (get one at console.anthropic.com). You can tick *Remember the key on this computer*. The default model is Claude Opus 5.5; Sonnet 5.5 and Haiku 5.5 are faster and cheaper options in settings.

Claude can:
- read every part of the model (statements, KPIs, valuation, assumptions, loans, checks)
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

1. **Cover.** Key figures, a written summary of growth, funding, any loan covenants and value, a model-check line, and a key-figures table.
2. **Performance at a glance.** Charts of revenue, EBITDA and net profit, and of free cash flow.
3. **Key forecast assumptions** for each year.
4. **Income statement, balance sheet and cash flow** (empty lines are left out; the cash flow uses the standard operating / investing / financing layout).
5. **Key performance indicators**, each with a one-line explanation, plus any loan covenant results.
6. **Valuation (DCF).** The cash flows, WACC, enterprise-to-equity bridge and sensitivity grid.
7. **Glossary and method notes.**

With more than 13 years in the model, the tables show the last 2 actual years plus the forecast unless you pick **All years**. `docs/sample-report.pdf` is an example made from the demo company.

## How the model works

- **Signs.** Internally, expenses, contra accounts and dividends are negative, You type them as positive numbers. Lines marked ± take their sign.
- **Drivers.** Each forecast line uses one of these methods: growth %, an amount, hold last year, % of revenue, % of cost of sales, days of revenue, days of cost of sales, days of costs (cost of sales + SG&A), % of gross PP&E, % of intangibles, tax rate, payout ratio, yield on short-term investments, or % of income tax.
- **Depreciation** = rate × (prior gross PP&E + net book additions).
- **Income tax** = rate × profit before tax, charged only when profit before tax is positive.
- **Dividends** = payout × net profit, when net profit is positive. **Retained earnings** = opening + net profit − dividends + other changes.
- **Loan repayment.** Each year the long-term balance falls by that year's current portion, and the current portion is repaid the following year. Interest = (CP + LT + ½ prior CP) × rate.
- **Leases.** Interest = opening lease liability × rate. Principal = payment − interest − service costs.
- **Balancing item.** If assets exceed liabilities and equity, the shortfall appears as *financing needed* (a liability). A surplus appears as *surplus cash invested*. **Size to cash shortfall** sets the credit line to close the gap, iterating because its interest also widens it. The forecast cash flow reconciles to the change in cash.
- **Cash flow.** Indirect method: net profit + depreciation and amortisation − gains on asset sales + non-cash (PIK) interest + change in working capital = cash from operations; then investing and financing activities. Free cash flow = cash from operations − capex − intangibles.
- **DCF.** FCFF = EBIT × (1 − t) + D&A + net capex (including disposal proceeds and intangibles) + change in operating working capital. WACC uses a CAPM cost of equity and a target debt weight. Mid-year discounting is optional, and the terminal value is discounted from year N. The equity bridge, at the end of the last actual year, deducts borrowings and adds cash, short-term investments and (optionally) long-term investments.

## Data

The model saves itself automatically inside the app. **Export model** writes a JSON file and **Import…** reads it back. **Export CSV** writes the statements, cash flow, KPIs and DCF for every year.

## Code layout

```
index.html             public home page (hero cash river, features, how it works)
app.html               the app
css/styles.css         light/dark "paper" theme and layout
css/site.css           home page styles
js/model.js            calculation engine (pure functions, also loads in Node)
js/store.js            demo company, blank template, persistence
js/charts.js           dependency-free SVG charts, the cash river and trend lines
js/app.js              UI, year strip, command bar (Ctrl K)
js/site.js             home page
tests/engine.test.html engine tests
tools/serve.py         no-cache dev server
install.ps1 / uninstall.ps1
```
