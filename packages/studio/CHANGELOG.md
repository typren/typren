# @typren/studio

## 0.10.0

### Patch Changes

- 7318eb1: Raise dependency floors: dompurify 3.5.1, jose 6.3.0, next 16.5.0, vue 3.5.47, lucide-react 1.88.0.
- d835d96: Inline rename re-selects the name when its value or kept extension changes while editing.
- Updated dependencies [f8b9cd8]
- Updated dependencies [87fb763]
- Updated dependencies [b96361e]
- Updated dependencies [7318eb1]
- Updated dependencies [0adb6be]
  - @typren/core@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [a2e818c]
- Updated dependencies [f70d428]
  - @typren/core@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [5945da4]
  - @typren/core@0.8.0

## 0.7.2

### Patch Changes

- Updated dependencies [704cbc1]
  - @typren/core@0.7.2

## 0.7.1

### Patch Changes

- a9b8ade: Packages are built with tsdown (Rolldown and Oxc) instead of tsc. The dist layout and exports maps are unchanged and relative specifiers still carry `.js` extensions, so nothing changes for consumers.
- Updated dependencies [7676d5d]
- Updated dependencies [a9b8ade]
  - @typren/core@0.7.1

## 0.7.0

### Minor Changes

- 3e12c15: `clientHost(client, site, uploadPath)` binds `TyprenStudioHost` to the content API's HTTP client, and `STUDIO_SECTIONS` is the default rail it uses, so the local studio and the cloud's connected studio share one wiring.
  
  `EmptyState`, `Skeleton` and `Button` are exported too, so a host's own states around the studio (connecting, unreachable) look like the studio's.
  
  Uploads go through `host.media.upload` when the host provides one, and `clientHost` wires it to the HTTP client, so the connected studio's uploads carry its pairing token instead of failing with 401.
- def96cd: `TyprenStudioHost.exit` (`{ label, onExit }`) gives rail level 0 a Back link to the level above the site, such as the cloud account's Sites overview. Without it level 0 is unchanged.
- 69d7b0b: Fixes found embedding the studio in a Next App Router host. `@typren/studio` and `@typren/studio/ui` now start with `"use client"`, so server components can import `Skeleton`, `Button`, `Card` and the rest. `MediaGrid` renders Delete only with `onDelete` and not `readOnly`, and takes `copyUrl` for the URL its Copy action writes. New `MenuGroup`, `MenuLabel`, `MenuSeparator`, `DialogHeader` and `DialogDescription` exports. The studio's theme choice now also toggles `dark` on `<html>`, so host content follows it.
- 2d7cd2c: `TyprenStudioHost` gains `renderSection(id)`, which paints `host: true` custom sections inside the studio's own panel (without it they still show the "not available" notice), and `sharedMedia`, a read-only second image source the picker switches to beside the site's library.
- f45cc98: The rail's head (lockup or Back) and its content carry `data-typren-rail-head` and `data-typren-rail`, so a host swapping one studio for another, such as a cloud org shell and a site's studio, can slide the same parts with a view transition.
- ebc0fba: `StudioShell` renders the studio's top bar, rail and main panel for a host level with no site, such as a cloud account's Sites, Domains, Billing and Members, so a host never forks the shell for its own pages.
- 46e23fb: Adds `@typren/studio/ui`, the studio's primitives (Button, Input, Select, Dialog, Menu, Card, Avatar, Skeleton, Sheet, TopBarButton and more) for a host app that must look like the studio, and `@typren/studio/tokens.css`, which loads core's `--typren-*` tokens plus shadcn-name aliases onto them so utility classes like `bg-background` resolve to studio tokens. `MediaGrid` takes an optional `extraActions` prop for per-asset host actions beside Copy and Delete.

### Patch Changes

- 43ab99b: Bump `lucide-react` to 1.65.
- Updated dependencies [3467588]
- Updated dependencies [68f90fb]
- Updated dependencies [7f4aa4b]
- Updated dependencies [a4b2d25]
- Updated dependencies [d3d68f0]
- Updated dependencies [8a400b5]
- Updated dependencies [fc02f87]
- Updated dependencies [2a00718]
- Updated dependencies [5d69ee8]
  - @typren/core@0.7.0

## 0.6.0

### Minor Changes

