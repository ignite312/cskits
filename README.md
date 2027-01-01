# KagojKit

PDFs and photos, ready to send. Everything runs in the browser and nothing is uploaded.

## Tools

**PDF**

| Tool | Page | What it does |
| --- | --- | --- |
| Extract pages | `/extract` | Press pages or type `1-3, 5`. Save one PDF, or one per page. |
| Merge & arrange | `/merge` | Mix PDFs and photos, drag pages into order, turn, repeat or remove them, and undo. |
| Make a PDF smaller | `/compress` | Four levels, or a size such as "under 200 KB". |
| PDF to pictures | `/pdf-to-pictures` | Save pages as JPG or PNG, for a screen or for print. |

**Photo**

| Tool | Page | What it does |
| --- | --- | --- |
| Resize & crop | `/photo` | Exact pixels, mm, inches or percent, with the sides locked together or free. |
| Passport & form photo | `/form-photo` | Ready sizes for job forms, passports and visas, a KB limit, and print sheets. |
| Change background | `/background` | White, any colour, blurred, another photo, or none. |
| Make photos smaller | `/smaller-photos` | The same shrinking as for PDFs, several photos at once. |

Every tool shows the finished result before you save it. The home page takes any file and suggests the tools that suit it, and after saving, the next tool opens with the file already in it.

Eight tools run on four screens, so nothing is built twice: each page opens its screen at the right place through a `door` prop. The list itself lives in `lib/tools.ts`.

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
app/            one folder per page, plus the home page
components/
  shell/        header, and passing files from one tool to the next
  ui/           shared parts: icons, drop circle, tabs, tiles, save bar, page viewer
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
