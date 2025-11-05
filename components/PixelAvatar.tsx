import { useEffect, useRef, useState } from 'react';
import * as faceLandmarksDetection from '@tensorflow-models/face-landmarks-detection';
import { computeMetricsFromLandmarks, clamp } from '../utils/face';

const GRID = 32; // logical pixel grid

function useAnimationFrame(callback: (dt: number) => void) {
  const lastRef = useRef<number>(0);
  useEffect(() => {
    let raf: number;
    const loop = (t: number) => {
      const last = lastRef.current || t;
      const dt = (t - last) / 1000;
      lastRef.current = t;
      callback(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [callback]);
}

export default function PixelAvatar() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [ready, setReady] = useState(false);
  const [detector, setDetector] = useState<faceLandmarksDetection.FaceLandmarksDetector | null>(null);
  const [statusText, setStatusText] = useState('Idle');
  const [blinkL, setBlinkL] = useState(0);
  const [blinkR, setBlinkR] = useState(0);
  const [mouth, setMouth] = useState(0);

  useEffect(() => {
    const init = async () => {
      try {
        setStatusText('Requesting camera...');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        setStatusText('Loading face model...');
        const det = await faceLandmarksDetection.createDetector(
          faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,
          {
            runtime: 'mediapipe',
            refineLandmarks: true,
            solutionPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh'
          }
        );
        setDetector(det);
        setReady(true);
        setStatusText('Running');
      } catch (e) {
        console.error(e);
        setStatusText('Error: unable to access camera');
      }
    };
    init();
    return () => {
      const tracks = (videoRef.current?.srcObject as MediaStream | undefined)?.getTracks() || [];
      for (const t of tracks) t.stop();
    };
  }, []);

  useAnimationFrame(async () => {
    if (!ready || !detector) return;
    const video = videoRef.current!;
    if (video.readyState < 2) return;

    const faces = await detector.estimateFaces(video);
    const display = displayCanvasRef.current!;
    const sample = sampleCanvasRef.current!;

    const W = 512, H = 512;
    if (display.width !== W) { display.width = W; display.height = H; }

    const dctx = display.getContext('2d')!;
    dctx.imageSmoothingEnabled = false;
    dctx.clearRect(0, 0, W, H);

    // Prep logical pixel canvas
    const sctx = sample.getContext('2d')!;
    sample.width = GRID; sample.height = GRID;
    sctx.imageSmoothingEnabled = false;
    sctx.clearRect(0,0,GRID,GRID);

    let skin = { r: 235, g: 196, b: 180 };
    let hair = { r: 50, g: 45, b: 40 };

    if (faces[0]) {
      const kp = faces[0].keypoints as Array<{x:number;y:number;z?:number}>;
      const metrics = computeMetricsFromLandmarks(kp, video.videoWidth, video.videoHeight);
      setBlinkL(clamp(1 - metrics.leftEAR * 3, 0, 1));
      setBlinkR(clamp(1 - metrics.rightEAR * 3, 0, 1));
      setMouth(metrics.mouthOpen);

      // Sample skin color from cheek area (bbox center)
      const cx = Math.floor((metrics.bbox?.x ?? video.videoWidth/2) + (metrics.bbox?.width ?? 0)/2);
      const cy = Math.floor((metrics.bbox?.y ?? video.videoHeight/2) + (metrics.bbox?.height ?? 0)/2);

      const tmp = document.createElement('canvas');
      tmp.width = 16; tmp.height = 16;
      const tctx = tmp.getContext('2d')!;
      tctx.drawImage(video, cx - 8, cy - 8, 16, 16, 0, 0, 16, 16);
      const data = tctx.getImageData(0,0,16,16).data;
      let sr=0, sg=0, sb=0, n=0;
      for (let i=0;i<data.length;i+=4){ sr+=data[i]; sg+=data[i+1]; sb+=data[i+2]; n++; }
      if (n>0) skin = { r: Math.round(sr/n), g: Math.round(sg/n), b: Math.round(sb/n) };

      // Sample hair color above forehead (top of bbox)
      const hx = cx; const hy = Math.max(0, Math.floor((metrics.bbox?.y ?? 0) - 20));
      tctx.clearRect(0,0,16,16);
      tctx.drawImage(video, hx - 8, hy - 8, 16, 16, 0, 0, 16, 16);
      const hdata = tctx.getImageData(0,0,16,16).data;
      let hr=0, hg=0, hb=0, hn=0;
      for (let i=0;i<hdata.length;i+=4){ hr+=hdata[i]; hg+=hdata[i+1]; hb+=hdata[i+2]; hn++; }
      if (hn>0) hair = { r: Math.round(hr/hn), g: Math.round(hg/hn), b: Math.round(hb/hn) };
    }

    // Draw a simple pixel avatar on the logical grid
    // Background
    sctx.fillStyle = '#0a0f2a';
    sctx.fillRect(0,0,GRID,GRID);

    // Head base as rounded square (approx)
    const headX = 8, headY = 6, headW = 16, headH = 20;
    sctx.fillStyle = `rgb(${skin.r},${skin.g},${skin.b})`;
    for (let y=0; y<headH; y++) {
      const inset = Math.round(Math.sin((y/headH) * Math.PI) * 2);
      sctx.fillRect(headX + inset, headY + y, headW - inset*2, 1);
    }

    // Hair cap
    sctx.fillStyle = `rgb(${hair.r},${hair.g},${hair.b})`;
    for (let y=0; y<6; y++) {
      const width = headW - (y>3 ? (y-3) : 0);
      sctx.fillRect(headX + Math.floor((headW - width)/2), headY + y, width, 1);
    }

    // Eyes
    const eyeY = headY + 9;
    const leftEyeX = headX + 5;
    const rightEyeX = headX + headW - 7;

    const drawEye = (x:number, y:number, blink:number) => {
      if (blink > 0.6) {
        // closed eye line
        sctx.fillStyle = '#1a1a1a';
        sctx.fillRect(x-1, y, 3, 1);
      } else {
        sctx.fillStyle = '#ffffff';
        sctx.fillRect(x-1, y-1, 3, 2);
        sctx.fillStyle = '#222';
        sctx.fillRect(x, y-1, 1, 1);
      }
    };

    drawEye(leftEyeX, eyeY, blinkL);
    drawEye(rightEyeX, eyeY, blinkR);

    // Mouth
    const mouthY = headY + 16;
    const openness = Math.round(clamp(mouth, 0, 1) * 3);
    if (openness <= 1) {
      sctx.fillStyle = '#671d1d';
      sctx.fillRect(headX + 6, mouthY, headW - 12, 1);
    } else {
      sctx.fillStyle = '#8b2424';
      sctx.fillRect(headX + 7, mouthY-1, headW - 14, 1 + Math.min(3, openness));
      sctx.fillStyle = '#d86c6c'; // tongue highlight
      sctx.fillRect(headX + 9, mouthY + Math.min(1, openness-2), 2, 1);
    }

    // Cheek blush
    sctx.fillStyle = 'rgba(255,120,120,0.6)';
    sctx.fillRect(headX + 2, eyeY + 2, 2, 1);
    sctx.fillRect(headX + headW - 4, eyeY + 2, 2, 1);

    // Upscale to display canvas
    dctx.drawImage(sample, 0, 0, GRID, GRID, 0, 0, W, H);
  });

  const downloadPNG = () => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url; a.download = 'pixel-avatar.png'; a.click();
  };

  return (
    <div className="card">
      <div className="header">
        <div>
          <div className="badge">Live Pixel Avatar</div>
          <h2 style={{margin:'6px 0 0'}}>Your animated pixel-style avatar</h2>
          <div className="small">Give camera permission to generate the avatar in real-time.</div>
        </div>
        <div className="controls">
          <button className="primary" onClick={downloadPNG}>Download PNG</button>
        </div>
      </div>
      <div className="canvasWrap">
        <div className="canvasCol">
          <div className="label">Avatar</div>
          <canvas ref={displayCanvasRef} style={{ width: '100%', aspectRatio: '1 / 1', background:'#0a0f2a', borderRadius: 12, border:'1px solid #1b254f' }} />
        </div>
        <div className="canvasCol">
          <div className="label">Status</div>
          <div className="statRow">
            <div className="stat">{statusText}</div>
            <div className="stat">Blink L: {blinkL.toFixed(2)}</div>
            <div className="stat">Blink R: {blinkR.toFixed(2)}</div>
            <div className="stat">Mouth: {mouth.toFixed(2)}</div>
          </div>
          <div className="label">Camera Preview (hidden)</div>
          <video ref={videoRef} playsInline muted style={{ width:'100%', maxWidth: 0, height:0, opacity:0, position:'absolute', pointerEvents:'none' }}/>
          <canvas ref={sampleCanvasRef} style={{ display: 'none' }} />
          <div className="footer">Built with face landmarks and on-canvas pixel rendering.</div>
        </div>
      </div>
    </div>
  );
}
