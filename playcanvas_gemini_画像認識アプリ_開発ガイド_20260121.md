# PlayCanvas + Gemini API 画像認識アプリ 開発ガイド

**作成日**: 2026年1月21日

## 概要

事前登録した物体画像をキャッシュし、カメラで撮影した画像から該当物体を認識して名称を回答するアプリをPlayCanvasで開発するためのガイド。

---

## アーキテクチャ

```
┌─────────────────────────────────────────────────────────────┐
│                    PlayCanvas App                            │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────────┐ │
│  │ Camera UI   │───▶│ Image       │───▶│ Gemini API      │ │
│  │ (getUserMedia)   │ Processor   │    │ Client          │ │
│  └─────────────┘    └─────────────┘    └────────┬────────┘ │
│                                                  │          │
│  ┌─────────────────────────────────────────────┐│          │
│  │ UI Layer (HTML/CSS Overlay)                 ││          │
│  │ - モデル選択 (2.5 Flash / 3 Flash)          ││          │
│  │ - 認識結果表示                              ││          │
│  │ - 登録画像管理                              ││          │
│  └─────────────────────────────────────────────┘│          │
└─────────────────────────────────────────────────┼──────────┘
                                                  │
                    ┌─────────────────────────────▼──────────┐
                    │         Backend Server (推奨)          │
                    │  - API Key管理                         │
                    │  - Context Cache管理                   │
                    │  - 画像ファイル管理                    │
                    └────────────────────────────────────────┘
                                                  │
                    ┌─────────────────────────────▼──────────┐
                    │         Gemini API                      │
                    │  - gemini-2.5-flash                     │
                    │  - gemini-3-flash                       │
                    └────────────────────────────────────────┘
```

---

## 技術スタック

| レイヤー | 技術 | 用途 |
|---------|------|------|
| フロントエンド | PlayCanvas | 3D/2D UI、カメラプレビュー |
| カメラ入力 | getUserMedia API | デバイスカメラアクセス |
| 画像処理 | Canvas API | フレームキャプチャ、Base64変換 |
| AI API | @google/genai SDK | Gemini API呼び出し |
| バックエンド（推奨） | Node.js / Express | API Key保護、キャッシュ管理 |

---

## 1. 環境構築

### 1.1 PlayCanvasプロジェクト作成

```bash
# PlayCanvas Editorを使用する場合
# https://playcanvas.com/ でアカウント作成・プロジェクト作成

# ローカル開発の場合（PlayCanvas Engine直接利用）
mkdir image-recognition-app
cd image-recognition-app
npm init -y
npm install playcanvas
npm install @google/genai
npm install vite --save-dev
```

### 1.2 プロジェクト構成

```
image-recognition-app/
├── index.html
├── src/
│   ├── main.js              # PlayCanvas初期化
│   ├── camera-manager.js    # カメラ入力管理
│   ├── gemini-client.js     # Gemini API クライアント
│   ├── ui-controller.js     # UI制御
│   └── image-cache.js       # 登録画像管理
├── assets/
│   └── reference-images/    # 登録用参照画像
├── server/                  # バックエンドAPI（推奨）
│   └── api.js
├── package.json
└── vite.config.js
```

---

## 2. カメラ入力実装

### 2.1 getUserMedia でカメラアクセス

```javascript
// camera-manager.js
class CameraManager {
    constructor() {
        this.videoElement = null;
        this.stream = null;
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
    }

    async initialize(options = {}) {
        const constraints = {
            video: {
                facingMode: options.useFrontCamera ? 'user' : 'environment',
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        };

        try {
            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.videoElement = document.createElement('video');
            this.videoElement.srcObject = this.stream;
            this.videoElement.setAttribute('playsinline', true); // iOS対応
            await this.videoElement.play();

            this.canvas.width = this.videoElement.videoWidth;
            this.canvas.height = this.videoElement.videoHeight;

            return true;
        } catch (error) {
            console.error('Camera access failed:', error);
            return false;
        }
    }

    // 現在のフレームをBase64画像として取得
    captureFrame() {
        this.ctx.drawImage(this.videoElement, 0, 0);
        return this.canvas.toDataURL('image/jpeg', 0.8);
    }

    // Base64データ部分のみ取得（API送信用）
    captureFrameBase64() {
        const dataUrl = this.captureFrame();
        return dataUrl.replace(/^data:image\/\w+;base64,/, '');
    }

    // カメラ切り替え（前面/背面）
    async switchCamera() {
        const currentFacing = this.stream
            .getVideoTracks()[0]
            .getSettings().facingMode;

        this.stop();
        await this.initialize({
            useFrontCamera: currentFacing === 'environment'
        });
    }

    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
    }
}

export default CameraManager;
```

