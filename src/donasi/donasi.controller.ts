import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Patch,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { DonasiService } from "./donasi.service";
import { RealtimeGateway } from "../realtime/realtime.gateway";

export type DonasiStatus = "PENDING" | "VERIFIED" | "REJECTED";

@Controller()
export class DonasiController {
  constructor(
    private donasi: DonasiService,
    private rt: RealtimeGateway,
  ) {}

  @Get("/donasi")
  async list(@Body() body: any) {
    const status = body?.status as DonasiStatus | undefined;
    return this.donasi.list(status);
  }

  @Get("/donasi/summary")
  async summary() {
    return this.donasi.summary();
  }

  @Get("/donasi/:id")
  async getById(@Param("id") id: string) {
    const record = await this.donasi.getById(id);
    if (!record) throw new NotFoundException("donasi tidak ditemukan");
    return record;
  }

  @Post("/donasi")
  async create(@Body() body: any) {
    const { nama, blok, telp, jumlah } = body;
    if (!nama || !blok || !telp) {
      throw new BadRequestException("nama, blok, dan telp wajib diisi");
    }
    const j = Number(jumlah);
    if (!Number.isFinite(j) || j < 1) {
      throw new BadRequestException("jumlah kupon tidak valid");
    }
    const record = await this.donasi.create({
      nama: String(nama).trim(),
      blok: String(blok).trim(),
      telp: String(telp).trim(),
      jumlah: j,
    });
    this.rt.emitDonasiUpdate(record);
    return record;
  }

  @Post("/donasi/:id/bukti")
  @UseInterceptors(FileInterceptor("file"))
  async bukti(
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException("file bukti wajib diupload");
    const updated = await this.donasi.uploadBukti(id, file);
    if (!updated) throw new BadRequestException("donasi tidak ditemukan");
    this.rt.emitDonasiUpdate(updated);
    return updated;
  }

  @Patch("/donasi/:id/status")
  async status(
    @Param("id") id: string,
    @Body() body: { status?: DonasiStatus; catatan_admin?: string },
  ) {
    const { status: st, catatan_admin } = body;
    if (!st || !["PENDING", "VERIFIED", "REJECTED"].includes(st)) {
      throw new BadRequestException("status tidak valid");
    }
    const updated = await this.donasi.setStatus(id, st, catatan_admin);
    if (!updated) throw new BadRequestException("donasi tidak ditemukan");
    this.rt.emitDonasiUpdate(updated);
    return updated;
  }

  @Delete("/donasi/:id")
  async remove(@Param("id") id: string) {
    return this.donasi.remove(id);
  }
}
