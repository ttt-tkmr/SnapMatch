/**
 * バックエンドAPIサーバー
 * API Keyを保護しつつGemini APIを呼び出す
 */
import 'dotenv/config';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// 環境変数からAPI Key取得（.envファイルから自動読み込み）
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    console.error('Error: GEMINI_API_KEY is not set');
    console.error('Please create a .env file with:');
    console.error('  GEMINI_API_KEY=your_api_key_here');
    console.error('(See .env.example for reference)');
    process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });

// セッション別キャッシュストア
const cacheStore = new Map();

// システムプロンプト
const SYSTEM_INSTRUCTION = `
あなたは画像認識アシスタントです。

## 基本動作
1. まず、画像内に「指差し」（人の手や指が何かを指している状態）があるかを確認してください
2. 指差しがある場合：指が指している物体を特定し、その物体についての情報を回答してください
3. 指差しがない場合：「指差しで対象を示してください」と回答してください

## 指差しの判定基準
- 人差し指が伸びて何かを指している
- 手が画像内に写っており、明確に方向を示している
- 複数の指差しがある場合は、最も目立つものを優先

## 回答形式
- 指差しあり：指している物体の名称と簡単な説明（登録済み物体と一致する場合はその旨も伝える）
- 指差しなし：「指差しで対象を示してください」
`;

/**
 * 参照画像登録エンドポイント
 * POST /api/register-references
 */
app.post('/api/register-references', async (req, res) => {
    const { sessionId, modelName, referenceImages } = req.body;

    if (!sessionId || !referenceImages || referenceImages.length === 0) {
        return res.status(400).json({
            success: false,
            error: 'Invalid request: sessionId and referenceImages are required'
        });
    }

    try {
        // 既存のキャッシュがあれば削除
        const existingCache = cacheStore.get(sessionId);
        if (existingCache) {
            try {
                await ai.caches.delete({ name: existingCache });
            } catch (e) {
                // キャッシュが既に期限切れの場合は無視
            }
        }

        // キャッシュ用コンテンツを構築
        const contents = [];

        for (const ref of referenceImages) {
            contents.push({
                role: 'user',
                parts: [
                    { text: `登録: ${ref.name}` },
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

        // キャッシュ作成
        const cache = await ai.caches.create({
            model: modelName,
            config: {
                contents: contents,
                systemInstruction: SYSTEM_INSTRUCTION,
                ttlSeconds: 3600 // 1時間
            }
        });

        cacheStore.set(sessionId, cache.name);

        console.log(`Cache created for session ${sessionId}: ${cache.name}`);
        res.json({ success: true, cacheName: cache.name });

    } catch (error) {
        console.error('Cache creation error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * 画像認識エンドポイント
 * POST /api/recognize
 */
app.post('/api/recognize', async (req, res) => {
    const { sessionId, modelName, imageBase64, hasCache } = req.body;

    if (!imageBase64) {
        return res.status(400).json({
            success: false,
            error: 'Invalid request: imageBase64 is required'
        });
    }

    try {
        const cacheName = cacheStore.get(sessionId);
        const config = {};

        // キャッシュがある場合は使用
        if (cacheName && hasCache) {
            config.cachedContent = cacheName;
        }

        const prompt = cacheName
            ? `この画像を確認してください。
1. まず、指差し（人の指が何かを指している状態）があるか確認してください
2. 指差しがある場合：指が指している物体を特定し、登録済みの物体と照合して名称と情報を答えてください
3. 指差しがない場合：「指差しで対象を示してください」とだけ回答してください`
            : `この画像を確認してください。
1. まず、指差し（人の指が何かを指している状態）があるか確認してください
2. 指差しがある場合：指が指している物体が何か答えてください
3. 指差しがない場合：「指差しで対象を示してください」とだけ回答してください`;

        const response = await ai.models.generateContent({
            model: modelName,
            contents: [{
                role: 'user',
                parts: [
                    { text: prompt },
                    {
                        inlineData: {
                            mimeType: 'image/jpeg',
                            data: imageBase64
                        }
                    }
                ]
            }],
            config: config
        });

        const resultText = response.text || response.candidates?.[0]?.content?.parts?.[0]?.text || '認識結果を取得できませんでした';

        res.json({
            success: true,
            result: resultText
        });

    } catch (error) {
        console.error('Recognition error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * キャッシュ削除エンドポイント
 * POST /api/delete-cache
 */
app.post('/api/delete-cache', async (req, res) => {
    const { sessionId } = req.body;

    const cacheName = cacheStore.get(sessionId);
    if (cacheName) {
        try {
            await ai.caches.delete({ name: cacheName });
            cacheStore.delete(sessionId);
            console.log(`Cache deleted for session ${sessionId}`);
        } catch (error) {
            console.error('Cache deletion error:', error);
        }
    }

    res.json({ success: true });
});

/**
 * ヘルスチェック
 * GET /api/health
 */
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        activeSessions: cacheStore.size
    });
});

// サーバー起動
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Backend server running on port ${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
});
