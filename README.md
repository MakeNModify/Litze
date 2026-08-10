# Litze

**L.I.T.Z.E** — *Lightweight Interactive Tracing Zone Editor*

A free, browser-based tool for creating clean **wiring diagrams** for electronics and PCBs — not a schematic tool, but a visual aid for documenting how things are actually wired.

![Litze screenshot](docs/screenshot.png)
[Try it here](https://makenmodify.github.io/Litze/) or see "Quick start" on how to run it locally

## Workflow

1. **Load** a photo of your PCB or component layout.
2. **Align** the image to the grid so it matches real-world scale (0.1"/2.54 mm per grid square).
3. **Add components**, draw **wires** between pins, and annotate with **labels** and **text**.
4. **Export** a clean PNG for your documentation, or **save** the project as JSON to keep editing later.

## Features

- **Component import** — drop in a photo, crop it, and define a pin row (count + spacing) to snap wires to
- **Orthogonal wire routing** — click to route Manhattan-style wires, flip bend direction, add/remove bend points
- **Grid snapping** — 0.1" (2.54 mm) base grid with 1x/2x/4x subdivisions, toggle visibility
- **Text & pill labels** — free text annotations and anchored pill-shaped labels (left/right/top/bottom)
- **Color picker** — HSV wheel plus common wire-color presets
- **Undo** — up to 30 steps
- **Copy/paste** components
- **Light & dark mode**
- **Zoom & pan** — scroll to zoom, middle-click drag to pan
- **Save/Load** projects as `.json` (images embedded, nothing uploaded anywhere)
- **Export** diagrams as PNG at 1x/2x/4x resolution

## Quick start

No install, no build step, no dependencies to manage — Litze is a single static HTML page.

1. Download or clone this repository.
2. Open `index.html` in a modern browser (Chrome, Firefox, Edge, Safari).

> First load requires internet access to fetch [Fabric.js](https://fabricjs.com/) from a CDN. After that, the app works fully offline.

If your browser blocks local file access, serve the folder locally instead:

    python -m http.server 8000
    # then open http://localhost:8000

## Keyboard shortcuts

| Key | Action |
|---|---|
| `Esc` | Select mode |
| `W` | Wire mode |
| `T` | Text mode |
| `L` | Label mode |
| `M` | Move mode |
| `R` / `Shift+R` | Rotate selection 90° CW / CCW |
| `Del` / `Backspace` | Delete selection |
| `Ctrl+Z` | Undo |
| `Ctrl+C` / `Ctrl+V` | Copy / paste component |
| `Arrow keys` | Nudge selection one grid step |
| `Shift+↑` / `Shift+↓` | Increase / decrease wire thickness or text size |
| `F` | Flip wire bend direction, or toggle label anchor |
| `C` | Open color picker |
| `G` | Cycle grid subdivision (1x → 2x → 4x) |
| `H` | Toggle grid visibility |
| `D` | Toggle dark mode |
| `I` | Show shortcuts / info |

**Mouse:** scroll to zoom (centered on cursor), middle-click drag to pan, double-click to finish a wire or edit a component/label.

## Save & export

- **Save/Load** writes/reads a self-contained `.json` project file (component images included as base64).
- **Export PNG** renders the diagram at 1x/2x/4x resolution with a white background and grid/handles hidden.

## Tech stack

- [Fabric.js 5.3.1](https://fabricjs.com/) for canvas rendering
- Vanilla JavaScript, HTML, and CSS — no framework, no build tooling

## License

MIT — see [LICENSE](LICENSE).

## Credits

Made by Max aka MakeNModify ([YouTube](https://www.youtube.com/makenmodify) / [Github](https://github.com/makenmodify)), with help from Claude.
If you want to support my, support my local Hack-/Makerspace instead [haxko](https://www.haxko.space)
