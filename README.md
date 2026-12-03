# MakeFileEasy

**Convert. Merge. Compress. Done.**

A full-stack document conversion, merging, compression, and automatic Image-to-PDF web application built with **Next.js (TypeScript + Tailwind CSS)** and **Python FastAPI**. Every tool works directly as a guest with no login required.

Created by **Md. Rafiul Islam Akanda** — [ulrafi318@gmail.com](mailto:ulrafi318@gmail.com)

---

## Features

- **Convert Files (6 tools)**
  - Word (`DOC`/`DOCX`) → PDF
  - Word (`DOC`/`DOCX`) → PPTX (Editable slides or exact image-based page layout)
  - PDF → Word (`DOCX`)
  - PDF → PPTX (Hybrid editable text over page graphics; honest fallback for scanned PDFs)
  - PowerPoint (`PPT`/`PPTX`) → Word (`DOCX`) (Editable document or image-based slide layout)
  - PowerPoint (`PPT`/`PPTX`) → PDF
- **Merge Files (3 tools)**
  - Merge PDF, Merge Word (`DOC`/`DOCX`), Merge PowerPoint (`PPT`/`PPTX`)
  - Drag-and-drop reordering, accessible move buttons, and individual removal
- **Compress Files (3 tools)**
  - Compress PDF, Compress Word (`DOC`/`DOCX`), Compress PowerPoint (`PPT`/`PPTX`)
  - Low, Recommended, and High compression levels
  - Honest reporting of original size, final size, bytes saved, and percentage reduced
- **Image to PDF (Automatic Scan & Enhancement)**
  - Supports `JPG`, `JPEG`, `PNG`, and `WEBP`
  - Automatic OpenCV confidence-based document edge detection, perspective correction, shadow reduction, brightness/contrast enhancement, and sharpening
  - Never modifies the original upload; preserves full framing if document edges are not detected reliably
  - Drag-and-drop page reordering, "+ Add More Images", proportional A4 PDF assembly
- **Design & UX**
  - Light Mode, Dark Mode, and System Default theme switcher persisted in `localStorage`
  - Minimal 4-card homepage, sticky navbar with click/Escape dropdowns, responsive mobile navigation
  - Real upload byte progress and real backend processing status polling
- **Security & Privacy**
  - Extension + magic-byte signature validation, OOXML ZIP-bomb checks, upload size limits, per-IP rate limiting
  - Isolated random temporary directories, no path traversal, no server path leaks
  - Originals deleted immediately after processing; outputs purged automatically after `FILE_RETENTION_MINUTES`

---

## Project Structure

```text
makefileeasy/
├── frontend/                   # Next.js 15 + TypeScript + Tailwind CSS v4 (Netlify)
│   ├── app/                    # App Router pages (/, /convert, /merge, /compress, /tools/[slug], /image-to-pdf, /privacy)
│   ├── components/             # Navbar, Footer, ThemeProvider, ToolWorkspace, ImageToPdfWorkspace, CategoryPageView
│   ├── lib/                    # Tool registry, XHR/fetch API client, formatting helpers
│   ├── styles/                 # Global theme tokens and Tailwind config
│   ├── __tests__/              # Vitest + Testing Library tests
│   ├── next.config.ts
│   └── package.json
├── backend/                    # Python FastAPI document-processing service (Render / Railway / Docker)
│   ├── app/
│   │   ├── main.py             # FastAPI app, CORS, security headers, cleanup loop
│   │   ├── config.py           # Environment-based settings
│   │   ├── routers/            # tools.py, images.py, jobs.py
│   │   ├── services/           # convert.py, merge.py, pptx_merge.py, compress.py, scan.py, image_pdf.py, libreoffice.py, verify.py
│   │   └── utils/              # validation.py, storage.py, jobs.py, ratelimit.py, errors.py
│   ├── tests/                  # pytest suite with real generated DOCX, PPTX, PDF, and image fixtures
│   ├── Dockerfile
│   └── requirements.txt
├── netlify.toml                # Netlify build & @netlify/plugin-nextjs configuration
├── render.yaml                 # Render Docker deployment blueprint
├── .env.example                # Documented environment variables
├── .gitignore
└── README.md
```

---

## Local Development

### Prerequisites

- **Node.js 20+** and **npm**
- **Python 3.11+**
- **LibreOffice** (optional locally, required for `Word → PDF`, `PowerPoint → PDF`, legacy `.doc`/`.ppt` inputs, and exact-layout image rendering; pre-installed in `backend/Dockerfile`)
- **Ghostscript** (optional, improves PDF compression alongside PyMuPDF; pre-installed in `backend/Dockerfile`)

