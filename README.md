# TOCFL Chinese Learning Project

A structured reading and comprehension practice project for preparing for **TOCFL** (*Test of Chinese as a Foreign Language* / 華語文能力測驗 — Taiwan's standardized Chinese proficiency exam, often compared to TOEFL for Chinese).

## Learning Roadmap & Current Goal

- **Current Phase:** Push from **A1 (入門級 / Level 1)** to **A2 (基礎級 / Level 2)**
- **Next Milestone:** Advance from **A2 (基礎級 / Level 2)** to **B1 (進階級 / Level 3)**

### TOCFL 2.0 Vocabulary Scope (Reference)

Based on the official TOCFL 2.0 vocabulary workbook (`各等詞條數(Entry Number)`):

| TOCFL Level | CEFR Equivalent | Sheet Name | New Entries | Cumulative Entries | Status |
| :--- | :---: | :--- | ---: | ---: | :--- |
| Novice 1 (準備級一級) | Pre-A1 | `準備級一級(Novice 1)` | 160 | 160 | Foundation |
| Novice 2 (準備級二級) | Pre-A1 | `準備級二級(Novice 2)` | 234 | 394 | Foundation |
| **Level 1 (入門級)** | **A1** | `入門級(Level 1)` | **347** | **741** | **Current Base** |
| **Level 2 (基礎級)** | **A2** | `基礎級(Level 2)` | **485** | **1,226** | **Active Target** |
| **Level 3 (進階級)** | **B1** | `進階級(Level 3)` | **1,173** | **2,399** | **Next Target** |
| Level 4 (高階級) | B2 | `高階級(Level 4)` | 2,342 | 4,741 | Future |
| Level 5 (流利級) | C1 | `流利級(Level 5)` | 2,776 | 7,517 | Future |

## Vocabulary Source (Excel Base)

The TOCFL Excel vocabulary workbook serves as the **single source of truth** for generating reading practice materials:

- **Primary Sheets:** `準備級一級(Novice 1)` through `流利級(Level 5)` (Traditional Chinese / 繁體中文).
- **Columns Provided:**
  - *Novice 1 – Level 2:* Context (`任務領域`), Vocabulary (`詞彙`), Pinyin (`漢語拼音`), Parts of Speech (`詞類`).
  - *Level 3 – Level 5:* Vocabulary (`詞彙`), Pinyin (`漢語拼音`), Parts of Speech (`詞類`).
- **Additional Reference Sheets:**
  - `各等詞條數(Entry Number)` — official word counts per level.
  - `兩岸常用詞語差異表` — Cross-Strait terminology differences (Taiwan TOCFL vs. HSK / Mainland usage).

> **Tip:** Place the Excel workbook in this project directory (e.g., `tocfl_vocab.xlsx` or the original filename) so scripts or AI sessions can read directly from it.

## Interactive Reading Web App (Desktop & Phone)

Open [`index.html`](index.html) directly in Chrome, Edge, or Safari (no build step required):

- **Load Markdown Lessons:** Automatically loads all lessons listed in `lessons/manifest.json` (and bundled in `app/default-lesson.js`), and lets you import any newly generated `.md` file via **Open `.md`**, **Paste `.md`** (handy on phones), or drag-and-drop. Imported lessons, answers, playback speed, and last opened unit are saved in `localStorage`.
- **Listening-First Hidden Text + Line-by-Line Speech (TTS):** Paragraph text is hidden by default (and automatically re-hides whenever you move to another unit) so you can practice listening first; tap any sentence line to hear it spoken in Traditional Chinese (`zh-TW`) with selectable voice and a playback speed slider (`0.1x`–`2.0x`), use **Show Text / Hide Text** to toggle visibility, or tap **Read All**.
- **Interactive Questionnaire (Listening-First):** Questions and options are also hidden by default (with a **Show Text / Hide Text** button just like the paragraph). Tap any question or any option's `🔊` button to hear it spoken before answering; answer keys stay hidden until you submit your choice.
- **Progressive Unlock:** Vocabulary (tap any word to listen; auto-formatted as cards on narrow phone screens) and Grammar notes stay locked until all questions in the current unit are answered.

### Using on Your Phone (iOS & Android)

The app is mobile-responsive and includes a **PWA manifest** (`manifest.webmanifest`) and **offline Service Worker** (`sw.js`):

1. **Same Wi-Fi (Instant Local Preview):**
   - Double-click **`start-phone-server.bat`** (or run `powershell -ExecutionPolicy Bypass -File .\start-phone-server.ps1`).
   - Open the printed **Phone URL** (e.g., `http://192.168.x.x:8080`) in Safari (iPhone) or Chrome (Android).
2. **Use Anywhere + Install to Home Screen (Offline PWA):**
   - Deploy this folder to any free static HTTPS host (such as **GitHub Pages**, **Cloudflare Pages**, or **Netlify Drop**).
   - Open the HTTPS URL on your phone:
     - **iPhone (Safari):** Tap **Share → Add to Home Screen**.
     - **Android (Chrome):** Tap **📲 Install** in the app toolbar (or Chrome menu → **Install app**).
   - Once opened online once, cached lessons work **offline**.
3. **Adding New Lessons:**
   - Place new `.md` files in `lessons/` and run `powershell -ExecutionPolicy Bypass -File .\scripts\sync-lessons.ps1` to update `lessons/manifest.json` and `app/default-lesson.js` — or import/paste them directly on your phone.

### Adding or Changing Voices (Phone & PC)

Because the app uses each device's built-in browser speech engine (Web Speech API), available Traditional Chinese (`zh-TW`) voices depend on your device (also available in-app via the **`?`** button next to the Voice dropdown):

- **iPhone / iPad (iOS):** Go to **Settings → Accessibility → Spoken Content → Voices → Chinese (Taiwan)** (`設定 → 輔助使用 → 語音內容 → 聲音 → 中文（台灣）`) to download extra/Enhanced voices (*Meijia Enhanced*, *Li-Mu*, *Yu-Shu*), then refresh the page. Make sure the side mute switch is off.
- **Android:** Go to **Settings → Accessibility (or System) → Text-to-speech output → Speech Services by Google (⚙️) → Install voice data → Chinese (Taiwan)** and pick your preferred Taiwan voice variant. *(Chrome still shows 1 `zh-TW` option, but speaks with whichever voice you selected in Android settings.)*
- **Windows PC:** **Microsoft Edge** includes multiple free Natural Taiwan voices (*HsiaoChen*, *YunJhe*, *HsiaoYu*) automatically; additional system voices can be managed under **Settings → Time & language → Speech**.

## Reading Practice Design

Each generated study unit uses vocabulary drawn from the Excel base according to the target level and follows these configurable options:

### Configuration Options

| Option | Default (Current) | Expandable Options |
| :--- | :--- | :--- |
| **Target Level** | A1 → A2 (Novice 1–2 + Level 1 + targeted Level 2) | A2 → B1 (add Level 3), or level-specific focus |
| **Paragraph Length** | **2 sentences** | Optional: 3–4 sentences, 5+ sentences, or short dialogue |
| **Topic / Context (`任務領域`)** | Any (e.g., 日常生活, 旅行, 購物, 飲食, 教育, 工作) | Filter by specific context from the Excel sheet |
| **Script** | Traditional Chinese (TOCFL standard) | Optional Pinyin toggle |

### Required Unit Structure

Every practice unit should include four parts:

1. **Reading Paragraph (閱讀短文)**
   - Written in natural Traditional Chinese using vocabulary strictly aligned with the current level range from the Excel base.
   - Default length: **2 sentences** (expandable on request).
2. **Comprehension Questionnaire (理解測驗)**
   - 2–4 questions (multiple-choice, true/false, or short answer) testing literal comprehension and inference.
   - Collapsible or bottom-placed answer key with brief explanations.
3. **Vocabulary Used (詞彙表)**
   - Lists key words from the paragraph with Pinyin, Part of Speech, TOCFL Level, and English meaning (matching the Excel base).
4. **Grammar Used (文法整理)**
   - Highlights the grammar patterns used in the paragraph, explaining structure and usage with examples from the passage.

---

## Example Study Unit (A1 → A2, 2 Sentences)

### 1. Reading Paragraph
> 這個週末，我打算跟朋友一起去逛夜市。聽說那裡不但很熱鬧，而且小吃也很便宜。

### 2. Comprehension Questionnaire
1. 作者這個週末打算做什麼？
   - A. 在家裡休息
   - B. 跟朋友去逛夜市
   - C. 去學校上課
   - D. 一個人去吃飯
2. 根據短文，為什麼作者想去那個地方？（可複選或簡答）
   - A. 聽說那裡很熱鬧
   - B. 聽說那裡的小吃很便宜
   - C. 聽說那裡離家很近

<details>
<summary>Answer Key</summary>

1. **B** — 「我打算跟朋友一起去逛夜市。」
2. **A, B** — 「聽說那裡不但很熱鬧，而且小吃也很便宜。」

</details>

### 3. Vocabulary Used

| 詞彙 | 漢語拼音 | 詞類 | TOCFL Level | Meaning |
| :--- | :--- | :--- | :--- | :--- |
| 週末 | zhōumò | N | Novice 2 | weekend |
| 打算 | dǎsuàn | Vaux | Level 1 (A1) | to plan to |
| 逛 | guàng | V | Level 2 (A2) | to stroll around / browse |
| 夜市 | yèshì | N | Level 2 (A2) | night market |
| 聽說 | tīngshuō | V | Level 1 (A1) | to hear (it said) that |
| 不但…而且… | bùdàn... érqiě... | Conj | Level 2 (A2) | not only... but also... |
| 熱鬧 | rènao | Vs | Level 2 (A2) | lively, bustling |
| 小吃 | xiǎochī | N | Novice 2 | local snacks / street food |
| 便宜 | piányí | Vs | Novice 1 | cheap, inexpensive |

### 4. Grammar Used

- **Subject + 打算 + Verb Phrase** *(A1)*: Expresses a plan or intention ("plan to ...").
  - *Example:* 我**打算**跟朋友一起去逛夜市。
- **跟 + Person + 一起 + Verb** *(Novice 2 / A1)*: Expresses doing something together with someone.
  - *Example:* **跟**朋友**一起**去逛夜市。
- **不但 + A，而且 + B** *(A2)*: Connects two progressive or reinforcing qualities ("not only A, but also B").
  - *Example:* 那裡**不但**很熱鬧，**而且**小吃也很便宜。