### 2.2 PlayCanvasでのビデオテクスチャ表示

```javascript
// main.js - PlayCanvasでカメラプレビューを表示
import * as pc from 'playcanvas';
import CameraManager from './camera-manager.js';

const canvas = document.getElementById('application');
const app = new pc.Application(canvas);

// カメラマネージャー初期化
const cameraManager = new CameraManager();
await cameraManager.initialize();

// ビデオテクスチャ作成
const videoTexture = new pc.Texture(app.graphicsDevice, {
    format: pc.PIXELFORMAT_RGB8,
    mipmaps: false,
    minFilter: pc.FILTER_LINEAR,
    magFilter: pc.FILTER_LINEAR
});

// 毎フレームテクスチャ更新
app.on('update', () => {
    if (cameraManager.videoElement.readyState >= 2) {
        videoTexture.setSource(cameraManager.videoElement);
    }
});

// プレビュー用Planeエンティティ
const previewPlane = new pc.Entity('CameraPreview');
previewPlane.addComponent('render', {
    type: 'plane'
});
const material = new pc.StandardMaterial();
material.emissiveMap = videoTexture;
material.useLighting = false;
previewPlane.render.meshInstances[0].material = material;
app.root.addChild(previewPlane);

app.start();
```

---

## 3. Gemini API クライアント実装

### 3.1 基本クライアント（フロントエンド）

```javascript
// gemini-client.js
import { GoogleGenAI } from '@google/genai';

class GeminiClient {
    constructor(apiKey) {
        this.ai = new GoogleGenAI({ apiKey });
        this.currentModel = 'gemini-3-flash'; // デフォルト
        this.cachedContentName = null;
    }

    // モデル切り替え
    setModel(modelName) {
        const validModels = ['gemini-2.5-flash', 'gemini-3-flash'];
        if (validModels.includes(modelName)) {
            this.currentModel = modelName;
        }
    }

    // 参照画像をキャッシュに登録
    async createReferenceCache(referenceImages) {
        // referenceImages: [{ name: "物体名", imageBase64: "..." }, ...]

        const contents = [];

        // システムプロンプト
        const systemInstruction = `
あなたは画像認識アシスタントです。
以下に登録された参照画像と名称のリストがあります。
新しい画像が提示されたら、登録済みの物体と照合し、
一致するものがあれば名称を回答してください。
一致するものがなければ「未登録の物体です」と回答してください。
`;

        // 参照画像をコンテンツに追加
        for (const ref of referenceImages) {
            contents.push({
                role: 'user',
                parts: [
                    { text: `登録名: ${ref.name}` },
                    {
                        inlineData: {
                            mimeType: 'image/jpeg',
                            data: ref.imageBase64
                        }
                    }
                ]
            });
            contents.push({
                role: 'model',
                parts: [{ text: `「${ref.name}」を登録しました。` }]
            });
        }

        try {
            const cache = await this.ai.caches.create({
                model: this.currentModel,
                config: {
                    contents: contents,
                    systemInstruction: systemInstruction,
                    ttlSeconds: 3600 // 1時間
                }
            });

            this.cachedContentName = cache.name;
            return { success: true, cacheName: cache.name };
        } catch (error) {
            console.error('Cache creation failed:', error);
            return { success: false, error };
        }
    }

    // キャッシュを使用して画像認識
    async recognizeImage(imageBase64) {
        if (!this.cachedContentName) {
            throw new Error('Reference cache not created');
        }

        try {
            const response = await this.ai.models.generateContent({
                model: this.currentModel,
                contents: [
                    {
                        role: 'user',
                        parts: [
                            { text: 'この画像に写っている物体を識別してください。' },
                            {
                                inlineData: {
                                    mimeType: 'image/jpeg',
                                    data: imageBase64
                                }
                            }
                        ]
                    }
                ],
                config: {
                    cachedContent: this.cachedContentName
                }
            });

            return {
                success: true,
                result: response.text
            };
        } catch (error) {
            console.error('Recognition failed:', error);
            return { success: false, error };
        }
    }

    // キャッシュ削除
    async deleteCache() {
        if (this.cachedContentName) {
            await this.ai.caches.delete({ name: this.cachedContentName });
            this.cachedContentName = null;
        }
    }
}

export default GeminiClient;
```