### 1. Run the Backend

```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify it is running at `http://localhost:8000/health`.

### 2. Run the Frontend

```bash
cd frontend
npm install
# Optional: create frontend/.env.local with NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

Open `http://localhost:3000`.

### 3. Run Tests

```bash
# Backend tests (real DOCX/PPTX/PDF/image fixtures)
cd backend
pytest -q

# Frontend tests, typecheck, and production build
cd frontend
npm test
npm run typecheck
npm run build
```

---

## Architecture (Browser-First + Netlify Free + Optional Render Free)

MakeFileEasy processes all 13 document & image tools **directly in the user's browser** using `pdf-lib`, `pdfjs-dist`, `jszip`, `docx`, `pptxgenjs`, and HTML5 Canvas — so the website works **100% on Netlify Free (\$0/month)** with zero server upload latency, zero cold starts, and complete privacy (files never leave the user's device).

- **Frontend Hosting**: **Netlify Free** (`netlify.toml` + `@netlify/plugin-nextjs`), which also runs **Google OAuth + Guest Access** via NextAuth.js serverless functions.
- **Optional Python Backend (`backend/`)**: Preserved in this repository with `backend/Dockerfile` and `render.yaml` (`plan: free`) for optional Render Free deployment if you ever want server-side LibreOffice/Ghostscript processing.

### Client-Side Conversion Fidelity Notes

- **Full fidelity in browser**: `Merge PDF`, `Image to PDF` (automatic scan & enhancement), `Compress PDF` (JPEG XObjects + object streams + metadata stripping), `Compress Word (.docx)`, `Compress PowerPoint (.pptx)`, `Merge Word (.docx)`, `Merge PowerPoint (.pptx)`, `Word (.docx) → PPTX`, `PowerPoint (.pptx) → Word`, `PDF → Word`, and `PDF → PPTX`.
- **Best-effort in browser**: `Word (.docx) → PDF` and `PowerPoint (.pptx) → PDF` produce genuine selectable-text PDFs with headings, text, tables, and images, and clearly inform users that custom Office fonts, themes, SmartArt, and exact pagination are simplified.
- **Legacy binary `.doc` / `.ppt` files**: Detected via OLE2 magic bytes and clearly rejected with instructions to re-save as `.docx` / `.pptx`.

## Deployment

### 1. Deploy the Frontend to Netlify Free (Required)

```bash
git init
git add .
git commit -m "Initial commit: MakeFileEasy full-stack app"
git branch -M main
git remote add origin https://github.com/<your-username>/makefileeasy.git
git push -u origin main
```

### 2. Deploy the Backend (Render or Railway)

