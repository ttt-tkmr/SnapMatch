/**
 * Gemini APIクライアント（バックエンド経由）
 * API Keyの保護のため、直接Gemini APIを呼び出さず、
 * バックエンドサーバーを経由する
 */
class GeminiClient {
    constructor(backendUrl = '') {
        this.backendUrl = backendUrl || window.location.origin;
        this.sessionId = crypto.randomUUID();
        this.currentModel = 'gemini-3-flash-preview';
        this.registeredImages = [];
        this.cacheReady = false;
    }

    /**
     * モデル切り替え
     * @param {string} modelName - モデル名
     */
    setModel(modelName) {
        const validModels = ['gemini-2.5-flash', 'gemini-3-flash-preview'];
        if (validModels.includes(modelName)) {
            this.currentModel = modelName;
            // モデル変更時はキャッシュを再作成
            if (this.registeredImages.length > 0) {
                this.cacheReady = false;
            }
        }
    }

    /**
     * 現在のモデルを取得
     * @returns {string}
     */
    getModel() {
        return this.currentModel;
    }

    /**
     * 参照画像を追加
     * @param {string} name - 物体名
     * @param {string} imageBase64 - Base64エンコードされた画像
     * @param {string} description - 説明（任意）
     * @param {string} imageDataUrl - 表示用DataURL
     */
    addReferenceImage(name, imageBase64, description = '', imageDataUrl = '') {
        this.registeredImages.push({ name, imageBase64, description, imageDataUrl });
        this.cacheReady = false;
    }

    /**
     * 登録済み画像リストを取得
     * @returns {Array<{name: string, description: string, imageDataUrl: string}>}
     */
    getRegisteredImages() {
        return this.registeredImages.map(img => ({
            name: img.name,
            description: img.description,
            imageDataUrl: img.imageDataUrl
        }));
    }

    /**
     * インデックスで登録済み画像を取得
     * @param {number} index
     * @returns {{name: string, description: string, imageDataUrl: string} | null}
     */
    getRegisteredImageByIndex(index) {
        const img = this.registeredImages[index];
        if (!img) return null;
        return {
            name: img.name,
            description: img.description,
            imageDataUrl: img.imageDataUrl
        };
    }

    /**
     * 登録済み画像をクリア
     */
    clearRegisteredImages() {
        this.registeredImages = [];
        this.cacheReady = false;
    }

    /**
     * 参照画像をキャッシュに登録
     * @returns {Promise<{success: boolean, error?: string}>}
     */
    async createReferenceCache() {
        if (this.registeredImages.length === 0) {
            return { success: false, error: 'No reference images registered' };
        }

        try {
            const response = await fetch(`${this.backendUrl}/api/register-references`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sessionId: this.sessionId,
                    modelName: this.currentModel,
                    referenceImages: this.registeredImages
                })
            });

            const result = await response.json();
            if (result.success) {
                this.cacheReady = true;
            }
            return result;
        } catch (error) {
            console.error('Cache creation failed:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * 画像認識を実行
     * @param {string} imageBase64 - 認識対象の画像（Base64）
     * @returns {Promise<{success: boolean, result?: string, error?: string}>}
     */
    async recognizeImage(imageBase64) {
        // キャッシュが未作成なら作成
        if (!this.cacheReady && this.registeredImages.length > 0) {
            const cacheResult = await this.createReferenceCache();
            if (!cacheResult.success) {
                return { success: false, error: 'Failed to create reference cache' };
            }
        }

        try {
            const response = await fetch(`${this.backendUrl}/api/recognize`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sessionId: this.sessionId,
                    modelName: this.currentModel,
                    imageBase64,
                    hasCache: this.cacheReady
                })
            });

            const result = await response.json();
            return result;
        } catch (error) {
            console.error('Recognition failed:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * キャッシュを削除
     */
    async deleteCache() {
        try {
            await fetch(`${this.backendUrl}/api/delete-cache`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: this.sessionId })
            });
            this.cacheReady = false;
        } catch (error) {
            console.error('Cache deletion failed:', error);
        }
    }
}

export default GeminiClient;
