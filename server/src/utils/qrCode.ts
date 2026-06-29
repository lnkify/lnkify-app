import QRCode from "qrcode";

export type QRFormat = "svg" | "png" | "data";
export const QR_DEFAULT_SIZE = 256;
export const QR_MAX_SIZE = 1024;

export async function generateQRCode(
  url: string,
  format: QRFormat = "svg",
  size: number = QR_DEFAULT_SIZE,
  ecc: string = "M",
): Promise<string> {
  const clampedSize = Math.min(Math.max(size, 64), QR_MAX_SIZE);
  const errorCorrectionLevel = (["L", "M", "Q", "H"].includes(ecc) ? ecc : "M") as QRCode.QRCodeErrorCorrectionLevel;

  if (format === "png") {
    const dataUrl = await QRCode.toDataURL(url, {
      width: clampedSize,
      errorCorrectionLevel,
      margin: 2,
    });
    return dataUrl;
  }

  const svg = await QRCode.toString(url, {
    type: "svg",
    width: clampedSize,
    errorCorrectionLevel,
    margin: 2,
  });
  return svg;
}
