"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ClipboardList, Pencil, RefreshCw } from "lucide-react";
import { formatTokenNumber } from "@/lib/order-token";

const money = (value) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
}).format(value || 0);

const PAGE_SIZE = 50;

export default function PosOrders() {
  const [orders, setOrders] = useState([]);
  const nextSkip = useRef(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const loadOrders = useCallback(async (append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    const skip = append ? nextSkip.current : 0;
    try {
      const response = await fetch(`/api/branch-manager/orders?skip=${skip}&limit=${PAGE_SIZE}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load orders");
      setOrders((current) => append ? [...current, ...result.orders] : result.orders);
      nextSkip.current = result.nextSkip;
      setHasMore(result.hasMore);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <main className="min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/pos" className="inline-flex items-center gap-2 text-sm font-semibold text-forest">
          <ArrowLeft size={17} /> Back to POS
        </Link>
        <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-forest">Order history</p>
            <h1 className="mt-1 text-3xl font-bold">Orders</h1>
            <p className="mt-2 text-sm text-black/55">Browse branch orders and reopen an order in POS to edit it.</p>
          </div>
          <button onClick={() => loadOrders()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-black/10 bg-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </header>

        {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}

        <section className="mt-6 overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-black/5 px-5 py-4">
            <ClipboardList size={18} className="text-forest" />
            <h2 className="font-bold">Branch orders</h2>
            {!loading && <span className="text-xs text-black/45">{orders.length} loaded</span>}
          </div>
          {loading ? (
            <p className="p-8 text-center text-sm text-black/50">Loading orders…</p>
          ) : !orders.length ? (
            <p className="p-8 text-center text-sm text-black/50">No orders recorded for this branch.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-sm">
                <thead>
                  <tr className="border-b border-black/10 bg-paper text-left text-xs font-semibold uppercase tracking-wide text-black/50">
                    <th className="px-4 py-3">Token</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Date & time</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {orders.map((order) => (
                    <tr key={order._id} className="align-top hover:bg-paper/60">
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-bold">#{formatTokenNumber(order.tokenNumber)}</td>
                      <td className="px-4 py-3">{order.customerName || "—"}</td>
                      <td className="max-w-sm px-4 py-3 text-xs text-black/60">
                        {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{money(order.grandTotal)}</td>
                      <td className="px-4 py-3">{order.paymentMode}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-black/55">{new Date(order.createdAt).toLocaleString("en-IN")}</td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/pos?editOrder=${encodeURIComponent(order._id)}`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-forest px-3 py-2 text-xs font-bold text-white">
                          <Pencil size={13} /> Edit in POS
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {hasMore && (
            <div className="border-t border-black/5 p-4 text-center">
              <button onClick={() => loadOrders(true)} disabled={loadingMore} className="rounded-lg border border-black/10 px-4 py-2 text-sm font-semibold disabled:opacity-50">
                {loadingMore ? "Loading…" : "Load older orders"}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
