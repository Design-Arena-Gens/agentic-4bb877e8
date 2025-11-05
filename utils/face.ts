export type FaceMetrics = {
  leftEAR: number;
  rightEAR: number;
  mouthOpen: number;
  centerX: number;
  centerY: number;
  bbox: { x: number; y: number; width: number; height: number } | null;
};

export function eyeAspectRatio(eye: Array<{x:number;y:number}>) {
  // EAR = (||p2-p6|| + ||p3-p5||) / (2 * ||p1-p4||)
  if (eye.length < 6) return 0;
  const d = (a:{x:number;y:number}, b:{x:number;y:number}) => Math.hypot(a.x-b.x, a.y-b.y);
  const ear = (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3]));
  return ear;
}

export function clamp(n:number, min:number, max:number){
  return Math.max(min, Math.min(max, n));
}

export function computeMetricsFromLandmarks(keypoints: Array<{x:number;y:number;z?:number}>, width: number, height: number): FaceMetrics {
  // keypoints coordinates are in pixels for MediaPipe runtime
  const toPt = (i:number) => ({ x: keypoints[i].x, y: keypoints[i].y });

  // Eyes indices for MediaPipe FaceMesh (approx):
  const leftIdx = [33, 160, 158, 133, 153, 144];
  const rightIdx = [362, 385, 387, 263, 373, 380];

  const leftEye = leftIdx.map(toPt);
  const rightEye = rightIdx.map(toPt);

  const leftEAR = eyeAspectRatio(leftEye);
  const rightEAR = eyeAspectRatio(rightEye);

  // Mouth openness based on upper/lower lip distance
  const upperLip = toPt(13);
  const lowerLip = toPt(14);
  const mouthOpen = clamp(Math.hypot(upperLip.x - lowerLip.x, upperLip.y - lowerLip.y) / (height * 0.08), 0, 1);

  // Face bbox from landmarks
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of keypoints) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const bbox = isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null;

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return { leftEAR, rightEAR, mouthOpen, centerX, centerY, bbox };
}