### 3.2 バックエンドAPI（推奨：API Key保護）

```javascript
// server/api.js
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// キャッシュストア
const cacheStore = new Map();

// 参照画像登録エンドポイント
app.post('/api/register-references', async (req, res) => {
    const { sessionId, modelName, referenceImages } = req.body;

    try {
        const contents = [];
        const systemInstruction = `
あなたは画像認識アシスタントです。
登録された参照画像と新しい画像を照合し、
一致する物体があれば名称を、なければ「未登録」と回答してください。
`;

        for (const ref of referenceImages) {
            contents.push({
                role: 'user',
                parts: [
                    { text: `登録: ${ref.name}` },
                    { inlineData: { mimeType: 'image/jpeg', data: ref.imageBase64 } }
                ]
            });
            contents.push({
                role: 'model',
                parts: [{ text: `「${ref.name}」登録完了` }]
            });
        }

        const cache = await ai.caches.create({
            model: modelName,
            config: { contents, systemInstruction, ttlSeconds: 3600 }
        });

        cacheStore.set(sessionId, cache.name);
        res.json({ success: true, cacheName: cache.name });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 画像認識エンドポイント
app.post('/api/recognize', async (req, res) => {
    const { sessionId, modelName, imageBase64 } = req.body;
    const cacheName = cacheStore.get(sessionId);

    try {
        const response = await ai.models.generateContent({
            model: modelName,
            contents: [{
                role: 'user',
                parts: [
                    { text: 'この画像の物体を識別してください。' },
                    { inlineData: { mimeType: 'image/jpeg', data: imageBase64 } }
                ]
            }],
            config: cacheName ? { cachedContent: cacheName } : {}
        });

        res.json({ success: true, result: response.text });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.listen(3000, () => console.log('Server running on port 3000'));
```

---

## 4. UI実装

### 4.1 HTML構造

```html
<!-- index.html -->
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
    <title>Image Recognition App</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, sans-serif;
            overflow: hidden;
            touch-action: none;
        }
        #application { width: 100vw; height: 100vh; }

        /* オーバーレイUI */
        .overlay {
            position: fixed;
            z-index: 100;
        }

        /* モデル選択 */
        .model-selector {
            top: 20px;
            left: 20px;
            background: rgba(0,0,0,0.7);
            padding: 10px;
            border-radius: 8px;
            color: white;
        }
        .model-selector select {
            padding: 8px;
            font-size: 16px;
            border-radius: 4px;
        }

        /* 撮影ボタン */
        .capture-btn {
            bottom: 40px;
            left: 50%;
            transform: translateX(-50%);
            width: 70px;
            height: 70px;
            border-radius: 50%;
            background: white;
            border: 4px solid #333;
            cursor: pointer;
        }
        .capture-btn:active {
            background: #ddd;
        }

        /* 結果表示 */
        .result-panel {
            bottom: 130px;
            left: 20px;
            right: 20px;
            background: rgba(0,0,0,0.8);
            padding: 15px;
            border-radius: 12px;
            color: white;
            display: none;
        }
        .result-panel.visible { display: block; }
        .result-panel h3 { margin-bottom: 8px; }

        /* カメラ切替ボタン */
        .switch-camera-btn {
            top: 20px;
            right: 20px;
            width: 50px;
            height: 50px;
            border-radius: 50%;
            background: rgba(0,0,0,0.7);
            border: none;
            color: white;
            font-size: 24px;
            cursor: pointer;
        }
    </style>
</head>
<body>
    <canvas id="application"></canvas>

    <!-- モデル選択 -->
    <div class="overlay model-selector">
        <label>モデル:
            <select id="modelSelect">
                <option value="gemini-3-flash">Gemini 3 Flash</option>
                <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
            </select>
        </label>
    </div>

    <!-- カメラ切替 -->
    <button class="overlay switch-camera-btn" id="switchCameraBtn">🔄</button>

    <!-- 認識結果 -->
    <div class="overlay result-panel" id="resultPanel">
        <h3>認識結果</h3>
        <p id="resultText">-</p>
    </div>

    <!-- 撮影ボタン -->
    <button class="overlay capture-btn" id="captureBtn"></button>

    <script type="module" src="/src/main.js"></script>
</body>
</html>
```

