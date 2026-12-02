# Angular WebMCP Shop

A small ecommerce demo (catalog, cart, checkout) that shows how to add **WebMCP** to an Angular
application with Angular's own experimental support. It is a demo of the integration, not a UI
showcase.

Companion code for the angular.love article "From DOM Scraping to Contracts: WebMCP in Angular
(Part 2)". The `no-webmcp` branch has the same app without any WebMCP code, for comparison.

## What is WebMCP?

[WebMCP](https://github.com/webmachinelearning/webmcp) is a W3C Web Machine Learning Community
Group draft. It lets a web page register **tools**: named JavaScript functions with a JSON Schema
for their input. An AI agent can discover and call them directly, instead of scraping the DOM or
clicking through the UI. The page calls `document.modelContext.registerTool(...)`, and the agent
calls `getTools()` and `executeTool(...)`.

Native support is limited to Chrome and Edge (origin trial, or `chrome://flags/#enable-webmcp-testing`
locally). This app installs [`@w3c/webmcp-polyfill`](https://www.npmjs.com/package/@w3c/webmcp-polyfill),
the Community Group's own polyfill, in `src/app/core/webmcp-runtime.ts`. With it, every tool works
in any modern browser. The polyfill does nothing when the browser already has the API.

## Angular's WebMCP APIs

Angular 22 ships **experimental** support in `@angular/core` and `@angular/forms/signals`. These
functions wrap the browser API and tie each tool to an injector, so a tool lives exactly as long
as the injector that created it. They still need `document.modelContext` to exist, native or
polyfilled.

| API | Package | What it does |
|---|---|---|
| `provideExperimentalWebMcpTools(tools)` | `@angular/core` | Registers tools in a providers array (app config, route, component) |
| `declareExperimentalWebMcpTool(tool)` | `@angular/core` | Registers one tool from an injection context, e.g. a service constructor |
| `provideExperimentalWebMcpForms()` | `@angular/forms/signals` | Enables WebMCP registration for Signal Forms |
| `experimentalWebMcpTool: { name, description, annotations }` | `form(...)` options | Turns one Signal Form into a tool with a generated JSON Schema |
| `withAutoCleanupInjectors()` | `@angular/router` | Destroys route injectors on navigation, so route-level tools are unregistered |

The spec is a draft and the Angular APIs are experimental, so expect changes. The behavior
described below was checked against the installed Angular 22.3 source.

## The four registration patterns

**1. App-wide tools: `src/app/core/catalog.tools.ts` and `app.config.ts`**

Read-only catalog lookups (`search_products`, `get_product_details`, `list_categories`) that
should work from any page. Registered once at bootstrap with `provideExperimentalWebMcpTools`.

**2. Service-level tools: `src/app/services/cart.service.ts`**

`CartService` is `providedIn: 'root'`, so it exists once. Its constructor calls
`declareExperimentalWebMcpTool` for `add_to_cart`, `add_products_to_cart`, `remove_from_cart`,
`update_cart_item_quantity`, `view_cart` and `clear_cart`. Use this for tools that read or write
a service's state. Do not register tools from a component that can be rendered more than once:
WebMCP throws when the same tool name is registered twice.

**3. Route-scoped tools: `src/app/features/product-detail/product-detail.tools.ts` and `app.routes.ts`**

The product route registers `view_current_product` and `add_current_product_to_cart` in its own
`providers`. With `withAutoCleanupInjectors()` on `provideRouter`, these tools exist only while a
product page is open. The Agent Console shows 9 tools on the catalog, 11 on a product page and
9 again after you leave it.

**4. Signal Forms: `src/app/features/checkout-page/checkout-page.ts`**

`provideExperimentalWebMcpForms()` plus `experimentalWebMcpTool` on `form(...)` registers
`submit_checkout`. Calling it writes the arguments into the model, runs the form's validators and
calls the same `submission.action` as the submit button.

## Annotations and agent activity

Tools carry `annotations` from the draft:

- `readOnlyHint: true` on `get_product_details`, `list_categories`, `view_cart` and `view_current_product`
- `consequentialHint: true` on `submit_checkout` and `clear_cart`, so an agent or browser can ask
  the user to confirm first

These are hints for the agent, not guards. The app does not enforce them.

`src/app/shared/agent-activity.ts` listens for the `toolactivated` event on
`document.modelContext` and shows "Agent called <tool>" in the header for a few seconds, whoever
the caller is.

## Shape tools around tasks, not around buttons

Mirroring the UI one to one (one tool per button) gives the agent the same tedium a human has.
The useful comparison is an agent with tools versus an agent without them. Driving the checkout
form from the outside took a dozen or more round trips; `submit_checkout` does it in one call with
the real validation.

- **Batches:** `add_products_to_cart` takes a list and reports partial failure. Valid items are
  added, unknown IDs come back in the result.
- **Overlapping tools:** `add_to_cart` and `add_products_to_cart` both say in their descriptions
  which one to prefer. The description is the only thing the model has to choose between them.

## The Agent Console

Every page has a "🤖 Agent Console" button (`src/app/shared/agent-console`). It calls
`document.modelContext.getTools()` and `executeTool()`, the same calls a browser agent makes, so
you can read each tool's schema and annotations, run it by hand and watch the app state change.
`executeTool()` is part of Chrome's implementation and of the W3C polyfill. Arguments are passed
as an object.

## Things worth knowing

- **Angular does not install a WebMCP runtime.** `declareExperimentalWebMcpTool` uses
  `document.modelContext`, falls back to the deprecated `navigator.modelContext`, and returns
  without an error or warning when neither exists. Install the polyfill before
  `bootstrapApplication`.
- **`inject(ActivatedRoute)` does not work in route-level tools.** The tool is created by the
  route's environment injector, but `ActivatedRoute` is provided by `RouterOutlet` in the
  component's element injector. From the tool you get the root route and `paramMap.get('id')` is
  `null`. `product-detail.tools.ts` reads the deepest route from `Router.routerState` instead,
  on every call, so moving from `/product/a` to `/product/b` resolves the right product.
- **One `provideExperimentalWebMcpTools` call per tool.** The function has one type parameter for
  the whole array. With different `inputSchema` shapes in one array, argument types are no longer
  inferred (a `string` parameter becomes `unknown`).
- **The Signal Forms schema contains only types and `required`.** Types come from the model's
  initial values, `required` from `required()` validators. Rules like `email()` or `minLength()`
  are not in the schema. They still run on submit, and their messages go back to the agent as
  normal text content, without `isError: true`.
- **A form tool is registered when the component is created**, not when the form is visible.
  `checkout-page.ts` guards `submission.action` against an empty cart, otherwise an agent could
  place an order the UI would never allow.
- **Async validators do not block the agent.** The submission action runs before they finish.
- **Angular does not check arguments against `inputSchema`.** Every `execute` in this app
  validates its input by hand.
- **`exposedTo` is not reachable through the Angular wrappers.** They call `registerTool` with
  only an abort signal. For a tool shared with another origin, call
  `document.modelContext.registerTool` directly.

## Running the app

Requires Node `^22.22.3 || ^24.15.0 || >=26.0.0` (see `.nvmrc`).

```bash
npm install
npm start      # ng serve, http://localhost:4200
npm test       # vitest
npm run build  # production build
```
