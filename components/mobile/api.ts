"use client";

export type ApiUser = { id: number; name: string; email: string; role: "admin" | "staff" };

export type OrgInfo = {
  name: string;
  name_en?: string | null;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  trade_license?: string | null;
  bin?: string | null;
  invoice_note?: string | null;
};

export type MetaInfo = {
  doc_types: Record<string, string>;
  party_kinds: Record<string, string>;
  pay_methods: Record<string, string>;
  location_kinds: Record<string, string>;
};

export type SummaryData = {
  titles: number;
  copies: number;
  stock_cost_value: number;
  stock_mrp_value: number;
  receivable: number;
  payable: number;
  low_stock: number;
  sales_today: number;
  sales_month: number;
  collected_today: number;
};

export type BookItem = {
  id: number;
  title: string;
  author: string;
  isbn: string | null;
  category: string | null;
  mrp: number;
  cost: number;
  sale_rate: number;
  wholesale_rate: number;
  producer_id: number | null;
  reorder_level: number;
  active: boolean;
  stock: number;
};

export type BookDetail = BookItem & {
  subtitle: string | null;
  translator: string | null;
  edition: string | null;
  format: string;
  pages: number | null;
  pub_year: number | null;
  sale_discount: number;
  wholesale_discount: number;
  producer_name: string | null;
  stock: { location_id: number; location: string; kind: string; qty: number }[];
  stock_total: number;
};

export type LocationItem = { id: number; name: string; kind: string; address: string | null; copies: number };

export type PartyItem = {
  id: number;
  name: string;
  kind: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  default_discount: number;
  active: boolean;
  balance: number;
};

export type PartyDetail = PartyItem & {
  note: string | null;
  dues: { id: number; doc_no: string; doc_date: string; type: string; total: number; due: number }[];
  ledger: {
    entry_date: string;
    source: string;
    source_id: number;
    ref_no: string;
    kind: string;
    amount: number;
    running: number;
  }[];
};

export type PricingLine = {
  book_id: number;
  unit_price: number;
  discount_pct: number;
  sale_price: number;
  own: boolean;
};

export type DocumentSummary = {
  id: number;
  doc_no: string;
  type: string;
  doc_date: string;
  status: string;
  party: string | null;
  party_id: number | null;
  copies: number;
  amount: number;
  due: number | null;
  on_account: boolean;
};

export type DocumentDetail = {
  id: number;
  doc_no: string;
  type: string;
  type_label: string;
  doc_date: string;
  status: string;
  on_account: boolean;
  reference: string | null;
  note: string | null;
  void_reason: string | null;
  party_id: number | null;
  party_name: string | null;
  party_phone: string | null;
  party_address: string | null;
  from_location_id: number | null;
  from_location: string | null;
  to_location_id: number | null;
  to_location: string | null;
  lines: {
    book_id: number;
    title: string;
    author: string;
    isbn: string | null;
    qty: number;
    unit_price: number;
    discount_pct: number;
    sale_price: number;
    line_total: number;
    own: boolean;
  }[];
  charges: { label: string; amount: number; signed_amount: number; kind: string }[];
  payments: { id: number; pay_no: string; pay_date: string; amount: number; waiver: number; method: string; method_label: string; direction: string; with_doc?: boolean }[];
  /** চালানের পরে পার্টির সাধারণ আদায় (কোনো চালানে যুক্ত নয়) */
  later_receipts?: { id: number; pay_no: string; pay_date: string; amount: number }[];
  totals: {
    copies: number;
    gross: number;
    discount: number;
    net: number;
    charges: number;
    payable: number;
    paid_here: number;
    /** চালানের সাথে নেওয়া টাকা */
    paid_with_doc?: number;
    /** পরে এই চালানের জন্য নেওয়া আদায় (মওকুফসহ) */
    paid_later?: number;
    /** অন্য (সাধারণ) আদায় থেকে সমন্বয় */
    other_settled?: number;
    due: number | null;
    party_balance: number;
    cost_value: number;
    gift_mrp_value: number;
  };
};

export type PaymentItem = {
  id: number;
  pay_no: string;
  direction: "in" | "out";
  pay_date: string;
  amount: number;
  waiver: number;
  method: string;
  method_label: string;
  reference: string | null;
  note: string | null;
  party_id: number;
  party?: string;
  party_name?: string;
  document_id: number | null;
  doc_no: string | null;
  party_balance_now?: number;
  /** রসিদের পূর্ণ তথ্য (POST /payments ও GET /payments/{id}) */
  party_phone?: string | null;
  party_address?: string | null;
  with_doc?: boolean;
  doc_date?: string | null;
  doc_total?: number | null;
  doc_due_now?: number | null;
  balance_before?: number;
  balance_after?: number;
  balance_now?: number;
};

export type DueItem = {
  id: number;
  name: string;
  kind: string;
  kind_label: string;
  phone: string | null;
  balance: number;
  oldest: string | null;
  last_pay: string | null;
};

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createApiClient(baseUrl: string, token: string | null, onUnauthorized: () => void) {
  const cleanBase = baseUrl.replace(/\/+$/, "");

  async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${cleanBase}${path}`, { ...init, headers, cache: "no-store" });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (res.status === 401) {
      if (path !== "/auth/login") onUnauthorized();
      const msg = (data as { error?: string } | null)?.error || "লগইন মেয়াদোত্তীর্ণ হয়েছে।";
      throw new ApiError(msg, 401, (data as { code?: string } | null)?.code || "unauthorized");
    }

    if (!res.ok) {
      const msg = (data as { error?: string } | null)?.error || `সার্ভার ত্রুটি (${res.status})`;
      throw new ApiError(msg, res.status, (data as { code?: string } | null)?.code || "server_error");
    }

    return data as T;
  }

  return {
    get: <T>(path: string) => req<T>(path),
    post: <T>(path: string, body?: unknown) => req<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
    put: <T>(path: string, body?: unknown) => req<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
    del: <T>(path: string) => req<T>(path, { method: "DELETE" }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
