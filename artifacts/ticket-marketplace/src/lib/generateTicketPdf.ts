import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import type { Ticket } from "@workspace/api-client-react";
import { customFetch } from "@workspace/api-client-react";

const PAGE_W = 210;
const PAGE_H = 80;
const SCALE = 10;
const W = PAGE_W * SCALE;
const H = PAGE_H * SCALE;

const LEFT_BAR_MM = 7;
const STUB_W_MM = 68;
const MAIN_W_MM = PAGE_W - LEFT_BAR_MM - STUB_W_MM;
const STUB_X_MM = PAGE_W - STUB_W_MM;

const BG = "#050505";
const BG_MID = "#0f0f0f";
const ACCENT = "#ff6b00";
const TEXT = "#ffffff";
const MUTED = "#a0a0a0";
const GLASS = "rgba(255,255,255,0.08)";
const GLASS_BORDER = "rgba(255,255,255,0.12)";

const LEFT_BAR_PX = LEFT_BAR_MM * SCALE;
const MAIN_W_PX = MAIN_W_MM * SCALE;
const STUB_X_PX = STUB_X_MM * SCALE;
const STUB_W_PX = STUB_W_MM * SCALE;

let fontsReady = false;

async function ensureFonts() {
  if (fontsReady) return;
  const weights = ["400", "500", "700"];
  await Promise.all(
    weights.map((w) =>
      document.fonts.load(`${w} 16px "Space Grotesk"`).catch(() => undefined),
    ),
  );
  fontsReady = true;
}

async function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });

  try {
    return await load(url);
  } catch {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Image inaccessible");
    const objectUrl = URL.createObjectURL(await response.blob());
    try {
      return await load(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function formatTicketDate(dateString: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(dateString));
}

function formatTicketTime(dateString: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(dateString))
    .replace(":", "h");
}

function seatInfo(ticket: Ticket) {
  return {
    gate: String(ticket.ticketTypeId).padStart(2, "0"),
    row: String((ticket.id % 30) + 1).padStart(2, "0"),
    seat: String((ticket.id % 50) + 1).padStart(2, "0"),
  };
}

function sanitizeFilename(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawLeftBar(ctx: CanvasRenderingContext2D, ticketId: number) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#3d2314");
  grad.addColorStop(1, ACCENT);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LEFT_BAR_PX, H);

  ctx.save();
  ctx.translate(LEFT_BAR_PX / 2, H / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = TEXT;
  ctx.font = '500 22px "Space Grotesk", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(`N° ${String(ticketId).padStart(8, "0")}`, 0, 0);
  ctx.restore();
}

function drawPerforation(ctx: CanvasRenderingContext2D) {
  const x = STUB_X_PX;
  ctx.fillStyle = BG;
  ctx.fillRect(x - 2, 0, 4, H);

  const notch = 18;
  ctx.fillStyle = TEXT;
  ctx.beginPath();
  ctx.moveTo(x - notch, 8);
  ctx.lineTo(x + notch, 8);
  ctx.lineTo(x, 8 + notch);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - notch, H - 8);
  ctx.lineTo(x + notch, H - 8);
  ctx.lineTo(x, H - 8 - notch);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.35)";
  for (let y = 30; y < H - 30; y += 22) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMainBackground(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  eventImg: HTMLImageElement | null,
) {
  if (eventImg) {
    const ratio = eventImg.width / eventImg.height;
    const areaRatio = w / H;
    let dw = w;
    let dh = H;
    let dx = x;
    let dy = 0;
    if (ratio > areaRatio) {
      dw = H * ratio;
      dx = x + (w - dw) / 2;
    } else {
      dh = w / ratio;
      dy = (H - dh) / 2;
    }
    ctx.drawImage(eventImg, dx, dy, dw, dh);
  } else {
    const grad = ctx.createLinearGradient(x, 0, x + w, H);
    grad.addColorStop(0, "#1a1010");
    grad.addColorStop(1, BG);
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, w, H);
  }

  const cx = x + w / 2;
  const overlay = ctx.createRadialGradient(cx, H / 2, w * 0.1, cx, H / 2, w * 0.75);
  overlay.addColorStop(0, "rgba(5,5,5,0.55)");
  overlay.addColorStop(0.6, "rgba(5,5,5,0.78)");
  overlay.addColorStop(1, "rgba(5,5,5,0.9)");
  ctx.fillStyle = overlay;
  ctx.fillRect(x, 0, w, H);
}

