import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';

/**
 * Kiểm tra body/query bằng zod. Lỗi trả về 400 với message là mã lỗi của trường đầu tiên sai
 * (ví dụ "username", "password"), để giao diện hiện đúng thông báo.
 */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
    constructor(private readonly schema: T) {}

    transform(value: unknown): z.infer<T> {
        const result = this.schema.safeParse(value ?? {});
        if (result.success) return result.data;
        const issue = result.error.issues[0];
        throw new BadRequestException({
            message:
                issue?.message && /^[a-z-]+$/.test(issue.message) ? issue.message : String(issue?.path[0] ?? 'invalid'),
            field: issue?.path.join('.'),
        });
    }
}

export const id = z.coerce.number().int().positive().max(2_147_483_647);
export const page = z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const clientIp = (req: Request) => (req.ip ?? '').slice(0, 64) || null;
export const userAgent = (req: Request) => (req.headers['user-agent'] ?? '').slice(0, 255) || null;
