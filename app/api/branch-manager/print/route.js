import { NextResponse } from "next/server";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { finished } from "node:stream/promises";
import { createRequire } from "node:module";
import connectToDatabase from "@/lib/db";
import { getSession, isValidObjectId } from "@/lib/auth";
import { isBranchManagerRole } from "@/lib/roles";
import Branch from "@/models/Branch";
import Order from "@/models/Order";
import { formatTokenNumber } from "@/lib/order-token";
import QRCode from "qrcode";

export const runtime = "nodejs";
const require = createRequire(import.meta.url);
const { getPrinters, print } = require("pdf-to-printer");
const PDFDocument = require("pdfkit");

function formatMoney(value) {
  return `Rs. ${Number(value || 0).toFixed(2)}`;
}

function drawDivider(document) {
  const left = document.page.margins.left;
  const right = document.page.width - document.page.margins.right;
  const y = document.y + 3;
  document.save()
    .lineWidth(0.5)
    .strokeColor("#b8c0bc")
    .dash(2, { space: 2 })
    .moveTo(left, y)
    .lineTo(right, y)
    .stroke()
    .undash()
    .restore();
  document.y = y + 8;
}

async function createOrderPdf(filePath, { target, branch, order }) {
  const document = new PDFDocument({ size: [226, 792], margin: 18 });
  const output = createWriteStream(filePath);
  const completion = finished(output);
  document.pipe(output);

  const left = document.page.margins.left;
  const contentWidth = document.page.width - left - document.page.margins.right;
  if (target === "kot") {
    document.font("Helvetica-Bold").fontSize(9).fillColor("#176b4d")
      .text("KITCHEN ORDER TICKET", { align: "center" });
    document.moveDown(0.2).font("Helvetica-Bold").fontSize(16).fillColor("#17211d")
      .text(branch.name || "Kitchen", { align: "center" });
  } else {
    document.font("Helvetica-Bold").fontSize(15).fillColor("#17211d")
      .text(branch.name || "Restaurant", { align: "center" });
    document.font("Helvetica").fontSize(8).fillColor("#555555");
    if (branch.address) document.text(branch.address, { align: "center" });
    if (branch.gstin) document.text(`GSTIN: ${branch.gstin}`, { align: "center" });
    document.moveDown(0.25).font("Helvetica-Bold").fontSize(9).fillColor("#176b4d")
      .text("ORDER BILL", { align: "center" });
  }

  drawDivider(document);
  const tokenRowTop = document.y;
  document.font("Helvetica").fontSize(8).fillColor("#777777")
    .text("TOKEN NUMBER", left, tokenRowTop, { width: contentWidth / 2 });
  document.text(target === "bill" ? "DATE & TIME" : "TIME", left + contentWidth / 2, tokenRowTop, {
    width: contentWidth / 2,
    align: "right",
  });
  document.font("Helvetica-Bold").fontSize(20).fillColor("#17211d")
    .text(`#${formatTokenNumber(order.tokenNumber)}`, left, tokenRowTop + 11, { width: contentWidth / 2 });
  document.font("Helvetica").fontSize(target === "bill" ? 8 : 9)
    .text(
      target === "bill"
        ? new Date(order.createdAt).toLocaleString("en-IN")
        : new Date(order.createdAt).toLocaleTimeString("en-IN"),
      left + contentWidth / 2,
      tokenRowTop + 17,
      { width: contentWidth / 2, align: "right" },
    );
  document.y = tokenRowTop + 41;
  drawDivider(document);

  if (order.customerName) {
    const phone = target === "bill" && order.customerPhone ? `  ${order.customerPhone}` : "";
    document.font("Helvetica").fontSize(9).fillColor("#17211d")
      .text(`Customer: ${order.customerName}${phone}`);
    document.moveDown(0.6);
  }

  if (target === "bill") {
    const tableHeaderY = document.y;
    document.font("Helvetica-Bold").fontSize(8).fillColor("#777777")
      .text("ITEM", left, tableHeaderY, { width: contentWidth - 90 });
    document.text("QTY", left + contentWidth - 82, tableHeaderY, { width: 25, align: "right" });
    document.text("AMOUNT", left + contentWidth - 52, tableHeaderY, { width: 52, align: "right" });
    document.y = tableHeaderY + 10;
    document.moveDown(0.5);
    drawDivider(document);
  }

  for (const item of order.items) {
    const itemTop = document.y;
    if (target === "bill") {
      document.font("Helvetica").fontSize(9).fillColor("#17211d")
        .text(item.name, left, itemTop, { width: contentWidth - 87 });
      document.text(String(item.quantity), left + contentWidth - 82, itemTop, { width: 25, align: "right" });
      document.text(formatMoney(item.total), left + contentWidth - 52, itemTop, { width: 52, align: "right" });
      document.font("Helvetica").fontSize(7).fillColor("#777777")
        .text(`${formatMoney(item.unitPrice)} each`, left, itemTop + 11, { width: contentWidth - 87 });
      document.y = Math.max(document.y, itemTop + 20);
    } else {
      document.font("Helvetica-Bold").fontSize(11).fillColor("#17211d")
        .text(`${item.quantity} × ${item.name}`);
    }
    if (item.specialNote) {
      document.moveDown(0.25).font("Helvetica").fontSize(8).fillColor("#9a5a16")
        .text(`Note: ${item.specialNote}`);
    }
    document.moveDown(target === "kot" ? 0.6 : 0.35);
  }
  if (order.notes) {
    document.moveDown(0.25).font("Helvetica-Bold").fontSize(8).fillColor("#8a4b08")
      .text("Order note:");
    document.font("Helvetica").fontSize(8).text(order.notes);
  }

  if (target === "bill") {
    document.moveDown(0.4);
    drawDivider(document);
    const totalRow = (label, value, options = {}) => {
      const rowY = document.y;
      document.font(options.bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(options.size || 9)
        .fillColor(options.color || "#17211d")
        .text(label, left, rowY, { width: contentWidth / 2 });
      document.text(value, left + contentWidth / 2, rowY, {
        width: contentWidth / 2,
        align: "right",
      });
      document.y = rowY + (options.size || 9) + 3;
    };
    totalRow("Subtotal", formatMoney(order.subtotal), { color: "#777777" });
    if (order.discountAmount) {
      totalRow(`Discount (${order.discountPercent}%)`, `-${formatMoney(order.discountAmount)}`, { color: "#16803c" });
    }
    totalRow("Tax", formatMoney(order.taxAmount), { color: "#777777" });
    drawDivider(document);
    totalRow("Total", formatMoney(order.grandTotal), { bold: true, size: 13 });
    totalRow("Paid by", order.paymentMode, { color: "#777777", size: 8 });

    if (branch.upiId && branch.payerName) {
      const upiUri = `upi://pay?pa=${encodeURIComponent(branch.upiId)}&pn=${encodeURIComponent(branch.payerName)}&am=${Number(order.grandTotal).toFixed(2)}&cu=INR&tn=Order_${formatTokenNumber(order.tokenNumber)}`;
      const qrCode = await QRCode.toBuffer(upiUri, { width: 220, margin: 1 });
      document.moveDown(0.5);
      const qrTop = document.y;
      document.image(qrCode, left + 5, qrTop, { width: 86, height: 86 });
      document.font("Helvetica-Bold").fontSize(8).fillColor("#176b4d")
        .text("SCAN TO PAY", left + 99, qrTop + 12, { width: contentWidth - 99 });
      document.font("Helvetica-Bold").fontSize(11).fillColor("#17211d")
        .text(formatMoney(order.grandTotal), left + 99, qrTop + 28, { width: contentWidth - 99 });
      document.font("Helvetica").fontSize(8).fillColor("#555555")
        .text(branch.payerName, left + 99, qrTop + 45, { width: contentWidth - 99 });
      document.text(branch.upiId, left + 99, qrTop + 58, { width: contentWidth - 99 });
      document.y = qrTop + 91;
    }
    document.moveDown(0.6).font("Helvetica").fontSize(8).fillColor("#777777")
      .text("Thank you!", { align: "center" });
  }
  document.end();
  await completion;
}

export async function POST(request) {
  const session = await getSession();
  if (!session || !isBranchManagerRole(session.role) || !session.orgId || !session.branchId) {
    return NextResponse.json({ error: "Branch Manager access required" }, { status: 403 });
  }
  if (process.platform !== "win32") {
    return NextResponse.json(
      { error: "Server printing requires the POS server to run on Windows." },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => null);
  if (
    !body ||
    !isValidObjectId(body.orderId) ||
    !["bill", "kot"].includes(body.target) ||
    typeof body.printerName !== "string" ||
    !body.printerName.trim()
  ) {
    return NextResponse.json({ error: "Order, print type, and printer are required." }, { status: 400 });
  }

  try {
    const installedPrinters = await getPrinters();
    const printer = installedPrinters.find((entry) => entry.name === body.printerName);
    if (!printer) {
      return NextResponse.json({ error: "The selected printer is not installed on the POS server." }, { status: 400 });
    }

    await connectToDatabase();
    const [branch, order] = await Promise.all([
      Branch.findOne({
        _id: session.branchId,
        orgId: session.orgId,
        isActive: true,
        }).select("name address gstin upiId payerName").lean(),
      Order.findOne({
        _id: body.orderId,
        orgId: session.orgId,
        branchId: session.branchId,
      }).lean(),
    ]);
    if (!branch || !order) {
      return NextResponse.json({ error: "Branch or order was not found." }, { status: 404 });
    }

    const temporaryDirectory = path.join(os.tmpdir(), `resto-pos-${randomUUID()}`);
    const pdfPath = path.join(temporaryDirectory, `${body.target}.pdf`);
    await mkdir(temporaryDirectory);
    try {
      await createOrderPdf(pdfPath, { target: body.target, branch, order });
      await print(pdfPath, { printer: printer.name, silent: true });
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }

    return NextResponse.json({ success: true, printer: printer.name });
  } catch (error) {
    return NextResponse.json(
      { error: `Could not print to ${body.printerName}: ${error.message}` },
      { status: 500 },
    );
  }
}