function drawMainSection(
  ctx: CanvasRenderingContext2D,
  ticket: Ticket,
  eventImg: HTMLImageElement | null,
): number {
  const x = LEFT_BAR_PX;
  const w = MAIN_W_PX;
  const centerX = x + w / 2;
  const maxTextW = w * 0.88;

  drawMainBackground(ctx, x, w, eventImg);

  const TITLE_SIZE = 60;
  const TITLE_LH = 66;
  const BADGE_H = 36;
  const INFO_H = 76;
  const GAP_TITLE_BADGE = 20;
  const GAP_BADGE_INFO = 28;

  ctx.font = `700 ${TITLE_SIZE}px "Space Grotesk", sans-serif`;
  const titleLines = wrapText(ctx, ticket.eventTitle.toUpperCase(), maxTextW);
  const titleBlockH = titleLines.length * TITLE_LH;
  const totalBlockH = titleBlockH + GAP_TITLE_BADGE + BADGE_H + GAP_BADGE_INFO + INFO_H;
  const blockTop = (H - totalBlockH) / 2;
  const contentCenterY = blockTop + totalBlockH / 2;

  ctx.textAlign = "center";
  ctx.fillStyle = TEXT;
  titleLines.forEach((line, i) => {
    ctx.font = `700 ${TITLE_SIZE}px "Space Grotesk", sans-serif`;
    ctx.fillText(line, centerX, blockTop + i * TITLE_LH + TITLE_SIZE * 0.85);
  });

  const badgeText = ticket.ticketTypeName.toUpperCase();
  ctx.font = '700 20px "Space Grotesk", sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 40;
  const badgeY = blockTop + titleBlockH + GAP_TITLE_BADGE;
  ctx.fillStyle = ACCENT;
  roundRect(ctx, centerX - badgeW / 2, badgeY, badgeW, BADGE_H, 10);
  ctx.fill();
  ctx.fillStyle = TEXT;
  ctx.fillText(badgeText, centerX, badgeY + 25);

  const infoW = Math.min(maxTextW, 820);
  const infoX = centerX - infoW / 2;
  const infoY = badgeY + BADGE_H + GAP_BADGE_INFO;

  ctx.fillStyle = GLASS;
  roundRect(ctx, infoX, infoY, infoW, INFO_H, 14);
  ctx.fill();
  ctx.strokeStyle = GLASS_BORDER;
  ctx.lineWidth = 1.5;
  roundRect(ctx, infoX, infoY, infoW, INFO_H, 14);
  ctx.stroke();

  const cols = [
    { label: "Lieu", value: ticket.eventVenue },
    { label: "Date", value: formatTicketDate(ticket.eventDate) },
    { label: "Heure", value: formatTicketTime(ticket.eventDate) },
  ];
  const colW = infoW / 3;
  cols.forEach((col, i) => {
    const colCenter = infoX + i * colW + colW / 2;
    ctx.font = '500 16px "Space Grotesk", sans-serif';
    ctx.fillStyle = MUTED;
    ctx.fillText(col.label.toUpperCase(), colCenter, infoY + 28);
    ctx.font = '700 22px "Space Grotesk", sans-serif';
    ctx.fillStyle = TEXT;
    const valLines = wrapText(ctx, col.value, colW - 24);
    ctx.fillText(valLines[0] ?? col.value, colCenter, infoY + 58);
  });

  ctx.font = '400 18px "Space Grotesk", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(ticket.holderName, centerX, H - 24);

  return contentCenterY;
}

async function drawStub(
  ctx: CanvasRenderingContext2D,
  qrDataUrl: string,
  ticket: Ticket,
  contentCenterY: number,
) {
  const x = STUB_X_PX;
  const w = STUB_W_PX;
  const centerX = x + w / 2;

  ctx.fillStyle = BG_MID;
  ctx.fillRect(x, 0, w, H);

  const qrImg = await loadHtmlImage(qrDataUrl);

  const qrSize = 190;
  const qrPad = 14;
  const qrBox = qrSize + qrPad * 2;
  const qrX = centerX - qrBox / 2;
  const qrY = contentCenterY - qrBox / 2;

  ctx.fillStyle = "#ffffff";
  roundRect(ctx, qrX, qrY, qrBox, qrBox, 14);
  ctx.fill();
  ctx.drawImage(qrImg, qrX + qrPad, qrY + qrPad, qrSize, qrSize);

  const entryY = qrY + qrBox + 28;
  ctx.font = '700 26px "Space Grotesk", sans-serif';
  ctx.fillStyle = ACCENT;
  ctx.textAlign = "center";
  ctx.fillText("ENTRÉE", centerX, entryY);

  const { gate, row, seat } = seatInfo(ticket);
  ctx.font = '500 19px "Space Grotesk", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`Porte ${gate}  ·  Rang ${row}  ·  Siège ${seat}`, centerX, H - 48);
}

async function renderTicketToDataUrl(ticket: Ticket): Promise<string> {
  await ensureFonts();

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas non disponible");

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  let eventImg: HTMLImageElement | null = null;
  if (ticket.eventImageUrl) {
    try {
      eventImg = await loadHtmlImage(ticket.eventImageUrl);
    } catch {
      eventImg = null;
    }
  }

  drawLeftBar(ctx, ticket.id);
  const contentCenterY = drawMainSection(ctx, ticket, eventImg);
  drawPerforation(ctx);

  const qrDataUrl = await QRCode.toDataURL(ticket.qrCode, {
    margin: 1,
    width: 512,
    errorCorrectionLevel: "H",
    color: { dark: "#121212", light: "#FFFFFF" },
  });

  await drawStub(ctx, qrDataUrl, ticket, contentCenterY);

  ctx.strokeStyle = GLASS_BORDER;
  ctx.lineWidth = 2;
  roundRect(ctx, 1, 1, W - 2, H - 2, 20);
  ctx.stroke();

  return canvas.toDataURL("image/jpeg", 0.94);
}

export async function generateTicketPdf(ticket: Ticket): Promise<jsPDF> {
  const dataUrl = await renderTicketToDataUrl(ticket);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [PAGE_W, PAGE_H] });
  doc.addImage(dataUrl, "JPEG", 0, 0, PAGE_W, PAGE_H);
  return doc;
}

export async function downloadTicketPdf(ticket: Ticket): Promise<void> {
  const doc = await generateTicketPdf(ticket);
  const filename = `billet-${ticket.id}-${sanitizeFilename(ticket.eventTitle)}.pdf`;
  doc.save(filename);
  void customFetch(`/api/tickets/${ticket.id}/pdf-download`, { method: "POST" }).catch(() => {});
}
