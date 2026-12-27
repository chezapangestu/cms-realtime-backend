import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ADMIN } from "../supabase/supabase.constants";
import type { DonasiStatus } from "./donasi.controller";

const COUPON_PRICE = 100000;
const BUCKET = "cms-files";

type DonasiRow = {
  id: string;
  nama: string;
  blok: string;
  telp: string;
  jumlah: number;
  total: number;
  tanggal: string;
  status: DonasiStatus;
  bukti_url?: string | null;
  bukti_name?: string | null;
  serials: string[];
  verified_at?: string | null;
  catatan_admin?: string | null;
  created_at: string;
};

@Injectable()
export class DonasiService {
  constructor(
    @Inject(SUPABASE_ADMIN) private readonly supabase: SupabaseClient,
    private readonly config: ConfigService,
  ) {}

  async list(status?: DonasiStatus) {
    let q = this.supabase.from("donasi").select("*").order("tanggal", { ascending: false });
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) throw new BadRequestException(error.message);
    return (data || []) as DonasiRow[];
  }

  async summary() {
    const donasiRes = await this.supabase
      .from("donasi")
      .select("status, jumlah");
    const settingsRes = await this.supabase
      .from("settings")
      .select("fields")
      .eq("id", "app")
      .maybeSingle();

    if (donasiRes.error) throw new BadRequestException(donasiRes.error.message);

    let target = 500;
    const fields = settingsRes.data?.fields;
    if (fields && typeof fields === "object") {
      const t = Number(fields.donasi_target_kupon);
      if (Number.isFinite(t) && t > 0) target = t;
    }

    const donasiRows = (donasiRes.data || []) as DonasiRow[];
    const totalDonatur = donasiRows.length;
    const totalKupon = donasiRows.reduce((a, r) => a + r.jumlah, 0);
    const totalTerpenuhi = donasiRows
      .filter((r) => r.status === "VERIFIED")
      .reduce((a, r) => a + r.jumlah, 0);
    const persen = Math.round((totalTerpenuhi / target) * 100);
    return { totalDonatur, totalKupon, totalTerpenuhi, target, persen };
  }

  private async nextSerials(n: number): Promise<string[]> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const { data, error } = await this.supabase.from("donasi").select("serials");
    if (error) throw new BadRequestException(error.message);
    const rows = (data || []) as { serials: string[] }[];
    let maxSeq = 0;
    for (const r of rows) {
      for (const s of r.serials || []) {
        const m = String(s).match(/-(\d+)$/);
        if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
      }
    }
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      out.push(`KPN-${today}-${String(maxSeq + 1 + i).padStart(4, "0")}`);
    }
    return out;
  }

  async create(input: { nama: string; blok: string; telp: string; jumlah: number }) {
    const serials = await this.nextSerials(input.jumlah);
    const total = input.jumlah * COUPON_PRICE;
    const tanggal = new Date().toISOString();
    const { data, error } = await this.supabase
      .from("donasi")
      .insert({
        nama: input.nama,
        blok: input.blok,
        telp: input.telp,
        jumlah: input.jumlah,
        total,
        tanggal,
        status: "PENDING",
        serials,
      })
      .select("*")
      .single();
    if (error) throw new BadRequestException(error.message);
    return data as DonasiRow;
  }

  async getById(id: string): Promise<DonasiRow | null> {
    const { data, error } = await this.supabase
      .from("donasi")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new BadRequestException(error.message);
    return (data || null) as DonasiRow | null;
  }

  async uploadBukti(id: string, file: Express.Multer.File) {
    const ext = file.originalname.split(".").pop() || "png";
    const path = `donasi/bukti/${id}-${Date.now()}.${ext}`;

    const { error: upErr } = await this.supabase.storage
      .from(BUCKET)
      .upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
    if (upErr) throw new BadRequestException(upErr.message);

    const { data: pub } = this.supabase.storage.from(BUCKET).getPublicUrl(path);
    const buktiUrl = pub.publicUrl;

    const { data, error } = await this.supabase
      .from("donasi")
      .update({ bukti_url: buktiUrl, bukti_name: file.originalname })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new BadRequestException(error.message);
    if (!data) throw new NotFoundException("donasi tidak ditemukan");
    return data as DonasiRow;
  }

  async setStatus(id: string, status: DonasiStatus, catatan_admin?: string) {
    const update: any = { status };
    if (status === "VERIFIED") update.verified_at = new Date().toISOString();
    if (catatan_admin !== undefined) update.catatan_admin = catatan_admin;

    const { data, error } = await this.supabase
      .from("donasi")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new BadRequestException(error.message);
    if (!data) throw new NotFoundException("donasi tidak ditemukan");
    return data as DonasiRow;
  }

  async remove(id: string) {
    const { error } = await this.supabase.from("donasi").delete().eq("id", id);
    if (error) throw new BadRequestException(error.message);
    return { id };
  }
}
