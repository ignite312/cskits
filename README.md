<div align="center">

<img src="app/icon.svg" alt="" width="72">

# CSKits

**PDF and photo tools that run in your browser. Your files never leave your device.**

[Open CSKits](https://kits.srijonproyash.com) · [Tools](#tools) · [Privacy](#privacy) · [Run it yourself](#run-it-yourself) · [Report a problem](https://github.com/ignite312/kagojkit/issues)

<a href="https://kits.srijonproyash.com"><img src="docs/home.webp" alt="The CSKits home page: a large Choose files button, a button that switches to Bangla, and all the PDF, photo and code tools listed below" width="880"></a>

</div>

CSKits gets documents and photos ready to send: pick pages out of a PDF, join several files into one, fit a file under an upload limit, or make a photo the exact size a form asks for. It also turns a folder of code into a contest notebook that is ready to print. There is no account and nothing to install. Drop a file on the home page and it suggests the tools that suit it.

Everything is in English and in Bangla (বাংলা). The button at the top of every page switches between them and remembers the choice. Page numbers and sizes can be typed in either kind of digits.

## Tools

### PDF

| Tool | What it does |
| --- | --- |
| [Extract pages](https://kits.srijonproyash.com/extract) | Press the pages you want or type `1-3, 5`. Save them as one PDF, or one PDF per page. |
| [Merge & arrange](https://kits.srijonproyash.com/merge) | Join PDFs and photos. Drag pages into order, turn, repeat or remove them, and undo. |
| [Scan to PDF](https://kits.srijonproyash.com/scan) | Turn phone photos of notes into clean, straight pages. It finds the paper, takes the shadows away and brings out faint pencil. |
| [Make a PDF smaller](https://kits.srijonproyash.com/compress) | Choose a quality level, or a limit such as 200 KB. Compare before and after side by side. |
| [Fill & sign](https://kits.srijonproyash.com/fill-and-sign) | Type in the boxes of a form, or put words, ticks and dates anywhere on a page. Draw your signature, type it, or lift it from a photo. |
| [PDF to pictures](https://kits.srijonproyash.com/pdf-to-pictures) | Save pages as JPG or PNG, sharp enough for a screen or for print. |
| [Page numbers & watermark](https://kits.srijonproyash.com/page-numbers) | Number the pages in English or Bangla digits, or mark each one with your words or a picture. |
| [Several pages on one sheet](https://kits.srijonproyash.com/pages-per-sheet) | Print 2, 4, 6, 9 or 16 pages on each sheet of paper, with text still sharp. |
| [Add or remove a password](https://kits.srijonproyash.com/password) | Lock a PDF with AES-256, or take off a password you know. The password never leaves your device. |

### Photo

| Tool | What it does |
| --- | --- |
| [Resize & crop](https://kits.srijonproyash.com/photo) | Set the size in pixels, mm, cm, inches or percent, and crop to any shape. |
| [Passport & form photo](https://kits.srijonproyash.com/form-photo) | Start from a ready size, stay under a KB limit, and make a print sheet on A4 or 4 × 6 inch paper. |
| [Change background](https://kits.srijonproyash.com/background) | White, any colour, blurred, another photo, or none. Touch up the outline with a brush. |
| [Make photos smaller](https://kits.srijonproyash.com/smaller-photos) | Shrink several photos at once and keep their width and height where possible. |
| [Text from a picture](https://kits.srijonproyash.com/text-from-picture) | Copy printed Bangla and English out of photos and screenshots. It straightens the page first and points at the words it is not sure of. |

Ready sizes include Bangladeshi job form photos and signatures, 35 × 45 mm passport photos, US visa photos and 2 × 2 inch photos. Requirements change, so check the form before you send.

### Code

| Tool | What it does |
| --- | --- |
| [Contest notebook](https://kits.srijonproyash.com/notebook) | Turn a folder of code into the printed notebook that programming contests allow: sections, contents with links, colours and one to four columns. |

Add a folder, files, a zip or pasted code, then rename, drag, edit or leave out what you like while the real pages show beside it. It tells you when there are more pages than your contest allows, and can find the code size that fits. Notes in Markdown and LaTeX are printed with their formulas. Save the project to carry on later.

<p align="center">
<a href="https://kits.srijonproyash.com/merge"><img src="docs/merge.webp" alt="Merge &amp; arrange on a computer: nine numbered pages from a PDF and a photo, with buttons to move, turn, repeat or remove the chosen page" width="73%"></a>
<a href="https://kits.srijonproyash.com/merge"><img src="docs/merge-phone.webp" alt="The same pages in Merge &amp; arrange on a phone-sized screen" width="24.5%"></a>
<br><em>Merge &amp; arrange on a wide screen and a narrow one</em>
</p>

## Privacy

- **Files stay on your device.** All the work happens in the browser. The app has no upload endpoint and no account system.
- **Other sites are blocked.** A [content security policy](next.config.js) stops the page from loading code from other sites or sending requests to them.
- **Everything it needs comes from the same address.** The PDF reader, the text reader, the font and the model that finds people are all served by the app itself.

## Run it yourself

You need [Node.js](https://nodejs.org) 20.19 or later, or 22.12 or later.

```bash
git clone https://github.com/ignite312/kagojkit.git
cd kagojkit
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). No environment variables are needed.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run build` | Makes the production build |
| `npm start` | Serves the production build |
| `npm test` | Runs the unit and screen tests |
| `npm run lint` | Checks the code style |
| `npm run typecheck` | Checks the types |

`dev` and `build` first copy the files of the PDF reader and the text reader from `node_modules` into `public/vendor`. They also download the Anek Bangla and Galada fonts from Google Fonts, so that step needs an internet connection. Visitors to the site never contact Google.

## How it is built

| Part | Made with |
| --- | --- |
| App | [Next.js](https://nextjs.org) 15, [React](https://react.dev) 19, TypeScript, plain CSS |
| Reading and drawing PDFs | [PDF.js](https://mozilla.github.io/pdf.js/) |
| Building and editing PDFs | [pdf-lib](https://pdf-lib.js.org) |
| The contest notebook | [fontkit](https://github.com/foliojs/fontkit) for Bangla letters and [MathJax](https://www.mathjax.org) for formulas, each loaded only when a notebook needs it |
| PDF passwords | [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib), loaded only when a password is added or removed |
| Finding people in photos | Google's [MediaPipe](https://github.com/google-ai-edge/mediapipe) selfie segmenter, run by a small engine in [`person-net.ts`](lib/image/person-net.ts) |
| Reading text in pictures | [Tesseract.js](https://github.com/naptha/tesseract.js) with its Bangla and English data, about 6 MB that is fetched when the first picture is read and then kept in the browser |
| Tests | [Vitest](https://vitest.dev) and [Testing Library](https://testing-library.com) |

```text
app/            one folder per page, plus the home page
  bn/           the same pages in Bangla, served to people who chose it
components/     the screens, a folder for each kind of tool, and the shared parts
hooks/          small React helpers
lib/
  pdf/          open, draw, build and shrink PDFs
  notebook/     read code, colour it, lay out the pages and write the PDF
  image/        decode, crop, cut out, resize and save pictures
  text/         read and tidy the text in pictures
  words/        every word on screen, in English and in Bangla
  tools.ts      the list of tools, and what the home page suggests
public/models/  the model that finds people, with its license
public/fonts/   the fonts printed in the contest notebook, with their licenses
scripts/        copies the files of both readers before dev and build
styles/         base.css for shared parts, tools.css for each screen
tests/          unit and screen tests
workers/        shrinking, scanning and making notebooks run here, so the page stays responsive
```

Tools that do similar work share a screen. The page for each one opens it ready for its job through a `door` prop, so a fix in one place reaches every tool that uses it. Tools for one PDF share their start and their preview.

To change the wording, edit [`en.ts`](lib/words/en.ts) and [`bn.ts`](lib/words/bn.ts). The type check names any line that the Bangla list lacks, and the note at the top of `en.ts` says what a new tool needs.

## Good to know

- **Quality:** *No quality loss* only packs a file better, so the saving is often small. The other levels save pictures again with less detail. Text in a PDF is never turned into a picture, and a file never comes back bigger.
- **Scans:** the paper is found by its edges, so show the whole sheet on a table of another colour. When it isn't found, mark the corners yourself. A curled or folded page is pulled straight at its corners only, so the curve stays.
- **Text from pictures:** printed text reads well. On our test pages, 97 to 100 of every 100 letters came out right from clean Bangla and English pages and screenshots, and 95 to 100 from slanted, shaded photos. Lines that mix both languages can drop to 90. Handwriting mostly comes out wrong, above all in Bangla. Check names and numbers.
- **Cut-outs:** the automatic cut-out looks for a person, and loose hair may need the brush. When nobody is in the photo, it takes away a plain background instead.
- **Forms:** form fields keep their look after extracting or merging, but can no longer be filled in. *Fill & sign* makes the boxes you filled in part of the page, and leaves the others open.
- **LaTeX notes:** the contest notebook reads headings, lists, bold, italics, code and most math. It is not a full LaTeX, so your own macros, packages, tables and pictures are not supported. What it doesn't know is printed as written, and the entry gets a mark so that you can check it.
- **Printed code:** the notebook's fonts hold Latin, Greek, Cyrillic, Bangla and most signs. Other letters, such as Chinese or emoji, print as a box, and the entry gets a mark.
- **Signatures:** *Fill & sign* adds a picture of your signature. It is not a digital signature with a certificate that software can check. Changing a PDF that has one of those breaks it, and the app warns you.
- **Pages on one sheet:** form answers and notes are printed with the page, but links can no longer be pressed.
- **Watermarks:** they tell people what a copy is for. A PDF editor can still take one off.
- **Locked PDFs:** take the password off first. You need to know it: nothing here guesses passwords, and a lost one cannot be recovered.
- **HEIC photos:** these open only in browsers that can read them, such as Safari.

## Credits

The person finder uses the weights of Google's MediaPipe selfie segmenter, under the [Apache License 2.0](public/models/LICENSE.txt). [NOTICE.txt](public/models/NOTICE.txt) says what was changed.

Text in pictures is read by [Tesseract](https://github.com/tesseract-ocr/tesseract) and its language data, under the Apache License 2.0.

The contest notebook is printed in the [DejaVu](https://dejavu-fonts.github.io) fonts and [Noto Sans Bengali](https://github.com/notofonts/bengali). [NOTICE.txt](public/fonts/notebook/NOTICE.txt) says what was changed.

## License

CSKits is free to use, change and share under the [MIT License](LICENSE), as long as the copyright notice stays with it. Copyright © 2027 Emon Khan.

That covers the app's own code. The person finder in `public/models`, and its description in `lib/image/person-graph.json`, stay under the Apache License 2.0. The fonts in `public/fonts` stay under [their own](public/fonts/notebook/NOTICE.txt). The packages that `npm install` adds and the Anek Bangla and Galada fonts keep their own licenses.
