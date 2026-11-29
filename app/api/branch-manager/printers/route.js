import { NextResponse } from "next/server";
import { createRequire } from "node:module";
import { getSession } from "@/lib/auth";
import { isBranchManagerRole } from "@/lib/roles";

export const runtime = "nodejs";
const require = createRequire(import.meta.url);
const { getPrinters } = require("pdf-to-printer");

export async function GET() {
  const session = await getSession();
  if (!session || !isBranchManagerRole(session.role) || !session.orgId || !session.branchId) {
    return NextResponse.json({ error: "Branch Manager access required" }, { status: 403 });
  }
  if (process.platform !== "win32") {
    return NextResponse.json(
      { error: "Printer discovery requires the POS server to run on Windows." },
      { status: 503 },
    );
  }

  try {
    const printers = await getPrinters();
    return NextResponse.json({
      printers: printers.map((printer) => ({
        deviceId: printer.deviceId,
        name: printer.name,
        paperSizes: printer.paperSizes,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Could not discover Windows printers: ${error.message}` },
      { status: 500 },
    );
  }
}
