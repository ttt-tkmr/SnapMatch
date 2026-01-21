/**
 * UI制御クラス
 * 画面上のボタンやパネルのイベント処理を管理
 */
class UIController {
    constructor(geminiClient, cameraManager) {
        this.geminiClient = geminiClient;
        this.cameraManager = cameraManager;
        this.isProcessing = false;
        this.resultTimeout = null;

        this.setupEventListeners();
        this.setupViewportHeight();
    }

    /**
     * iOS SafariのViewport高さ問題対応
     */
    setupViewportHeight() {
        const setVh = () => {
            const vh = window.innerHeight * 0.01;
            document.documentElement.style.setProperty('--vh', `${vh}px`);
        };
        setVh();
        window.addEventListener('resize', setVh);
    }

    /**
     * イベントリスナーを設定
     */
    setupEventListeners() {
        // モデル選択
        const modelSelect = document.getElementById('modelSelect');
        modelSelect?.addEventListener('change', (e) => {
            this.geminiClient.setModel(e.target.value);
            console.log('Model changed to:', e.target.value);
        });

        // 撮影ボタン
        const captureBtn = document.getElementById('captureBtn');
        captureBtn?.addEventListener('click', () => this.captureAndRecognize());

        // カメラ切替
        const switchCameraBtn = document.getElementById('switchCameraBtn');
        switchCameraBtn?.addEventListener('click', () => this.switchCamera());

        // 登録ボタン
        const registerBtn = document.getElementById('registerBtn');
        registerBtn?.addEventListener('click', () => this.startRegistration());

        // 登録モーダル
        const registerCancel = document.getElementById('registerCancel');
        registerCancel?.addEventListener('click', () => this.hideRegisterModal());

        const registerConfirm = document.getElementById('registerConfirm');
        registerConfirm?.addEventListener('click', () => this.confirmRegistration());

        // Enterキーで登録確定
        const registerName = document.getElementById('registerName');
        registerName?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.confirmRegistration();
            }
        });

        // 詳細モーダル閉じるボタン
        const detailClose = document.getElementById('detailClose');
        detailClose?.addEventListener('click', () => this.hideDetailModal());

        // 詳細モーダル背景クリックで閉じる
        const detailModal = document.getElementById('detailModal');
        detailModal?.addEventListener('click', (e) => {
            if (e.target === detailModal) {
                this.hideDetailModal();
            }
        });
    }

    /**
     * 撮影して認識
     */
    async captureAndRecognize() {
        if (this.isProcessing) return;

        const captureBtn = document.getElementById('captureBtn');
        this.isProcessing = true;
        captureBtn.disabled = true;

        this.showLoading('認識中...');

        try {
            const imageBase64 = this.cameraManager.captureFrameBase64();
            if (!imageBase64) {
                throw new Error('Failed to capture frame');
            }

            const result = await this.geminiClient.recognizeImage(imageBase64);

            if (result.success) {
                this.showResult(result.result);
            } else {
                this.showResult('エラー: ' + (result.error || '認識に失敗しました'));
            }
        } catch (error) {
            console.error('Capture and recognize error:', error);
            this.showResult('エラー: ' + error.message);
        } finally {
            this.hideLoading();
            this.isProcessing = false;
            captureBtn.disabled = false;
        }
    }

    /**
     * カメラ切り替え
     */
    async switchCamera() {
        this.showLoading('カメラ切替中...');
        try {
            await this.cameraManager.switchCamera();
        } catch (error) {
            console.error('Camera switch error:', error);
        } finally {
            this.hideLoading();
        }
    }

    /**
     * 登録モード開始
     */
    startRegistration() {
        const imageDataUrl = this.cameraManager.captureFrame();
        if (!imageDataUrl) {
            alert('カメラの準備ができていません');
            return;
        }

        const preview = document.getElementById('registerPreview');
        preview.src = imageDataUrl;

        const nameInput = document.getElementById('registerName');
        nameInput.value = '';

        const descInput = document.getElementById('registerDescription');
        descInput.value = '';

        this.showRegisterModal();

        setTimeout(() => nameInput.focus(), 100);
    }

    /**
     * 登録確定
     */
    confirmRegistration() {
        const nameInput = document.getElementById('registerName');
        const name = nameInput.value.trim();

        if (!name) {
            alert('名前を入力してください');
            nameInput.focus();
            return;
        }

        const descInput = document.getElementById('registerDescription');
        const description = descInput.value.trim();

        const preview = document.getElementById('registerPreview');
        const imageDataUrl = preview.src;
        const imageBase64 = imageDataUrl.replace(/^data:image\/\w+;base64,/, '');

        this.geminiClient.addReferenceImage(name, imageBase64, description, imageDataUrl);
        this.updateRegisteredList();
        this.hideRegisterModal();

        this.showResult(`「${name}」を登録しました`);
    }

    /**
     * 登録済みリストを更新
     */
    updateRegisteredList() {
        const panel = document.getElementById('registeredPanel');
        const list = document.getElementById('registeredList');
        const images = this.geminiClient.getRegisteredImages();

        if (images.length === 0) {
            panel.classList.remove('visible');
            return;
        }

        list.innerHTML = images.map((img, index) =>
            `<div class="registered-item" data-index="${index}">${img.name}</div>`
        ).join('');

        // クリックイベントを追加
        list.querySelectorAll('.registered-item').forEach(item => {
            item.addEventListener('click', () => {
                const index = parseInt(item.dataset.index, 10);
                this.showDetailModal(index);
            });
        });

        panel.classList.add('visible');
    }

    /**
     * 詳細モーダル表示
     * @param {number} index - 画像インデックス
     */
    showDetailModal(index) {
        const imageData = this.geminiClient.getRegisteredImageByIndex(index);
        if (!imageData) return;

        const modal = document.getElementById('detailModal');
        const detailImage = document.getElementById('detailImage');
        const detailName = document.getElementById('detailName');
        const detailDescription = document.getElementById('detailDescription');

        detailImage.src = imageData.imageDataUrl;
        detailName.textContent = imageData.name;

        if (imageData.description) {
            detailDescription.textContent = imageData.description;
            detailDescription.classList.remove('empty');
        } else {
            detailDescription.textContent = '説明が入力されていません';
            detailDescription.classList.add('empty');
        }

        modal.classList.add('visible');
    }

    /**
     * 詳細モーダル非表示
     */
    hideDetailModal() {
        const modal = document.getElementById('detailModal');
        modal.classList.remove('visible');
    }

    /**
     * 結果を表示
     * @param {string} text - 表示するテキスト
     */
    showResult(text) {
        const panel = document.getElementById('resultPanel');
        const resultText = document.getElementById('resultText');

        resultText.textContent = text;
        panel.classList.add('visible');

        // 前のタイマーをクリア
        if (this.resultTimeout) {
            clearTimeout(this.resultTimeout);
        }

        // 5秒後に非表示
        this.resultTimeout = setTimeout(() => {
            panel.classList.remove('visible');
        }, 5000);
    }

    /**
     * ローディング表示
     * @param {string} text - ローディングテキスト
     */
    showLoading(text = '処理中...') {
        const indicator = document.getElementById('loadingIndicator');
        const loadingText = document.getElementById('loadingText');
        loadingText.textContent = text;
        indicator.classList.add('visible');
    }

    /**
     * ローディング非表示
     */
    hideLoading() {
        const indicator = document.getElementById('loadingIndicator');
        indicator.classList.remove('visible');
    }

    /**
     * 登録モーダル表示
     */
    showRegisterModal() {
        const modal = document.getElementById('registerModal');
        modal.classList.add('visible');
    }

    /**
     * 登録モーダル非表示
     */
    hideRegisterModal() {
        const modal = document.getElementById('registerModal');
        modal.classList.remove('visible');
    }
}

export default UIController;
