import { Global, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { APP_SCHEMA } from '../config/database-url';
import { env } from '../config/env';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
    constructor() {
        const { DATABASE_URL, DATABASE_POOL } = env();
        // Database miễn phí hay ngắt kết nối khi rảnh: pool tự mở lại ở lần gọi sau.
        // search_path = app: các câu SQL viết tay dùng đúng bảng của ứng dụng.
        const pool = {
            connectionString: DATABASE_URL,
            max: DATABASE_POOL,
            connectionTimeoutMillis: 10_000,
            idleTimeoutMillis: 30_000,
            options: `-c search_path=${APP_SCHEMA}`,
        };
        super({ adapter: new PrismaPg(pool, { schema: APP_SCHEMA }) });
    }

    async onModuleDestroy() {
        await this.$disconnect();
    }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
