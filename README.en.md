<img src="public/icon-192.png" alt="W.A.L.L. icon" width="96">

# W.A.L.L.

**W**alls, **A**reas, **L**engths & **L**ayouts

[繁體中文](README.md) | English

<img src="docs/intro.en.png" alt="W.A.L.L. introduction: free floor plans, and your data stays yours. Draw on your phone, add floors, stairs and furniture, see it in 3D, and keep plans on your devices and in your own Cloudflare account." width="600">

**A free floor plan app that keeps your drawings in your own storage.**

Draw architectural floor plans on your phone, see them in 3D with one tap, and carry on at your computer. W.A.L.L. is a web app you add to your home screen, and it works offline. The interface is available in English and Traditional Chinese; switch in Settings.

## Free

- Every feature is free to use. There is no paid version and there are no ads.
- The code is open source under the [MIT License](LICENSE): free to use, change and share.
- The free plans of Cloudflare and GitHub are enough.
- On Cloudflare's free plan, going over the [daily limits](https://developers.cloudflare.com/workers/platform/pricing/) only pauses syncing until they reset. It doesn't cost you anything.

## Your data stays yours

- **In your own account**: everyone sets up their own copy. Plans and sync codes stay on your devices and in your own Cloudflare account; the author cannot see them.
- **Backed up where you choose**: iCloud Drive, Google Drive, your phone or your computer.
- **Yours to take away**: each plan can be saved as a `.wall` file that you keep and reopen whenever you like.
- **Imported originals are not uploaded**: CAD, SketchUp and other source files stay on your device.

**[Set up your own copy](docs/self-hosting.md)**

## What it does

- **Walls**: drag to draw or type the length and angle, and set thickness and height. Walls join and split by themselves, and corners can be set to any angle.
- **Doors, windows, columns and beams**: place, resize, rotate and copy with corner handles.
- **Furniture**: about 170 pieces for living room, kitchen, bedroom, kids, study, bathroom, appliances, leisure and outdoors, all in plan and 3D, and you can change their size.
- **Floors and stairs**: add floors above or a basement, and reuse the walls you already drew. Stairs come in straight, L-shaped, U-shaped, curved, spiral and other styles, and the app works out the height and depth of each step.
- **Dimensions and areas**: engineering-style dimension lines you can pull away from the object. Lengths in cm, m, mm or Taiwan feet; areas in m² or ping.
- **3D preview**: one tap, with a compass and natural light by place, season and time of day.
- **Import**: DXF, DWG, SKP, GLB, OBJ, STL and DAE. Original files stay on your device.
- **Multiple plans**: keep as many as you need and switch between them.
- **Updates on your terms**: when a new version is published here, the app shows what changed and lets you update now or later.

## Automatic backup

| Where you use it | How it backs up |
| --- | --- |
| iPhone, iPad | A daily automation in Apple's Shortcuts app saves all plans to the folder you choose. The steps are in the app's settings. |
| Android, or Chrome and Edge on a computer | Choose a folder once in the settings. Plans are saved there while the app is open. |
| Windows desktop version | Choose a local, iCloud Drive or Google Drive folder. Plans are saved as you edit, and scheduled backups keep older copies. |

## Windows desktop version

You need [Git](https://git-scm.com/download/win) and [Node.js 22](https://nodejs.org/). Clone this repository, then run the following once with the address of your own copy:

```
start.cmd https://<your-address>.workers.dev
```

After that, open `start.cmd`. It runs at http://localhost:5566 and is only reachable from the same computer. Local settings are kept in `.local/`, which is never committed.

## Development

```
npm install
npx wrangler d1 migrations apply wall-db --local
npx wrangler dev --port 8787   # API
npm run dev                    # interface, port 5567
npm test
npm run intro                  # redraw the introduction pictures
npm run release -- "這版改了什麼" --en "What changed"
```

`npm run release` runs the tests and the build, and redraws the introduction pictures in both languages from the current app. Only if everything passes does it raise the version, commit and push. A push to `main` deploys the author's site when the `CLOUDFLARE_API_TOKEN` secret is set; other people's copies wait until their owners choose to update.

| Folder | Contents |
| --- | --- |
| `src/core/` | Geometry, snapping, units and tracing: pure functions with tests |
| `src/` | Editor, 3D view and panels (React, Canvas, three.js) |
| `worker/` | Sync API and daily snapshots (Cloudflare Workers and D1) |
| `desktop/` | Windows desktop server, folder saving and scheduled backups |
| `scripts/` | Release and deployment |

## License

[MIT License](LICENSE). You may use, change and share it, including commercially, as long as you keep the original copyright and license notice. The software is provided as is, without warranty of any kind.
