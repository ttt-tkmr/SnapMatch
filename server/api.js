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
登録された参照画像と新しい画像を照合し、一致する物体があれば名称を回答してください。
一致するものがなければ「未登録の物体です」と回答してください。
回答は簡潔に、物体名のみを答えてください。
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
            ? 'この画像に写っている物体を識別してください。登録済みの物体と一致するか確認し、名称を答えてください。'
            : 'この画像に写っている物体は何ですか？簡潔に答えてください。';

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
