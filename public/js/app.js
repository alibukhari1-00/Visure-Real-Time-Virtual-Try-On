// ============================================
// REAL-TIME VIRTUAL TRY-ON APPLICATION
// Using MediaPipe Pose Detection
// ============================================

class VirtualTryOnApp {
    constructor() {
        // DOM Elements
        this.video = document.getElementById('webcam');
        this.canvas = document.getElementById('canvas');
        this.overlay = document.getElementById('overlay');
        this.loading = document.getElementById('loading');
        this.status = document.getElementById('status');

        // Contexts
        this.canvasCtx = this.canvas.getContext('2d');
        this.overlayCtx = this.overlay.getContext('2d');

        // State
        this.cameraRunning = false;
        this.currentCamera = 'user';
        this.currentGarment = 'tshirt-white'; // ✅ updated default
        this.currentColor = '#45B7D1';
        this.showSkeleton = true;
        this.showKeypoints = true;
        this.garmentOpacity = 0.8;
        this.capturedPhotos = [];

        // MediaPipe
        this.pose = null;
        this.camera = null;

        // Garment images storage
        this.garmentImages = {};
        this.loadGarmentImages();

        this.init();
    }

    async init() {
        this.setupEventListeners();
        await this.initializeMediaPipe();
        this.showStatus('Ready! Click "Start Camera"');
    }

