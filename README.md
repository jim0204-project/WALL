<img src="public/icon-192.png" alt="W.A.L.L. 圖示" width="96">

# W.A.L.L.

**W**alls, **A**reas, **L**engths & **L**ayouts

繁體中文 | [English](README.en.md)

<img src="docs/intro.png" alt="W.A.L.L. 介紹圖：免費畫平面圖，資料存在自己手上。手機畫圖、加樓層、放樓梯和傢俱，一鍵看 3D，圖面存在你的裝置和你自己的 Cloudflare 帳號。" width="600">

**免費的平面圖 App，圖面存在你自己的地方。**

在手機上畫建築平面圖，一鍵用 3D 查看，回到電腦可以接著畫。W.A.L.L. 是可以加到主畫面的網頁 App，離線也能用。介面有繁體中文與英文，可以在設定頁切換。

## 免費

- 全部功能都能免費使用，沒有付費版，也沒有廣告。
- 程式碼以 [MIT 授權](LICENSE)開放，可以自由使用、修改與散布。
- 需要的 Cloudflare 與 GitHub 帳號，用免費方案就夠。
- 用 Cloudflare 免費方案時，超過[每日額度](https://developers.cloudflare.com/workers/platform/pricing/)只會暫停同步到額度重置，不會產生費用。

## 資料自己存

- **存在你自己的帳號**：每個人架設自己的一份，圖面與同步碼只在你的裝置和你自己的 Cloudflare 帳號裡，原作者看不到。
- **備份到你選的資料夾**：iCloud 雲碟、Google 雲端硬碟、手機或電腦硬碟都可以。
- **檔案可以帶走**：每張圖都能存成一個 `.wall` 檔，自己保管，隨時再打開。
- **匯入的原檔不上傳**：CAD、SketchUp 等原檔只留在你的裝置。

**[開始架設你自己的一份](docs/自己架設.md)**

## 功能

- **牆**：拖曳就能畫，也可以直接輸入長度與角度，可設厚度與高度。牆會自動黏合與分割，轉角可以設成任意角度。
- **門窗、柱、樑**：用四個角的按鈕縮放、旋轉、複製。
- **傢俱**：客廳、餐廚、臥室、兒童、書房、衛浴、家電、休閒、戶外，共 170 種左右，都有平面與 3D，可以改尺寸。
- **樓層與樓梯**：可以往上加樓層或加地下室，沿用原本的牆。樓梯有直梯、L 型、折返、弧形、旋轉等樣式，會算出每階的高度與深度。
- **尺寸與面積**：工程圖樣式的尺寸線，可以拉離物件。長度可用公分、公尺、公釐、台尺，面積可用平方公尺、坪。
- **3D 預覽**：一鍵開啟，有指北針，並可依地點、季節、時間設定自然光線。
- **匯入**：DXF、DWG、SKP、GLB、OBJ、STL、DAE，原檔只留在你的裝置。
- **多個檔案**：可以存很多張圖，隨時切換。
- **更新由你決定**：這裡發布新版時，App 會告訴你改了什麼，你可以選擇更新或稍後。

## 自動備份

| 使用方式 | 備份方式 |
| --- | --- |
| iPhone、iPad | 用內建「捷徑」的每日自動化，把全部的圖存到你選的資料夾。步驟在 App 的設定裡。 |
| Android，或電腦上的 Chrome、Edge | 在設定裡選一次資料夾，之後 App 開著時會自動存進去。 |
| Windows 電腦版 | 選電腦、iCloud 雲碟或 Google 雲端硬碟的資料夾。修改時自動存檔，也可以定時備份並保留舊的版本。 |

## Windows 電腦版

需要 [Git](https://git-scm.com/download/win) 與 [Node.js 22](https://nodejs.org/)。下載這個倉庫後，第一次執行時附上你自己的網址：

```
start.cmd https://<你的網址>.workers.dev
```

之後直接開 `start.cmd`。它在 http://localhost:5566 執行，只有這台電腦連得到。本機設定存在 `.local/`，不會進版本控制。

## 開發

```
npm install
npx wrangler d1 migrations apply wall-db --local
npx wrangler dev --port 8787   # API
npm run dev                    # 畫面，5567 埠
npm test
npm run intro                  # 重做中英文介紹圖
npm run release -- "這版改了什麼" --en "What changed"
```

`npm run release` 會先測試、建置，並用最新畫面重做中英文介紹圖，全部通過才提高版本號、提交並推送。推送到 `main` 後，有設定 `CLOUDFLARE_API_TOKEN` 時會部署原作者的網站；別人的網站要等他們自己選擇更新。

| 資料夾 | 內容 |
| --- | --- |
| `src/core/` | 幾何、吸附、單位、底圖轉牆（純函式，有測試） |
| `src/` | 編輯器、3D 檢視、面板（React、Canvas、three.js） |
| `worker/` | 同步 API 與每日快照（Cloudflare Workers 與 D1） |
| `desktop/` | Windows 電腦版伺服器、存檔資料夾與定時備份 |
| `scripts/` | 發布與部署 |

## 授權

[MIT License](LICENSE)。可以自由使用、修改、散布，也能用在商業用途，只要保留原本的著作權與授權聲明。程式按現況提供，不附任何保證。條文以英文原文為準。
