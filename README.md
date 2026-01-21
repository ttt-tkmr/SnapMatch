# SnapMatch

カメラで撮影した画像から登録済みの物体を認識するWebアプリケーション

## 機能

- カメラプレビュー（PlayCanvas）
- 物体の登録（名称・説明付き）
- 登録画像との照合・認識（Gemini API）
- モデル切り替え（Gemini 2.5 Flash / 3 Flash Preview）

## セットアップ

### 1. インストール

```bash
git clone https://github.com/ttt-tkmr/SnapMatch.git
cd SnapMatch
npm install
```

### 2. 環境変数の設定

```bash
cp .env.example .env
```

`.env` ファイルを編集して Gemini API Key を設定：

```
GEMINI_API_KEY=your_api_key_here
```

API Keyは [Google AI Studio](https://aistudio.google.com/) から取得できます。

### 3. 起動

ターミナルを2つ開いて実行：

```bash
# ターミナル1: バックエンドサーバー
npm run server

# ターミナル2: フロントエンド開発サーバー
npm run dev
```

ブラウザで http://localhost:5173 にアクセス

## 使い方

1. **物体を登録**: 「+」ボタンを押して撮影 → 名前と説明を入力して登録
2. **認識**: 中央の撮影ボタンを押すと、登録済み物体との照合結果が表示される
3. **登録確認**: 左側の「Registered Objects」から登録名をクリックで詳細表示

## 技術スタック

- Frontend: PlayCanvas, Vite
- Backend: Node.js, Express
- AI: Google Gemini API (@google/genai)