    setupEventListeners() {
        // Camera controls
        document.getElementById('startCamera').addEventListener('click', () => this.startCamera());
        document.getElementById('stopCamera').addEventListener('click', () => this.stopCamera());
        document.getElementById('switchCamera').addEventListener('click', () => this.switchCamera());

        // ✅ NEW Garment Selection (Gallery)
        document.querySelectorAll('.garment-item').forEach(item => {
            item.addEventListener('click', (e) => {
                document.querySelectorAll('.garment-item')
                    .forEach(i => i.classList.remove('active'));

                e.currentTarget.classList.add('active');
                this.currentGarment = e.currentTarget.dataset.garment;

                console.log('👕 Selected:', this.currentGarment);
            });
        });

        // Color selection
        document.querySelectorAll('.color-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.color-btn')
                    .forEach(b => b.classList.remove('active'));
                e.currentTarget.classList.add('active');
                this.currentColor = e.currentTarget.dataset.color;
            });
        });

        // Settings
        document.getElementById('showSkeleton')
            .addEventListener('change', e => this.showSkeleton = e.target.checked);

        document.getElementById('showKeypoints')
            .addEventListener('change', e => this.showKeypoints = e.target.checked);

        document.getElementById('opacity')
            .addEventListener('input', e => {
                this.garmentOpacity = e.target.value / 100;
                document.getElementById('opacityValue').textContent = e.target.value + '%';
            });

        // Capture
        document.getElementById('capture')
            .addEventListener('click', () => this.capturePhoto());
    }

    async initializeMediaPipe() {
        this.pose = new Pose({
            locateFile: file =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`
        });

        this.pose.setOptions({
            modelComplexity: 1,
            smoothLandmarks: true,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        this.pose.onResults(results => this.onPoseResults(results));
        this.loading.style.display = 'none';
    }

    async startCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: this.currentCamera }
            });

            this.video.srcObject = stream;

            await new Promise(resolve => {
                this.video.onloadedmetadata = resolve;
            });

            this.canvas.width = this.video.videoWidth;
            this.canvas.height = this.video.videoHeight;
            this.overlay.width = this.video.videoWidth;
            this.overlay.height = this.video.videoHeight;

            this.camera = new Camera(this.video, {
                onFrame: async () => {
                    await this.pose.send({ image: this.video });
                }
            });

            await this.camera.start();

            this.cameraRunning = true;
            this.updateCameraButtons();
            this.showStatus('Camera running');
        } catch (error) {
            alert('Camera access denied.');
        }
    }

    stopCamera() {
        if (this.video.srcObject) {
            this.video.srcObject.getTracks().forEach(track => track.stop());
            this.video.srcObject = null;
        }
        if (this.camera) this.camera.stop();

        this.cameraRunning = false;
        this.updateCameraButtons();
        this.clearCanvas();
    }

    async switchCamera() {
        this.currentCamera = this.currentCamera === 'user'
            ? 'environment' : 'user';
        this.stopCamera();
        await this.startCamera();
    }

    onPoseResults(results) {
        if (!results.poseLandmarks) return;

        this.canvasCtx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.overlayCtx.clearRect(0, 0, this.overlay.width, this.overlay.height);

        this.canvasCtx.drawImage(
            results.image,
            0,
            0,
            this.canvas.width,
            this.canvas.height
        );

        if (this.showSkeleton) this.drawSkeleton(results.poseLandmarks);
        if (this.showKeypoints) this.drawKeypoints(results.poseLandmarks);

        this.drawGarment(results.poseLandmarks);
    }

    drawGarment(landmarks) {
    const ls = landmarks[11];
    const rs = landmarks[12];
    const lh = landmarks[23];
    const rh = landmarks[24];

    if (!ls || !rs || !lh || !rh) return;

    const garmentImg = this.garmentImages[this.currentGarment];
    if (!garmentImg) return;

    const lsX = ls.x * this.canvas.width;
    const lsY = ls.y * this.canvas.height;
    const rsX = rs.x * this.canvas.width;
    const rsY = rs.y * this.canvas.height;
    const lhY = lh.y * this.canvas.height;

    // Better size calculation
    const shoulderWidth = Math.abs(rsX - lsX);
    const torsoHeight = Math.abs(lhY - lsY);

    const width = shoulderWidth * 1.5;
    const height = torsoHeight * 1.4;

    const centerX = (lsX + rsX) / 2;
    const centerY = lsY + torsoHeight * 0.15; // 👈 shift downward slightly

    const angle = Math.atan2(rsY - lsY, rsX - lsX);

    this.overlayCtx.save();
    this.overlayCtx.globalAlpha = this.garmentOpacity;

    this.overlayCtx.translate(centerX, centerY);
    this.overlayCtx.rotate(angle);

    // 👇 Important: Move image UP slightly so neckline aligns with shoulders
    this.overlayCtx.drawImage(
        garmentImg,
        -width / 2,
        -height * 0.25,
        width,
        height
    );

    this.overlayCtx.restore();
}

    drawSkeleton(landmarks) {
        const connections = [[11,12],[11,13],[12,14],[11,23],[12,24]];
        this.canvasCtx.strokeStyle = '#00ff00';
        this.canvasCtx.lineWidth = 3;

        connections.forEach(([a,b]) => {
            const p1 = landmarks[a];
            const p2 = landmarks[b];
            if (!p1 || !p2) return;

            this.canvasCtx.beginPath();
            this.canvasCtx.moveTo(p1.x*this.canvas.width, p1.y*this.canvas.height);
            this.canvasCtx.lineTo(p2.x*this.canvas.width, p2.y*this.canvas.height);
            this.canvasCtx.stroke();
        });
    }

    drawKeypoints(landmarks) {
        [11,12,23,24].forEach(i => {
            const p = landmarks[i];
            if (!p) return;
            this.canvasCtx.beginPath();
            this.canvasCtx.arc(
                p.x*this.canvas.width,
                p.y*this.canvas.height,
                5,0,2*Math.PI
            );
            this.canvasCtx.fillStyle = '#ff0000';
            this.canvasCtx.fill();
        });
    }

    loadGarmentImages() {
        const garments = [
            'tshirt-white',
            'tshirt-black',
            'jacket-blue',
            'jacket-red',
            'dress-pink',
            'hoodie-gray'
        ];

        garments.forEach(id => {
            const img = new Image();
            img.src = `images/garments/${id}.png`;
            img.onload = () => {
                this.garmentImages[id] = img;
                console.log('Loaded:', id);
            };
        });
    }

    capturePhoto() {
        const temp = document.createElement('canvas');
        temp.width = this.canvas.width;
        temp.height = this.canvas.height;
        const ctx = temp.getContext('2d');

        ctx.drawImage(this.canvas, 0, 0);
        ctx.drawImage(this.overlay, 0, 0);

        const url = temp.toDataURL('image/png');

        const a = document.createElement('a');
        a.href = url;
        a.download = 'tryon.png';
        a.click();
    }

    updateCameraButtons() {
        document.getElementById('startCamera').disabled = this.cameraRunning;
        document.getElementById('stopCamera').disabled = !this.cameraRunning;
        document.getElementById('switchCamera').disabled = !this.cameraRunning;
        document.getElementById('capture').disabled = !this.cameraRunning;
    }

    showStatus(msg, duration=3000){
        this.status.textContent = msg;
        this.status.classList.add('show');
        setTimeout(()=>this.status.classList.remove('show'),duration);
    }

    clearCanvas() {
        this.canvasCtx.clearRect(0,0,this.canvas.width,this.canvas.height);
        this.overlayCtx.clearRect(0,0,this.overlay.width,this.overlay.height);
    }
}

window.addEventListener('load', () => {
    new VirtualTryOnApp();
});