/** Back camera: open it as large as the phone allows, and turn the current frame into a JPEG. */

export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(window.isSecureContext ? "This browser can't use the camera." : "The camera only works over HTTPS.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      // 4:3 shows the whole sensor (16:9 crops it), so fewer photos are needed.
      video: { facingMode: { ideal: "environment" }, width: { ideal: 4032 }, height: { ideal: 3024 }, aspectRatio: { ideal: 4 / 3 } },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === "NotAllowedError") throw new Error("Camera access was refused. Allow it in the browser's site settings and try again.");
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new Error("No camera was found on this device.");
    throw e;
  }
}

export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

/** Largest long side uploaded: the server never needs more, even for 8K panoramas. */
const MAX_LONG = 2400;

export async function grabFrame(video: HTMLVideoElement): Promise<Blob> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error("The camera isn't ready yet.");
  const scale = Math.min(1, MAX_LONG / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't save the photo."))), "image/jpeg", 0.9),
  );
}
