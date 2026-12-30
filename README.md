# W.A.L.L. — Walls, Areas, Lengths & Layouts

手機上畫建築平面圖的網頁 App：畫牆、門窗、柱、樑，擺傢俱，自動黏合與分割，標尺寸與面積，一鍵 3D 預覽，匯入 CAD／SketchUp 檔。

## 電腦版

執行 `start.cmd`，瀏覽器會開啟 http://localhost:5566 。第一次要附上雲端網址：

```
start.cmd https://你的網址.workers.dev
```

電腦版啟動時與每 6 小時會從 GitHub 更新。備份資料夾在「設定 → 定時備份到電腦」指定，本機設定存在 `.local/`，不會進版本控制。

## 開發

```
npm install
npx wrangler d1 migrations apply wall-db --local
npx wrangler dev --port 8787   # API
npm run dev                    # 畫面，5567 埠
npm test
npm run deploy                 # 測試、建置、部署到 Cloudflare
```

- `src/core/`：幾何、吸附、單位、底圖轉牆（純函式，有測試）
- `worker/`：同步 API 與每日快照（Cloudflare Workers + D1）
- `desktop/`：電腦版伺服器與定時備份
