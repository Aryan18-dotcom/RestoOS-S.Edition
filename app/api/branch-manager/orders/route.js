import { NextResponse } from "next/server";
import connectToDatabase from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isBranchManagerRole } from "@/lib/roles";
import Order from "@/models/Order";

export async function GET(request) {
  try {
    const session = await getSession();
    if (!session || !isBranchManagerRole(session.role) || !session.branchId || !session.orgId) {
      return NextResponse.json({ error: "Branch Manager access required" }, { status: 403 });
    }
    const url = new URL(request.url);
    const skip = Number(url.searchParams.get("skip") || 0);
    const limit = Number(url.searchParams.get("limit") || 50);
    if (!Number.isInteger(skip) || skip < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return NextResponse.json({ error: "Invalid order pagination" }, { status: 400 });
    }

    await connectToDatabase();
    const orders = await Order.find({ orgId: session.orgId, branchId: session.branchId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit + 1)
      .lean();
    const hasMore = orders.length > limit;
    if (hasMore) orders.pop();
    return NextResponse.json({ orders, hasMore, nextSkip: skip + orders.length });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
