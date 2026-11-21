import type jsQR from "jsqr";

type Detector = {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
};

type DetectorConstructor = {
  new (options: { formats: ["qr_code"] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

type Decoder = (video: HTMLVideoElement) => Promise<string | null>;
export type PixelReader = typeof jsQR;

export function warmDecoder() {
  return import("jsqr");
}

async function pixelDecoder(reader?: PixelReader): Promise<Decoder> {
  const jsQR = reader ?? (await warmDecoder()).default;
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Cannot create QR decoder canvas");
  return async (video) => {
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (context.canvas.width !== width || context.canvas.height !== height) {
      context.canvas.width = width;
      context.canvas.height = height;
    }
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

/** From the camera only. The QR-only pixel decoder is loaded on demand. */
export async function createDecoder(reader?: PixelReader): Promise<Decoder> {
  const NativeDetector = (globalThis as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
  if (NativeDetector) {
    try {
      if ((await NativeDetector.getSupportedFormats()).includes("qr_code")) {
        const detector = new NativeDetector({ formats: ["qr_code"] });
        let fallback: Decoder | undefined;
        return async (video) => {
          if (fallback) return fallback(video);
          try {
            return (await detector.detect(video))[0]?.rawValue ?? null;
          } catch {
            fallback = await pixelDecoder(reader);
            return fallback(video);
          }
        };
      }
    } catch {
      // Some engines expose the interface without a usable implementation.
    }
  }
  return pixelDecoder(reader);
}