- c1dbf54: The v3 studio. The UI package is now `@typren/studio` (was `@typren/editor`), and its product-sense names say studio: `TyprenEditor` is `TyprenStudio`, with `TyprenStudioProps`, `TyprenStudioHost` and `TyprenStudioSettingsActions`. Neither package had been published, so no alias is kept.
  
  - **Shell.** One app shell for studio local and the cloud dashboard, built from vendored Base UI primitives and the `--typren-*` theme: a collapsible site rail that becomes a drawer on small screens, a top bar with search and a device toggle, a light/dark selector, skeletons that hold the layout while screens load, and one themed confirm dialog.
  - **Pages.** Edit mode runs on the site's persistent page canvas, so page switches, edits and reorders no longer reload the preview, with section outlines drawn inside the page. Pages nest in folders, get a settings popover per rail row and are created from a new-page wizard.
  - **Autosave and Review.** Pages, Navigation, Settings and Style autosave and show when they last saved; hovering shows the version history as a commit timeline. Review lists the saved files waiting to be pushed and pushes one commit per page.
  - **Screens.** Navigation edits the header menu; Style edits colours (with a custom picker), type and shape and restyles the preview as you type; Settings edits the site settings; Assets browses media in folders with drag and drop and a viewer; Templates and the Sections library show saved sections and page templates as the site renders them.
  - **Accessibility.** Fixes from a WCAG 2.2 AA audit: labelled fields, modal viewers, roving focus, one live region for save and push status, 3:1 control edges and reduced-motion support.

### Patch Changes

- Updated dependencies [c1dbf54, ac50d55]
  - @typren/core@0.6.0

## 0.5.4

### Patch Changes

- Updated dependencies [6da1d23]
- Updated dependencies [ddc554b]
  - @typren/core@0.5.4

## 0.5.3

### Patch Changes

- Updated dependencies [a30827e]
- Updated dependencies [5dc7a16]
- Updated dependencies [121d0c1]
- Updated dependencies [5ea6713]
- Updated dependencies [5c11512]
  - @typren/core@0.5.3

## 0.5.2

### Patch Changes

- Updated dependencies [20e0cf5]
- Updated dependencies [2272c4b]
- Updated dependencies [1aa05a6]
- Updated dependencies [e860046]
- Updated dependencies [7489416]
- Updated dependencies [8f9c06e]
  - @typren/core@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies [e78fa80]
- Updated dependencies [d8b5925]
- Updated dependencies [dc12381]
- Updated dependencies [38ee2d8]
- Updated dependencies [8db92cc]
- Updated dependencies [bd91499]
- Updated dependencies [1d632a0]
- Updated dependencies [7183ffa]
  - @typren/core@0.5.1

## 0.5.0

### Patch Changes

- c816b3f: The live-preview iframe is now sandboxed (`allow-scripts allow-forms`, no `allow-same-origin`), so script in
  draft content runs in an opaque origin and cannot reach the editor's session. The editor accepts bridge messages
  only from its own preview frame. A preview route whose code reads `localStorage`/`document.cookie` must tolerate
  those throwing, and fonts served to it need CORS headers.
- Updated dependencies [b0aa508]
- Updated dependencies [d2c9f03]
- Updated dependencies [11b4619]
- Updated dependencies [3e432fe]
- Updated dependencies [07a5280]
- Updated dependencies [52e172a]
- Updated dependencies [1130d81]
- Updated dependencies [e20d2b8]
- Updated dependencies [f5ec0c8]
- Updated dependencies [f5580aa]
- Updated dependencies [b95f3cd]
- Updated dependencies [c6f38fa]
- Updated dependencies [8be319f]
- Updated dependencies [87ec75b]
- Updated dependencies [d054689]
  - @typren/core@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [7e13dc1]
  - @typren/core@0.4.0

## 0.3.3

### Patch Changes

- Updated dependencies [aa2ebce]
  - @typren/core@0.3.3

## 0.3.2

### Patch Changes

- @typren/core@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [ff519d8]
  - @typren/core@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [4a519e8]
- Updated dependencies [fdb04a5]
  - @typren/core@0.3.0

## 0.2.2

### Patch Changes

- Updated dependencies [e7c422f]
  - @typren/core@0.2.2

## 0.2.1

### Patch Changes

- 2a16e28: `CollectionPanel` accepts optional `mode`/`selectedSlug` props and an `onNavigate` callback so a host can control which collection record is open (e.g. a `?record=<slug>&mode=edit` URL), mirroring the existing `onReload` convention. Omitting all three keeps the previous uncontrolled behavior. `SectionShell` and `TyprenEditor` forward the same three as `collectionMode`/`collectionSlug`/`onNavigateCollection`.
- @typren/core@0.2.1
