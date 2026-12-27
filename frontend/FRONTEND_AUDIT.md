# Frontend audit

Audit date: 27 December 2026. Scope: `frontend/`.

## Existing implementation

| Area | What is there |
|---|---|
| Stack | React 19, Vite 7, React Router 7, Clerk, axios, socket.io-client, MapLibre GL, react-hot-toast |
| State | `App.jsx` holds the stop list and active trip. Results travel between pages in router state |
| Map | `Map.jsx` loads MapLibre on demand, with a plain fallback when the style cannot load |
| Place search | 300 ms delay, `AbortController`, backend proxy to Photon |
| AI planning | `aiPlanStream.js` reads server-sent events from a POST request and can be aborted |
| Live chat and sync | `useTripChat.js` gets a fresh Clerk token on every connection and removes its listeners on unmount |
| Design system | Tokens in `styles/tokens.css`, shared buttons, inputs, badges, dialogs and skeletons |
| Already covered | Reduced motion, focus rings, empty states, toasts, error boundary, move up/down buttons as an alternative to dragging |

## Findings and fixes

### Reliability

| Priority | Problem | Fix |
|---|---|---|
| High | An edit to a saved trip was lost when the user left within 450 ms | The waiting save is sent when the page closes |
| High | Failed live saves and automatic saves were only written to the console | A toast tells the user and names the button to press |
| High | A late optimize or schedule response pulled the user to a page they had left | Both requests are cancelled on unmount |
| High | Retrying a failed trip list showed "No saved trips yet" | The skeleton is shown until there is an answer |
| Medium | The AI stream stayed open after an error event | The reader is cancelled |
| Medium | Lost connections showed raw browser errors in AI planning | Plain messages |
| Medium | Double clicks on Open or Share sent several requests | Buttons are disabled while one is running |
| Medium | "Clear all" could not be undone | Undo toast for 6 seconds |
| Medium | No retry for place search, shared trips or chat errors | "Try again" buttons |
| Low | No sign that the browser is offline | Toast while offline |

### Performance

| Problem | Fix |
|---|---|
| Every page was in one JavaScript file | Each page except the landing page loads on demand |
| Hashed assets had no long-term cache rule | `immutable` cache header in `vercel.json` |

First-load size, gzip, without the map:

| | Before | After |
|---|---|---|
| Main JavaScript | 183 KB | 114 KB |
| Main CSS | 24 KB | 8 KB |

### Accessibility

| Problem | Fix |
|---|---|
| Tab could leave an open dialog | Focus stays inside and returns to the opener |
| Tab reached controls in the collapsed panel | The panel is hidden from the keyboard too |
| White text on pink (3.7:1) and red (3.5:1) was below the AA level of 4.5:1 | Dark text, at least 5.1:1 |
| Every page had the same title | A title for each page |
| No way to skip the header, and two pages had no main area | "Skip to content" button and `main` landmarks |
| Chat messages and search result counts were not announced | `role="log"` and a status message |
| Some controls had no name or state | Labels and `aria-pressed` |
| The account list claimed to be a menu without arrow keys | Plain buttons |

### Security

- The only values in the client bundle are the API URL and the publishable Clerk key. No secret keys were found.
- `vercel.json` now sets `nosniff`, `X-Frame-Options: DENY` and a referrer policy.
- `VITE_SKIP_AUTH` works only on the dev server.

## Not needed

- **Image formats and lazy loading:** the only image is one SVG icon.
- **Virtual scrolling:** a trip has at most 15 stops, and the trip list has at most 200 small cards.
- **More memoization:** no slow render was found that would justify it.

## Remaining issues

- Stops that are not saved as a trip are lost on reload.
- There is no Content-Security-Policy. It needs testing with real Clerk sign-in.
- MapLibre is large (276 KB gzip). It loads only on pages with a map.
- Photon's public server has fair-use limits and no uptime guarantee.
- The frontend has no automated tests. Its flows are checked by hand.

## Checks

`npm run lint` and `npm run build` pass. The 81 backend tests pass (`npm test` in `backend`).
