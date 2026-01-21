/**
 * メインエントリーポイント
 * PlayCanvasの初期化とカメラプレビューの設定
 */
import * as pc from 'playcanvas';
import CameraManager from './camera-manager.js';
import GeminiClient from './gemini-client.js';
import UIController from './ui-controller.js';

async function init() {
    // PlayCanvas初期化
    const canvas = document.getElementById('application');
    const app = new pc.Application(canvas, {
        graphicsDeviceOptions: {
            alpha: true,
            antialias: true
        }
    });

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);

    // カメラマネージャー初期化
    const cameraManager = new CameraManager();
    const cameraInitialized = await cameraManager.initialize();

    if (!cameraInitialized) {
        alert('カメラへのアクセスが許可されませんでした。設定を確認してください。');
        return;
    }

    // Geminiクライアント初期化
    const geminiClient = new GeminiClient();

    // UI初期化
    const uiController = new UIController(geminiClient, cameraManager);

    // PlayCanvasシーンセットアップ
    setupScene(app, cameraManager);

    // アプリ開始
    app.start();

    // リサイズ対応
    window.addEventListener('resize', () => {
        app.resizeCanvas();
    });

    console.log('App initialized successfully');
}

/**
 * PlayCanvasシーンをセットアップ
 * @param {pc.Application} app
 * @param {CameraManager} cameraManager
 */
function setupScene(app, cameraManager) {
    // カメラエンティティ
    const camera = new pc.Entity('MainCamera');
    camera.addComponent('camera', {
        clearColor: new pc.Color(0, 0, 0),
        projection: pc.PROJECTION_ORTHOGRAPHIC,
        orthoHeight: 1
    });
    camera.setPosition(0, 0, 1);
    app.root.addChild(camera);

    // ビデオテクスチャ作成
    const videoTexture = new pc.Texture(app.graphicsDevice, {
        format: pc.PIXELFORMAT_RGBA8,
        mipmaps: false,
        minFilter: pc.FILTER_LINEAR,
        magFilter: pc.FILTER_LINEAR,
        addressU: pc.ADDRESS_CLAMP_TO_EDGE,
        addressV: pc.ADDRESS_CLAMP_TO_EDGE
    });

    // カメラプレビュー用マテリアル
    const material = new pc.StandardMaterial();
    material.emissive = new pc.Color(1, 1, 1);
    material.emissiveMap = videoTexture;
    material.useLighting = false;
    material.cull = pc.CULLFACE_NONE;
    material.update();

    // プレビュー用Planeエンティティ
    const previewPlane = new pc.Entity('CameraPreview');
    previewPlane.addComponent('render', {
        type: 'plane'
    });
    previewPlane.render.meshInstances[0].material = material;
    previewPlane.setLocalEulerAngles(90, 0, 0);
    app.root.addChild(previewPlane);

    // アスペクト比調整
    const adjustAspect = () => {
        const videoSize = cameraManager.getVideoSize();
        if (videoSize.width === 0 || videoSize.height === 0) return;

        const videoAspect = videoSize.width / videoSize.height;
        const canvasAspect = app.graphicsDevice.width / app.graphicsDevice.height;

        let scaleX = 1;
        let scaleY = 1;

        if (videoAspect > canvasAspect) {
            // ビデオの方が横長
            scaleY = canvasAspect / videoAspect;
        } else {
            // ビデオの方が縦長
            scaleX = videoAspect / canvasAspect;
        }

        // Orthographic cameraの場合、orthoHeight=1なので-1〜1の範囲
        previewPlane.setLocalScale(scaleX * 2, 1, scaleY * 2);
    };

    // フレーム更新
    app.on('update', () => {
        const video = cameraManager.getVideoElement();
        if (video && video.readyState >= 2) {
            videoTexture.setSource(video);
            adjustAspect();
        }
    });

    // 初期アスペクト調整
    window.addEventListener('resize', adjustAspect);
}

// 初期化実行
init().catch(error => {
    console.error('Initialization failed:', error);
    alert('アプリの初期化に失敗しました: ' + error.message);
});
