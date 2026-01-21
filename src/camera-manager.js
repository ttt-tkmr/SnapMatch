/**
 * カメラ入力管理クラス
 * getUserMedia APIを使用してデバイスカメラにアクセスし、
 * フレームキャプチャとBase64変換を行う
 */
class CameraManager {
    constructor() {
        this.videoElement = null;
        this.stream = null;
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.currentFacingMode = 'environment';
    }

    /**
     * カメラを初期化
     * @param {Object} options - 初期化オプション
     * @param {boolean} options.useFrontCamera - フロントカメラを使用するか
     * @returns {Promise<boolean>} 初期化成功/失敗
     */
    async initialize(options = {}) {
        const facingMode = options.useFrontCamera ? 'user' : 'environment';
        this.currentFacingMode = facingMode;

        const constraints = {
            video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 1280, max: 1920 },
                height: { ideal: 720, max: 1080 },
                frameRate: { ideal: 30, max: 30 }
            }
        };

        try {
            this.stream = await navigator.mediaDevices.getUserMedia(constraints);

            this.videoElement = document.createElement('video');
            this.videoElement.srcObject = this.stream;

            // iOS Safari対応
            this.videoElement.setAttribute('playsinline', 'true');
            this.videoElement.setAttribute('webkit-playsinline', 'true');
            this.videoElement.setAttribute('muted', 'true');
            this.videoElement.muted = true;

            await this.videoElement.play();

            // ビデオサイズが確定するまで待機
            await this.waitForVideoReady();

            this.canvas.width = this.videoElement.videoWidth;
            this.canvas.height = this.videoElement.videoHeight;

            console.log(`Camera initialized: ${this.canvas.width}x${this.canvas.height}`);
            return true;
        } catch (error) {
            console.error('Camera access failed:', error);
            return false;
        }
    }

    /**
     * ビデオ準備完了を待機
     */
    waitForVideoReady() {
        return new Promise((resolve) => {
            const checkReady = () => {
                if (this.videoElement.readyState >= 2 &&
                    this.videoElement.videoWidth > 0) {
                    resolve();
                } else {
                    requestAnimationFrame(checkReady);
                }
            };
            checkReady();
        });
    }

    /**
     * 現在のフレームをDataURL（Base64）として取得
     * @param {number} quality - JPEG品質 (0-1)
     * @returns {string} DataURL形式の画像
     */
    captureFrame(quality = 0.8) {
        if (!this.videoElement || this.videoElement.readyState < 2) {
            return null;
        }
        this.ctx.drawImage(this.videoElement, 0, 0);
        return this.canvas.toDataURL('image/jpeg', quality);
    }

    /**
     * Base64データ部分のみ取得（API送信用）
     * @param {number} quality - JPEG品質 (0-1)
     * @returns {string} Base64エンコードされた画像データ
     */
    captureFrameBase64(quality = 0.8) {
        const dataUrl = this.captureFrame(quality);
        if (!dataUrl) return null;
        return dataUrl.replace(/^data:image\/\w+;base64,/, '');
    }

    /**
     * カメラ切り替え（前面/背面）
     * @returns {Promise<boolean>} 切り替え成功/失敗
     */
    async switchCamera() {
        const useFrontCamera = this.currentFacingMode === 'environment';
        this.stop();
        return await this.initialize({ useFrontCamera });
    }

    /**
     * VideoElementを取得
     * @returns {HTMLVideoElement}
     */
    getVideoElement() {
        return this.videoElement;
    }

    /**
     * ビデオサイズを取得
     * @returns {{width: number, height: number}}
     */
    getVideoSize() {
        return {
            width: this.videoElement?.videoWidth || 0,
            height: this.videoElement?.videoHeight || 0
        };
    }

    /**
     * カメラを停止
     */
    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }
        if (this.videoElement) {
            this.videoElement.srcObject = null;
        }
    }
}

export default CameraManager;