### 4.2 UI制御スクリプト

```javascript
// ui-controller.js
class UIController {
    constructor(geminiClient, cameraManager) {
        this.geminiClient = geminiClient;
        this.cameraManager = cameraManager;
        this.setupEventListeners();
    }

    setupEventListeners() {
        // モデル選択
        document.getElementById('modelSelect').addEventListener('change', (e) => {
            this.geminiClient.setModel(e.target.value);
            console.log('Model changed to:', e.target.value);
        });

        // 撮影ボタン
        document.getElementById('captureBtn').addEventListener('click', async () => {
            await this.captureAndRecognize();
        });

        // カメラ切替
        document.getElementById('switchCameraBtn').addEventListener('click', async () => {
            await this.cameraManager.switchCamera();
        });
    }

    async captureAndRecognize() {
        const captureBtn = document.getElementById('captureBtn');
        captureBtn.disabled = true;
        captureBtn.style.opacity = '0.5';

        try {
            const imageBase64 = this.cameraManager.captureFrameBase64();
            const result = await this.geminiClient.recognizeImage(imageBase64);

            this.showResult(result.success ? result.result : 'エラーが発生しました');
        } catch (error) {
            this.showResult('認識に失敗しました: ' + error.message);
        } finally {
            captureBtn.disabled = false;
            captureBtn.style.opacity = '1';
        }
    }

    showResult(text) {
        const panel = document.getElementById('resultPanel');
        const resultText = document.getElementById('resultText');
        resultText.textContent = text;
        panel.classList.add('visible');

        // 5秒後に非表示
        setTimeout(() => {
            panel.classList.remove('visible');
        }, 5000);
    }
}

export default UIController;
```

---

## 5. モデル別設定

### 5.1 Gemini 2.5 Flash vs 3 Flash 比較

| 項目 | Gemini 2.5 Flash | Gemini 3 Flash |
|------|------------------|----------------|
| モデルID | `gemini-2.5-flash` | `gemini-3-flash` |
| 速度 | 約280 tokens/秒 | 約218 tokens/秒 |
| 入力料金 | $0.30/1M tokens | $0.50/1M tokens |
| 出力料金 | $2.50/1M tokens | $3.00/1M tokens |
| 認識精度 | ベースライン | +15%向上 |
| セグメンテーション | サポート | 非サポート |
| キャッシュ料金 | $0.03/1M tokens | $0.05/1M tokens |

### 5.2 ユースケース別推奨

```javascript
// 推奨モデル設定
const MODEL_RECOMMENDATIONS = {
    // 高精度が必要な場合
    highAccuracy: 'gemini-3-flash',

    // 低遅延が必要な場合
    lowLatency: 'gemini-2.5-flash',

    // コスト重視の場合
    costEffective: 'gemini-2.5-flash',

    // セグメンテーションが必要な場合
    segmentation: 'gemini-2.5-flash'
};
```

---

## 6. モバイル対応

### 6.1 レスポンシブ対応

```javascript
// responsive.js
function setupResponsive() {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    if (isMobile) {
        // モバイル用設定
        document.body.classList.add('mobile');

        // タッチイベント最適化
        document.addEventListener('touchstart', () => {}, { passive: true });

        // ビューポート高さ修正（iOS Safari対応）
        const setVh = () => {
            const vh = window.innerHeight * 0.01;
            document.documentElement.style.setProperty('--vh', `${vh}px`);
        };
        setVh();
        window.addEventListener('resize', setVh);
    }

    return isMobile;
}
```

