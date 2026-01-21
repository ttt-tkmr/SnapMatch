# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

PlayCanvas + Gemini API を使用した画像認識アプリケーション。事前登録した物体画像をキャッシュし、カメラで撮影した画像から該当物体を認識して名称を回答する。

## Tech Stack

- **Frontend**: PlayCanvas Engine
- **Camera**: getUserMedia API
- **Image Processing**: Canvas API (Base64変換)
- **AI**: @google/genai SDK (Gemini 2.5 Flash / 3 Flash)
- **Backend (推奨)**: Node.js / Express
- **Build**: Vite

## Development Commands

```bash
# 初期セットアップ
npm install

# 開発サーバー起動 (HTTPS必須 - カメラアクセスのため)
npm run dev

# バックエンドサーバー起動
node server/api.js

# ビルド
npm run build
```

## Project Structure

```
image-recognition-app/
├── src/
│   ├── main.js              # PlayCanvas初期化、ビデオテクスチャ
│   ├── camera-manager.js    # カメラ入力管理 (getUserMedia)
│   ├── gemini-client.js     # Gemini API クライアント
│   ├── ui-controller.js     # UI制御
│   └── image-cache.js       # 登録画像管理
├── server/
│   └── api.js               # バックエンドAPI (API Key保護)
└── assets/
    └── reference-images/    # 登録用参照画像
```

## Architecture

```
[Camera UI] → [Image Processor] → [Gemini API Client]
     ↓              ↓                    ↓
[PlayCanvas]  [Canvas API]      [Backend Server]
                                       ↓
                                [Gemini API]
```

## Key Implementation Notes

### カメラ入力
- iOS対応: `playsinline`, `webkit-playsinline`, `muted` 属性必須
- `facingMode: 'environment'` で背面カメラ優先

### Gemini API
- モデル: `gemini-2.5-flash` (速度重視) / `gemini-3-flash-preview` (精度重視)
- Context Cache: 参照画像を事前登録、TTL 1時間
- **API Keyはフロントエンドに直接埋め込まない** → バックエンド経由で呼び出し
- 環境変数は `.env` ファイルで設定（dotenv使用）

### モデル選択基準
| 用途 | 推奨モデル |
|------|-----------|
| 高精度 | gemini-3-flash-preview |
| 低遅延 | gemini-2.5-flash |
| コスト重視 | gemini-2.5-flash |
| セグメンテーション | gemini-2.5-flash |

### Vite設定 (HTTPS必須)
```javascript
// vite.config.js
server: {
  https: true,
  host: '0.0.0.0',
  port: 5173
}
```

## Testing Checklist

- PC Chrome
- iOS Safari (playsinline属性必須)
- Android Chrome
- 複数参照画像での認識精度
- レイテンシー計測
