import { Module } from "@nestjs/common";
import { DonasiController } from "./donasi.controller";
import { DonasiService } from "./donasi.service";
import { RealtimeModule } from "../realtime/realtime.module";
import { SupabaseModule } from "../supabase/supabase.module";

@Module({
  imports: [RealtimeModule, SupabaseModule],
  controllers: [DonasiController],
  providers: [DonasiService],
})
export class DonasiModule {}
