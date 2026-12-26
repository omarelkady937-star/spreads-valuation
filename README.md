# Spreads & Valuation

A free planning app for **micro and small companies**, in English and Arabic. Type the numbers you have and it answers four questions: is the business making a profit, will there be enough cash, what is it worth, and what could go wrong. It then shows the next step to grow.

Items that only larger or listed companies use (share data, earnings per share, WACC build-up, intangibles, research costs, leases, loan covenants) are not offered. If an older model that contains them is opened, the lines holding numbers still show, so no total hides an amount.

The app ships with a **fictional example, a small furniture workshop**, so every screen works right away. **New blank** starts an empty template.

## Install / run

- **Install as an app:** run `powershell -ExecutionPolicy Bypass -File install.ps1`. It copies the app to `%LOCALAPPDATA%\Programs\SpreadsValuation` and adds **Spreads & Valuation** shortcuts to the Start menu and the desktop. The app opens in its own Microsoft Edge window and needs no server.
- **Remove:** run `uninstall.ps1` from the install folder.
- **Develop:** run `python tools/serve.py 8767` (a local server with caching off), then open http://127.0.0.1:8767/ (home page) or http://127.0.0.1:8767/app.html (the app).
- **Tests:** open `tests/engine.test.html`. It runs 41 checks.

## Using the app

The website opens on a home page; **Open the app** goes to the model. The desktop shortcut and the phone home-screen icon open the app directly.

- **Menu.** At the side on a computer, across the top on a phone: enter your numbers (5 steps), see the results, improve.
- **Year strip.** Drag across the years (or use the arrow keys) to choose the focus year. The figures above the input steps follow it.
- **Where the money goes.** On the dashboard’s Cash flow tab, the chosen year's sales flow through costs, tax, interest, equipment and stock to the cash left.

The menu walks you through five steps, and each page explains what to do. A **Next** button leads to the following step. Ticks (✓) and warnings (!) in the menu show which steps are complete and which need attention.

| Page | What it does |
|---|---|
| Dashboard | Tabs for an overview, trends, profit and loss, balance sheet and cash flow. The overview compares a year with the year before or the last past year: revenue, costs, what they are made of, profits and margins, cash, value, risks and the next growth step. |
| 1 · Past results | Years, currency and units, then the last years' income statement and balance sheet. Unused lines are hidden; tick **Show all lines** to see them, and **✕** removes an item. |
| 2 · Forecast | One number per question for every year, or a different number each year. |
| 3 · Products (optional) | Sales built up as quantity × price per product. |
| 4 · Equipment | Machines, vehicles, furniture and buildings to buy. |
| 5 · Loans & cash | Existing and new loans, the bank overdraft, and any year that runs short of cash. |
| Financial statements | Income statement, balance sheet and cash flow for every year. |
| Key ratios | 13 ratios, each with a short explanation. |
| Business value | Future cash turned into today's value with one required return, and how the value changes with other assumptions. |
| Risks | Risks found from the numbers, industry and size, grouped by type, each with how to avoid it. |
| Growth plan | See below. |

### Growth plan

- **Five growth steps:** know your numbers, earn a profit, build a cash cushion (1 month of costs), turn sales into cash within 60 days, ready to expand. The app marks which are reached and what to do next.
- **Break-even:** the monthly sales that cover all costs, treating running costs and interest as fixed.
- **Seven ideas tested on your numbers:** raise prices, sell more, cut the cost of sales, trim running costs, get paid sooner, hold less stock, agree longer supplier credit. Each runs on a copy of the model and shows its effect on first-year profit, cash and business value. Running costs stay at the same amount when sales rise.
- **Put these in my forecast** writes the ticked ideas into the forecast; **Undo** takes them out.

### Your own line items

Every section of the income statement and balance sheet has **+ Add line** buttons: on *Past results*, and on *Financial statements* (where clicking one takes you to *Past results*). The income statement offers two kinds, **+ Operating cost**  and **+ Other income / expense** . You can rename or remove added lines.

Added lines are summed into their section's totals. Changes in balance-sheet lines flow into the cash flow, and the lines are forecast like any other line. A new line starts as "hold last year"; you can change that in *Forecast*.

### Rates and growth

- **Growth % on any line.** Every forecast driver can use *Growth %*: value = last year × (1 + rate).
- **Implied growth.** The “different each year” view shows the growth each driver produces in each year. Each card shows the first forecast year's growth.
- **↗ Ramp.** Fills a driver with a starting value plus a fixed change each year, for example 9% rising 0.5 points a year.

