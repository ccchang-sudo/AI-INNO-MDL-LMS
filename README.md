# AI行銷與流通創新應用｜課程教材網站（類 Moodle・週一班）

純靜態網站，直接掛 GitHub Pages；教師登入後可在網頁上管理教材，不需要再到 GitHub 網頁上傳檔案。

## 一、部署
1. 建立 GitHub 倉庫（公開）。
2. 把本資料夾「裡面所有檔案」（含 `.nojekyll`、`materials/`）上傳到倉庫**根目錄**。
3. Settings → Pages → Deploy from a branch → `main` / `(root)` → Save。
4. 網址：`https://<帳號>.github.io/<倉庫名>/`

## 二、教師登入與管理
- **登入入口只有擁有人知道**：網站上預設看不到任何登入按鈕。要登入時，在網址後面加上 `#teacher`（例如 `https://<帳號>.github.io/<倉庫名>/#teacher`），會直接跳出登入視窗，並讓**這台電腦**的頁首出現「🔑 教師登入」按鈕。其他人的電腦不會出現。
  不想在這台電腦留下按鈕時，在登入視窗按「隱藏此裝置的登入按鈕」即可。
- 登入視窗 → 輸入 GitHub 帳號、倉庫名稱（在 github.io 網址上會自動帶入）、**教師密碼（GitHub Token）**。
- 登入成功後（頁首出現「編輯模式」開關與黑色提示列），在「教材中心」與每週頁面可以：
  - ＋新增教材：上傳檔案（25MB 內）、貼連結（Google Drive / YouTube…）、寫文字說明
  - ✎ 編輯標題／說明／所屬週次、更換檔案；↑↓ 調整順序；🗑 刪除（檔案一併從倉庫刪除）
  - 「顯示／隱藏」單項教材；每週「全部顯示／全部隱藏」；「隱藏此單元」
  - 📢 新增、隱藏、刪除公告
  - 關閉「編輯模式」即可預覽學生看到的畫面
- 學生看不到登入按鈕，也不需登入，只能瀏覽、下載、標記「完成」（只存在自己的瀏覽器）。沒有 Token 的人無法修改任何東西。
- 變更會自動提交到倉庫（`data/course.json`、`materials/`），學生端約 1–2 分鐘後（GitHub Pages 重新發布）看到更新。
- 預設只有「授課大綱」與一則歡迎公告開放，其餘範本全部隱藏，由你依進度開放。

### 取得教師密碼（Token，1 分鐘）
GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token  
- **Repository access：Only select repositories → 勾選本課程倉庫**（不要用預設的 Public repositories (read-only)）  
- **Permissions → Repository permissions → Contents：Read and write**（預設是 No access，一定要改）  
- Expiration 選夠長的期限（例如 90 天）。複製後貼到登入視窗。  
- Token 只存在你的瀏覽器（勾「記住」存 localStorage，否則只在本次瀏覽期間），不會寫進網站。  
- 助教／共同授課老師：把對方加為倉庫 Collaborator（Write），對方用自己的 Token 登入。

### 登入後仍無法修改？
登入時系統會「實際測試寫入」，失敗會直接告訴你原因；登入後也可按最上方黑色列的「🩺 檢查權限」逐項診斷。最常見：
1. **Token 只有讀取權限**：Repository access 沒選到本倉庫，或 Contents 不是 Read and write。改好後重新登入。
2. Token 過期、貼錯或前後有空白 → 重新產生。
3. main 分支開了保護規則（要求 Pull Request）→ Settings → Branches / Rules 允許直接推送。
4. 網站檔案不在倉庫根目錄 → 系統會自動偵測；偵測不到請在登入視窗「進階設定」填資料夾（例如 `docs/`）。
5. 更新網站後畫面沒變 → 強制重新整理（Ctrl+F5 / Cmd+Shift+R）。

### 限制（請留意）
- 靜態網站無法在登入前辨識「你是誰」，所以用「隱藏入口 `#teacher` ＋ 裝置標記」控制按鈕顯示；即使有人知道 `#teacher`，沒有你的 Token 也無法登入或修改任何內容。
- GitHub Pages 是純靜態空間，「隱藏」是不在網頁上顯示；倉庫公開，知道 `materials/…`、`downloads/…` 或 `data/course.json` 網址的人仍可讀取。需要嚴格保密的教材，請改用學校教學平台，或只放雲端連結並在雲端設定權限。
- 單檔上傳上限 25MB（大檔請用雲端連結）。
- 兩位教師同時儲存時系統會自動合併重試。

## 三、內容結構
`index.html` 首頁・`syllabus.html` 授課大綱・`weeks.html` 每週進度・`week/NN.html` 各週頁（含該週教材）・`materials.html` 教材中心・`reports.html` 期中期末報告・`ai-rules.html`  
`data/course.json` 教材與公告資料・`materials/` 教師上傳的檔案・`downloads/` 原始範本檔

## 四、自行修改
- 授課教師姓名：文字編輯器開啟 `syllabus.html`，搜尋「請自行填寫」。
- 外觀：`assets/style.css` 最上方 `:root` 變數。