#### Option A: Render (using `render.yaml`)
1. Go to [render.com](https://render.com) → **New +** → **Blueprint** (or **Web Service** pointing to `backend/Dockerfile`).
2. Connect your GitHub repository.
3. Set the environment variables:
   - `APP_ENV=production`
   - `CORS_ALLOWED_ORIGINS=https://<your-netlify-site>.netlify.app`
   - `MAX_UPLOAD_SIZE=52428800`
   - `FILE_RETENTION_MINUTES=30`
   - `MAX_WORKERS=2`
4. Deploy and copy your backend URL (e.g. `https://makefileeasy-backend.onrender.com`).
5. Verify `https://<your-backend-url>/health` returns `{"status":"ok","libreoffice":true,"ghostscript":true,...}`.

#### Option B: Railway
1. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo**.
2. Set the service **Root Directory** to `backend` (Railway automatically detects `backend/Dockerfile`).
3. Add the same environment variables (`CORS_ALLOWED_ORIGINS`, `APP_ENV=production`, `MAX_UPLOAD_SIZE`, `FILE_RETENTION_MINUTES`).
4. Generate a public domain and verify `/health`.

#### Option C: Docker VPS
```bash
docker build -t makefileeasy-backend ./backend
docker run -d --name makefileeasy-backend \
  -p 8000:8000 \
  -e APP_ENV=production \
  -e CORS_ALLOWED_ORIGINS="https://<your-netlify-site>.netlify.app" \
  -e MAX_UPLOAD_SIZE=52428800 \
  -e FILE_RETENTION_MINUTES=30 \
  makefileeasy-backend
```

### 3. Deploy the Frontend to Netlify

1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import an existing project** → **GitHub**.
2. Select your `makefileeasy` repository. Netlify automatically reads `netlify.toml` (`base = "frontend"`, `command = "npm run build"`, `@netlify/plugin-nextjs`).
3. Under **Site configuration → Environment variables**, add:
   - `NEXT_PUBLIC_API_URL` = `https://<your-backend-url>` (no trailing slash)
4. Click **Deploy site**.
5. Copy your live Netlify URL (e.g. `https://makefileeasy.netlify.app`) and make sure it is listed in the backend's `CORS_ALLOWED_ORIGINS` variable (redeploy/restart the backend if you update it).

---

## Environment Variables Reference

| Variable | Where | Default | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Frontend (Netlify) | `http://localhost:8000` | Base URL of the FastAPI backend |
| `NEXTAUTH_URL` | Frontend (Netlify) | `http://localhost:3000` | Public URL of the Next.js frontend |
| `NEXTAUTH_SECRET` | Frontend (Netlify) | *(required for auth)* | Random 32+ byte secret encrypting session cookies |
| `GOOGLE_CLIENT_ID` | Frontend (Netlify) | *(optional)* | Google OAuth 2.0 Client ID |
| `GOOGLE_CLIENT_SECRET` | Frontend (Netlify) | *(optional)* | Google OAuth 2.0 Client Secret |
| `CORS_ALLOWED_ORIGINS` | Backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed frontend origins |

### Google OAuth Setup (Optional — Guests Always Have Full Access)

MakeFileEasy uses **NextAuth.js** with the **Google OAuth 2.0** provider and encrypted HttpOnly JWT session cookies (no Google passwords are ever stored).

1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Configure the **OAuth consent screen** (External, add your app name `MakeFileEasy` and contact email).
3. Click **Create Credentials → OAuth client ID → Web application**.
4. Add **Authorized JavaScript origins**:
   - `http://localhost:3000` (local development)
   - `https://<your-netlify-site>.netlify.app` (production)
5. Add **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-netlify-site>.netlify.app/api/auth/callback/google`
6. Copy the **Client ID** and **Client Secret** into `frontend/.env.local` (and into Netlify's Environment Variables for production):
   ```env
   NEXTAUTH_URL=http://localhost:3000
   NEXTAUTH_SECRET=<generate with: openssl rand -base64 32>
   GOOGLE_CLIENT_ID=<your-client-id>
   GOOGLE_CLIENT_SECRET=<your-client-secret>
   ```
7. Restart the frontend dev server. Users can now **Sign up with Google**, **Log in with Google**, view their profile at `/account`, and **Log out**, while guest users continue to have full access to every tool without registering.
| `MAX_UPLOAD_SIZE` | Backend | `52428800` (50 MB) | Max size per uploaded file in bytes |
| `MAX_TOTAL_UPLOAD_SIZE` | Backend | `157286400` (150 MB) | Max combined upload size per request |
| `FILE_RETENTION_MINUTES` | Backend | `30` | Minutes before generated files are auto-deleted |
| `MAX_WORKERS` | Backend | `2` | Concurrent background processing threads |
| `RATE_LIMIT_UPLOADS_PER_MINUTE` | Backend | `30` | Per-IP upload rate limit |

---

## Known Technical Limitations

1. **Word → PDF, PowerPoint → PDF, and legacy `.doc`/`.ppt` files** require LibreOffice headless on the server. They work automatically in the provided `backend/Dockerfile`, and return a clear `503` message if LibreOffice is not installed locally.
2. **PDF → PPTX**: Pages with a text layer are converted into editable text boxes positioned over the original graphics (substituted fonts may shift spacing slightly if not installed). Scanned PDFs without a text layer are converted to image-based slides and clearly labeled as non-editable.
3. **Word → PPTX & PowerPoint → Word**: Because Word documents and slide decks use fundamentally different layout models, "Editable" mode restructures content (headings, paragraphs, tables, images, speaker notes), while "Exact layout" mode renders pages/slides as images and clearly informs the user that text is not editable.
4. **In-memory job store**: The backend keeps active job and image-session metadata in memory and must run with `--workers 1` (configured in `backend/Dockerfile`). For multi-instance horizontal scaling, replace `JobManager` and `_sessions` with Redis + shared object storage.
5. **Already-optimized files**: If compression cannot reduce a file by at least 1%, MakeFileEasy returns the original file unchanged and reports `0%` reduction honestly.

---

&copy; 2026 MakeFileEasy. All rights reserved.
