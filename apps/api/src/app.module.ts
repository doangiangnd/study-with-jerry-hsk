import {
    Controller,
    Get,
    Header,
    Injectable,
    Logger,
    type MiddlewareConsumer,
    Module,
    type NestModule,
    type OnApplicationBootstrap,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { Public } from './common/auth/auth.decorators';
import { AuthGuard } from './common/auth/auth.guard';
import { SessionService } from './common/auth/session.service';
import { CsrfMiddleware } from './common/security/security.middleware';
import { env } from './config/env';
import { AccountController } from './modules/account/account.controller';
import { AdminController } from './modules/admin/admin.controller';
import { AdminService } from './modules/admin/admin.service';
import { BooksController } from './modules/admin/books.controller';
import { BooksService } from './modules/admin/books.service';
import { AuditModule } from './modules/audit/audit.service';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { ContentService } from './modules/courses/content.service';
import { CoursesController } from './modules/courses/courses.controller';
import { CoursesService } from './modules/courses/courses.service';
import { FriendsController } from './modules/friends/friends.controller';
import { FriendsService } from './modules/friends/friends.service';
import { LibraryController } from './modules/library/library.controller';
import { ProgressController } from './modules/progress/progress.controller';
import { ProgressService } from './modules/progress/progress.service';
import { StudyController } from './modules/study/study.controller';
import { StudyService } from './modules/study/study.service';
import { PrismaModule, PrismaService } from './prisma/prisma.service';

@Controller()
class HealthController {
    constructor(private readonly prisma: PrismaService) {}

    /** Render gọi để biết server còn sống và nối được database. */
    @Public()
    @Get('healthz')
    @Header('Cache-Control', 'no-store')
    async health() {
        await this.prisma.$queryRaw`SELECT 1`;
        return { status: 'ok' };
    }
}

/** Nạp nội dung khóa học từ prisma/content khi khởi động. */
@Injectable()
class StartupService implements OnApplicationBootstrap {
    private readonly logger = new Logger('Startup');

    constructor(private readonly content: ContentService) {}

    async onApplicationBootstrap() {
        await this.content.seed();
        this.logger.log('Sẵn sàng.');
    }
}

@Module({
    imports: [
        PrismaModule,
        AuditModule,
        // Giới hạn chung cho mỗi địa chỉ IP; đăng nhập và đăng ký có giới hạn chặt hơn.
        ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: 600 }] }),
    ],
    controllers: [
        HealthController,
        AuthController,
        AccountController,
        AdminController,
        BooksController,
        CoursesController,
        LibraryController,
        ProgressController,
        StudyController,
        FriendsController,
    ],
    providers: [
        SessionService,
        AuthService,
        AdminService,
        BooksService,
        ContentService,
        CoursesService,
        ProgressService,
        StudyService,
        FriendsService,
        StartupService,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
    ],
})
export class AppModule implements NestModule {
    configure(consumer: MiddlewareConsumer) {
        consumer.apply(CsrfMiddleware).forRoutes('api/{*path}');
    }
}
