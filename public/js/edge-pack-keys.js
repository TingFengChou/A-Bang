// edge pack 的簽章公鑰（ADR-0025 第 3 點；docs/EDGE_PACK.md「金鑰」）：打包在 App 裡，手機用它驗證下載的資料檔與清單。
// 私鑰只在發布者機器的 macOS Keychain（scripts/edge-pack-publish.js），不在 repo、不在伺服器。
//
// 還沒有正式金鑰：清單是空的 → 手機不接受任何下載的資料檔，一律用 App 內建版（跟以前一樣）。
// 建立正式金鑰後，把 `node scripts/edge-pack-publish.js keygen --key-id <id>` 印出的那一行貼進來（id 與 spki），重新打包 App。
// 換金鑰：新舊兩把並列一個 App 版本，之後再拿掉舊的。
//
// @type {Array<{ id: string, spki: string }>} spki：P-256 公鑰的 SPKI DER，base64
export const EDGE_PACK_KEYS = [];
