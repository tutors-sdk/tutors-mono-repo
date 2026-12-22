# Whiteboard Guide

Tutors supports collaborative whiteboards powered by [Excalidraw](https://excalidraw.com/) and [Supabase Realtime](https://supabase.com/docs/guides/realtime). Whiteboards can be embedded in courses as learning objects or accessed from the course toolbar for freeform collaboration.

## Whiteboard Learning Object

Course authors can add whiteboard LOs to any topic by including an `.excalidraw` file. When a student navigates to a whiteboard LO, they see a read-only SVG rendering of the diagram.

### Toolbar Controls

A toolbar sits above the whiteboard with three controls:

| Button | Description |
|--------|-------------|
| **Edit** | Switches from read-only SVG view to the full Excalidraw editor. Shared rooms collaborate through Supabase Realtime; personal rooms save privately. Click again to return to view mode. |
| **Personal / Shared** | Visible in edit mode only. Toggles between a personal whiteboard (unique to the current user) and a shared whiteboard (all users collaborate on the same canvas). Uses a lock/unlock icon. Switching reloads the editor into the other room. |
| **Fullscreen**        | Expands the whiteboard to fill the browser viewport.                                                                                                                                                                                         |

### View Mode vs Edit Mode

- **View mode** always renders the course author's original `.excalidraw` file as a static SVG. This is the canonical reference content.
- **Edit mode** persists edits to `whiteboard_scenes` through the reader's `/api/whiteboard` route. Shared boards also sync through a public Supabase Realtime channel. Personal boards never join that channel; their stored room is derived from the session, so only its owner can read or overwrite it (Rule 0068). Saving needs a signed-in student; an anonymous visitor can draw and export but nothing is saved.
- Switching from edit back to view returns to the original course content. This is intentional — the course author's whiteboard is the reference, and collaboration edits live separately.

### Personal vs Shared

- **Personal** (lock icon): Each user gets their own stored scene. Edits stay in the browser until the authenticated save; no public Realtime channel is joined.
- **Shared** (unlock icon, green): All users connect to the same channel. Edits are visible to everyone in real time, with remote cursors showing collaborator positions.

Who may save and read a shared board: a shared board belongs to a published course and is open to whoever that course lets in. For a course open to everyone, any signed-in student saves it and anyone reads it; for a course that needs sign-in and has a whitelist (`auth: 1` in `properties.yaml`, `whitelist` in `enrollment.yaml`), only its educators, the `PRIVATE_TUTORS_ADMINS` and the whitelisted students save or read it. The reader's server answers 404 for a course it cannot find published, 401 or 403 for someone the course does not admit (Rules 0893, 0894). Shared boards are a student collaboration space, so saving one is not an educator permission.

Who may save a personal board: its owner, signed in, for a published course that admits them, the same courses whose shared boards they may use (Rule 0917). A login holds at most 50 personal boards (`MAX_PERSONAL_WHITEBOARDS` in `src/apps/reader/src/lib/server/api/store.ts`). A personal board is one per whiteboard learning object, and a course has a handful, so the limit covers many courses; with the 4 MiB limit on one save, it bounds what one login stores at 200 MiB. A save of a board the student already holds always succeeds; a new one past the limit is answered 409 and not stored (Rule 0918).

Stored room IDs encode every part, so no two courses, learning objects or owners share a room (Rule 0895):
- Personal: `wb-personal:{encodedCourseId}:{encodedRoute}:{encodedUserId}` (stored scene only)
- Shared: `wb-shared:{encodedCourseId}:{encodedRoute}`

The Realtime channel a shared editor joins is still named `wb:wb-{courseId}-{route}`, with the route's other characters replaced by `-`.

## Course Whiteboard (Toolbar Button)

A whiteboard icon in the main course toolbar opens a fullscreen Excalidraw editor overlay. This is a per-course collaborative whiteboard for freeform use — not tied to any specific learning object. It has the full Excalidraw toolset, so students and tutors can draw, add text and shapes, and import images.

- Opens as a fullscreen overlay with a **Close** button (also supports Escape key)
- Connects to a shared channel: `wb-{courseId}-shared`
- Shown on course pages on desktop only (hidden below the `md` breakpoint)
- **Opt-in**: the button only appears when the course enables it (see below)
- Edits are shared live between everyone who has the overlay open. The overlay does not save the board to `whiteboard_scenes`, so closing it or reloading the page clears the board, and someone joining later starts from an empty canvas. (Whiteboard learning objects do save their edits; see [View Mode vs Edit Mode](#view-mode-vs-edit-mode).)

### Enabling the course whiteboard

Add the `whiteboard` property to the course's `properties.yaml`:

```yaml
whiteboard: 1
```

The value must be the number `1`. Any other value, including `true` or `"1"`, leaves the button hidden, as does omitting the property. The flag applies to the toolbar button only; whiteboard learning objects do not need it.

## Architecture

### Components

| Component                 | Location                        | Role                                                                              |
| ------------------------- | ------------------------------- | --------------------------------------------------------------------------------- |
| `WhiteboardViewer.svelte` | `src/ui/components` | Renders whiteboard LOs with view/edit/fullscreen controls, handles DB persistence |
| `WhiteboardButton.svelte` | `src/ui/navigation` | Toolbar button that opens the course-level whiteboard overlay                     |
| `excalidraw-viewer.html`  | `src/apps/reader/static`            | Standalone HTML that renders Excalidraw scenes as static SVG                      |
| `excalidraw-editor.html`  | `src/apps/reader/static`            | Standalone HTML with full interactive Excalidraw + Supabase Realtime sync         |
| `whiteboard_scenes`       | Supabase table                  | Persists scene elements, app state, and files per room                            |

### Communication Flow

```
WhiteboardViewer.svelte
  │
  ├── View mode: iframe posts "viewer-ready", parent replies postMessage("load-scene")
  │              → excalidraw-viewer.html
  │
  └── Edit mode: iframe posts "editor-ready", parent replies postMessage("init-editor")
                 → excalidraw-editor.html
                      │                              │
                      │                              └── Supabase Realtime channel (wb:{roomId})
                      │                                    │
                      │                                    ├── broadcast: scene-update (element-level merge)
                      │                                    ├── broadcast: cursor-update (ephemeral relay)
                      │                                    └── presence: user tracking (join/leave)
                      │
                      └── postMessage("scene-changed") ← iframe notifies parent
                            │
                            └── Debounced upsert → whiteboard_scenes table
```

### Real-time Collaboration

The editor iframe (`excalidraw-editor.html`) uses Supabase Realtime for collaboration:

- **Scene sync**: Batches element changes and sends them at most once every 250 ms via the `scene-update` event, so a long drag still reaches peers. Elements are merged by ID using Excalidraw's version numbers (higher version wins).
- **Cursor sync**: Coalesces pointer positions into one `cursor-update` broadcast per interval, preserving the final position. Each broadcast is delivered to every other editor, so the interval grows with the room: 100 ms up to 3 participants, 250 ms up to 6, 500 ms up to 8, and no cursor broadcasts above 8 (Presence still shows who is there). A pointer that has moved less than 4 px with the same button since the last broadcast is not sent. Cursor colors are deterministically assigned from the user's ID. Pending scene and cursor timers are cleared and the channel is removed when the editor unmounts.
- **User tracking**: Uses Supabase Presence to track active collaborators. When a user disconnects, they are automatically removed from the presence state.
- **Solo rooms**: Scene and cursor broadcasts stop when no other editor is present; local scene saving continues. Skipped scene deltas retain the latest version of each element, including deletions, and are sent once when a peer appears in Presence. Each editor uses a distinct presence key, so two tabs belonging to the same user still collaborate.
- **Persistence**: The parent Svelte component listens for `scene-changed` postMessages from the iframe and debounces writes to the `whiteboard_scenes` table. Each `scene-changed` carries the scene's `elements` and Excalidraw's `files` map (an image's bytes, keyed by the `fileId` of the image element that shows it), taken from the same change; the editor also posts when only the file map gains an entry, since an image's file can load after its element. `whiteboard-scene.ts` beside the component writes every file the elements reference, taken from the message, then from the scene the editor was opened with, then from the files already stored, so an editor that never received an image's bytes (a peer in a shared room, whose broadcasts carry elements only) does not erase them. The merge with the stored files is done by the database function `save_whiteboard_scene` (`operate/supabase/migrations/20261216190100_save_whiteboard_scene.sql`) in the same statement as the upsert, so two saves that overlap cannot overwrite each other's images. A save whose elements or files are malformed, or whose row is over 4 MiB of JSON (Excalidraw caps one image at 2 MiB; the reader checks what it sends and the function checks the stored total), is not written: the last saved scene stays, and the status line says the changes could not be saved. `WhiteboardViewer.svelte` keeps a single `message` listener for its lifetime (it must keep receiving `scene-changed` after `editor-ready`) and ignores messages that do not come from its own iframe. The iframe is recreated when the mode or the personal/shared room changes, so each room starts with a fresh `editor-ready` handshake.
- **Same origin only**: the parent and both iframe pages accept messages only from the reader's own origin and post only to it (never `"*"`).
- **Appearance**: `load-scene` and `init-editor` carry `theme` (`"light"` or `"dark"`, the reader's appearance). The viewer renders its SVG with Excalidraw's dark export and the editor opens in Excalidraw's dark theme. When the reader's appearance changes, the parent posts `set-theme` and the open iframe follows without reloading.

### Excalidraw Loading

Both viewer and editor HTML files load Excalidraw from `esm.sh` via importmap — no bundling required. The editor additionally loads `@supabase/supabase-js`, pinned to the version the workspace uses, for real-time connectivity.

## Development

### Running Locally

```bash
pnpm dev
```

Whiteboard collaboration requires a running Supabase instance with the `whiteboard_scenes` table created (created by `operate/supabase/migrations/20261017000000_create_whiteboard_scenes.sql`) and the `save_whiteboard_scene` function from `operate/supabase/migrations/20261216190100_save_whiteboard_scene.sql` applied. Without real Supabase credentials the view mode and the Excalidraw editor still load and draw; only the real-time sync and saving are unavailable.

To try a whiteboard against a course on your machine, generate one that contains a `whiteboard-*` folder, serve its `json/` output over HTTP with CORS enabled, and open `/whiteboard/localhost:<port>/<topic>/<whiteboard-folder>` on the reader (add `whiteboard: 1` to the course's `properties.yaml` to see the toolbar button). The reader treats a `localhost` course id as plain HTTP, but the generator writes the `.excalidraw` URL into `tutors.json` as `https://{{COURSEURL}}/...`, so when serving over plain HTTP change that prefix to `http://` in the generated `tutors.json`.

### Environment Variables

Whiteboard collaboration uses the same Supabase env vars as the rest of the platform:

| Variable                   | Purpose                    |
| -------------------------- | -------------------------- |
| `PUBLIC_SUPABASE_URL`      | Supabase project URL       |
| `PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous API key |

### Contract Tests

Whiteboard message schemas are validated by contract tests in `tests/contract/realtime/whiteboard-protocol.contract.test.ts`. These cover all broadcast message types and the postMessage protocol between parent and iframe.

```bash
pnpm test:contract
```

## Creating Whiteboard Content

To add a whiteboard LO to a course:

1. Create a folder with a `whiteboard-` prefix inside a topic (e.g., `topic-01/whiteboard-design`)
2. Add an `.excalidraw` file (create one at [excalidraw.com](https://excalidraw.com/) and export as `.excalidraw`)
3. Add a `properties.yaml` with title and optional icon
4. Build the course with `npx tutors build`

The whiteboard will appear in the course with the Excalidraw diagram rendered as SVG, and students can enter edit mode for collaboration.
