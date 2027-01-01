# KagojKit

Get papers and photos ready to send, in the browser. Nothing is uploaded.

## Tools

| Tool | What it does |
| --- | --- |
| **Extract pages** | Pick pages from one PDF by pressing them or typing `1-3, 5`. Save one PDF or one per page. |
| **Merge & arrange** | Mix PDFs and pictures, drag pages into order, turn, repeat or remove them, and undo. |
| **Make smaller** | Shrink PDFs and pictures, or ask for a size such as "under 200 KB". Compare before and after. |
| **Photo studio** | Crop to exact pixels, mm or inches, lock the shape, change the background, stay under a form's KB limit, and print a sheet of copies. |

The home page takes any file and suggests the tools that suit it. After saving, the next tool opens with the file already in it.

### About quality

- **No quality loss** packs a file better and leaves every pixel as it was. Often that saves only a little.
- **Looks the same** and **Smallest** save pictures again, so some detail goes. Text in PDFs is never turned into pictures.
- A file never comes back bigger than it went in.

### Known limits

- The person cut-out finds people only. Loose hair needs a touch with the brush.
- PDFs locked with a password have to be unlocked first.
- Form fields in a PDF keep their look after extracting or merging, but can no longer be filled in.
- HEIC photos open only in browsers that can read them, such as Safari.

## Setup

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm run build && npm start   # the real thing
npm test                     # unit and screen tests
npm run lint
npm run typecheck
```

`dev` and `build` first copy the PDF reader's files from `node_modules` into `public/vendor`, so the site never loads code from elsewhere. The build needs to reach Google Fonts once; visitors do not.

## Structure

```
app/            one folder per tool, plus the home page
components/
  shell/        header, and passing files from one tool to the next
  ui/           shared parts: drop circle, choices, page viewer
  extract/  merge/  compress/  photo/
lib/
  pdf/          open, draw, build and shrink PDFs
  image/        decode, crop, cut out, resize and save pictures
styles/         base.css for shared parts, tools.css for each screen
workers/        shrinking runs here, so the page stays quick
public/models/  the small person finder, with its licence
tests/
```

## Privacy

Files stay on the device. `next.config.js` also sends a content security policy that stops the page from contacting any other site.

## Made with

Next.js 15, React 19, TypeScript, pdf.js and pdf-lib. The person finder is Google's MediaPipe selfie segmenter (Apache-2.0), run by a small piece of code in `lib/image/person-net.ts`.