### 6.2 カメラ設定（モバイル最適化）

```javascript
// モバイル用カメラ設定
const mobileConstraints = {
    video: {
        facingMode: { ideal: 'environment' }, // 背面カメラ優先
        width: { ideal: 1920, max: 1920 },
        height: { ideal: 1080, max: 1080 },
        frameRate: { ideal: 30, max: 30 }
    }
};

// iOS Safari対応
videoElement.setAttribute('playsinline', true);
videoElement.setAttribute('webkit-playsinline', true);
videoElement.setAttribute('muted', true);
```

---

## 7. セキュリティ考慮事項

### 7.1 API Key保護

```
⚠️ 重要: API Keyをフロントエンドに直接埋め込まないこと

推奨構成:
[ブラウザ] → [自前のバックエンドAPI] → [Gemini API]
                    ↑
              API Key はここで管理
```

### 7.2 バックエンド経由の実装

```javascript
// フロントエンドからバックエンドを呼び出す
class SecureGeminiClient {
    constructor(backendUrl) {
        this.backendUrl = backendUrl;
        this.sessionId = crypto.randomUUID();
        this.currentModel = 'gemini-3-flash';
    }

    async registerReferences(referenceImages) {
        const response = await fetch(`${this.backendUrl}/api/register-references`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sessionId: this.sessionId,
                modelName: this.currentModel,
                referenceImages
            })
        });
        return response.json();
    }

    async recognizeImage(imageBase64) {
        const response = await fetch(`${this.backendUrl}/api/recognize`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sessionId: this.sessionId,
                modelName: this.currentModel,
                imageBase64
            })
        });
        return response.json();
    }
}
```

---

## 8. 開発・デバッグ

### 8.1 ローカル開発サーバー

```javascript
// vite.config.js
import { defineConfig } from 'vite';

export default defineConfig({
    server: {
        https: true, // カメラアクセスにはHTTPS必須
        host: '0.0.0.0', // モバイルからのアクセス許可
        port: 5173
    }
});
```

### 8.2 デバッグ用ログ

```javascript
// debug.js
const DEBUG = true;

function debugLog(category, message, data = null) {
    if (!DEBUG) return;

    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${category}]`, message);
    if (data) console.log(data);
}

// 使用例
debugLog('CAMERA', 'Frame captured', { size: imageBase64.length });
debugLog('GEMINI', 'API response', result);
```

---

## 9. チェックリスト

### 開発開始前

- [ ] PlayCanvasアカウント作成 / Engine直接利用の選択
- [ ] Gemini API Key取得（Google AI Studio）
- [ ] Node.js環境セットアップ
- [ ] HTTPS対応（ローカル開発用証明書）

### 実装フェーズ

- [ ] カメラ入力実装・動作確認
- [ ] Gemini API接続テスト
- [ ] 参照画像キャッシュ機能実装
- [ ] 画像認識機能実装
- [ ] モデル切り替え機能実装
- [ ] UI実装

### テストフェーズ

- [ ] PC Chrome動作確認
- [ ] iOS Safari動作確認
- [ ] Android Chrome動作確認
- [ ] 複数参照画像での認識精度テスト
- [ ] レイテンシー計測

---

## 参考リンク

### PlayCanvas
- [PlayCanvas Developer](https://developer.playcanvas.com/)
- [Basic Touch Input Tutorial](https://developer.playcanvas.com/tutorials/basic-touch-input/)
- [Loading JSON Tutorial](https://developer.playcanvas.com/tutorials/loading-json/)

### Gemini API
- [Gemini API Documentation](https://ai.google.dev/gemini-api/docs)
- [Context Caching](https://ai.google.dev/gemini-api/docs/caching)
- [JavaScript SDK (js-genai)](https://github.com/googleapis/js-genai)
- [Pricing](https://ai.google.dev/gemini-api/docs/pricing)

### カメラAPI
- [getUserMedia Guide](https://blog.addpipe.com/getusermedia-getting-started/)
- [WebRTC Samples](https://webrtc.github.io/samples/)