## Ask Claude

Click **✦ Ask Claude** to open a chat panel. The first time, paste your Anthropic API key (get one at console.anthropic.com). You can tick *Remember the key on this computer*. The default model is Claude Opus 5.5; Sonnet 5.5 and Haiku 5.5 are faster and cheaper options in settings.

Claude can:
- read every part of the model (statements, ratios, value, forecast, loans, risks, growth plan)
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

The report is A4 landscape, about 11 pages for the example company, and has a footer with page numbers on every page:

1. **Cover:** key figures and a written summary.
2. **Charts:** sales and profit, and cash at the end of each year.
3. **Key forecast assumptions.**
4. **Income statement, balance sheet and cash flow.**
5. **Key ratios**, each with a one-line explanation.
6. **Business value.**
7. **Risks and how to avoid them.**
8. **Growth plan.**
9. **Glossary and method notes.**

With more than 13 years in the model, the tables show the last 2 actual years plus the forecast unless you pick **All years**. `docs/sample-report.pdf` is an example made from the example company.

## How the model works

- **Signs.** Internally, expenses, contra accounts and dividends are negative, You type them as positive numbers. Lines marked ± take their sign.
- **Drivers.** Each forecast line uses one of these methods: growth %, an amount, hold last year, % of revenue, % of cost of sales, days of revenue, days of cost of sales, days of costs (cost of sales + SG&A), % of gross PP&E, % of intangibles, tax rate, payout ratio, yield on short-term investments, or % of income tax.
- **Depreciation** = rate × (prior gross PP&E + net book additions).
- **Income tax** = rate × profit before tax, charged only when profit before tax is positive.
- **Dividends** = payout × net profit, when net profit is positive. **Retained earnings** = opening + net profit − dividends + other changes.
- **Loan repayment.** Each year the long-term balance falls by that year's current portion, and the current portion is repaid the following year. Interest = (CP + LT + ½ prior CP) × rate.
- **Leases.** Interest = opening lease liability × rate. Principal = payment − interest − service costs.
- **Balancing item.** If assets exceed liabilities and equity, the shortfall appears as *financing needed* (a liability). A surplus appears as *surplus cash invested*. **Cover the cash shortfall** sets the credit line to close the gap, iterating because its interest also widens it. The forecast cash flow reconciles to the change in cash.
- **Cash flow.** Indirect method: net profit + depreciation and amortisation − gains on asset sales + non-cash (PIK) interest + change in working capital = cash from operations; then investing and financing activities. Free cash flow = cash from operations − capex − intangibles.
- **Business value.** Yearly cash = operating profit × (1 − tax) + depreciation + equipment bought (negative) + change in working capital, discounted at the required return. The value after the last forecast year uses long-term growth or a sale multiple. Loans are deducted and cash is added at the end of the last actual year.

## Data

The model saves itself automatically inside the app. **Export model** writes a JSON file and **Import…** reads it back. **Export CSV** writes the statements, cash flow, KPIs and DCF for every year.

## Code layout

```
index.html             public home page (hero cash river, features, how it works)
app.html               the app
css/styles.css         theme and layout
css/site.css           home page styles
js/model.js            calculation engine (pure functions, also loads in Node)
js/store.js            example company, blank template, persistence
js/risks.js            risk finder: types of risk and how to avoid them
js/grow.js             growth steps, break-even and tested ideas
js/report.js           PDF report
js/assistant.js        Ask Claude
js/i18n.js, i18n-ar.js Arabic
js/charts.js           dependency-free SVG charts, the cash river and trend lines
js/app.js              UI and page navigation
js/site.js             home page
tests/engine.test.html engine tests
tools/serve.py         no-cache dev server
install.ps1 / uninstall.ps1
```

## Planning and number checks

- **Test an idea**, **Business plan** and **Scenarios** (`js/plan.js`): score a new idea, turn the answers into a forecast, write the plan, compare worse and better cases.
- **Monthly cash** (`js/months.js`): any forecast year split into twelve months, with busy and quiet seasons, payment delays and the month of big payments. December always equals the yearly forecast.
- **Number checks** (`js/checks.js`): mistyped or unusual figures are marked with the reason and, where it is clear, a one-click correction. Figures can also be typed straight into the income statement and balance sheet.
- **Undo / redo**: the buttons in the top bar, or Ctrl+Z / Ctrl+Y.
