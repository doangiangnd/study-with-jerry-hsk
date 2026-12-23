import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const MAX_OUTGOING = 20,
    MAX_FRIENDS = 50;
const person = { id: true, username: true, displayName: true } as const;

/** Bạn học: gửi lời mời, đồng ý, từ chối, hủy kết bạn. Bạn học xem được tiến độ và kết quả của nhau. */
@Injectable()
export class FriendsService {
    constructor(private readonly prisma: PrismaService) {}

    async list(userId: number) {
        const rows = await this.prisma.friendship.findMany({
            where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
            orderBy: { createdAt: 'desc' },
            include: {
                requester: { select: { ...person, status: true } },
                addressee: { select: { ...person, status: true } },
            },
        });
        const other = (r: (typeof rows)[number]) => (r.requesterId === userId ? r.addressee : r.requester);
        const active = rows.filter(r => other(r).status === 'ACTIVE');
        const strip = ({ status: _, ...p }: { id: number; username: string; displayName: string; status: string }) => p;
        return {
            friends: active
                .filter(r => r.status === 'ACCEPTED')
                .map(r => ({ ...strip(other(r)), since: r.respondedAt ?? r.createdAt })),
            incoming: active
                .filter(r => r.status === 'PENDING' && r.addresseeId === userId)
                .map(r => ({ requestId: r.id, user: strip(r.requester), at: r.createdAt })),
            outgoing: active
                .filter(r => r.status === 'PENDING' && r.requesterId === userId)
                .map(r => ({ requestId: r.id, user: strip(r.addressee), at: r.createdAt })),
        };
    }

    /** Tìm theo tên đăng nhập hoặc tên hiển thị; chỉ trả người đang hoạt động và chưa có quan hệ với mình. */
    async search(userId: number, q: string) {
        const related = await this.prisma.friendship.findMany({
            where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
            select: { requesterId: true, addresseeId: true },
        });
        const exclude = [userId, ...related.flatMap(r => [r.requesterId, r.addresseeId])];
        return this.prisma.user.findMany({
            where: {
                status: 'ACTIVE',
                id: { notIn: exclude },
                OR: [
                    { username: { contains: q.toLowerCase() } },
                    { displayName: { contains: q, mode: 'insensitive' } },
                ],
            },
            orderBy: { username: 'asc' },
            take: 10,
            select: person,
        });
    }

    /** Hai người mời lẫn nhau thì thành bạn ngay. */
    async request(userId: number, targetId: number) {
        if (targetId === userId) throw new BadRequestException('self');
        const target = await this.prisma.user.findFirst({
            where: { id: targetId, status: 'ACTIVE' },
            select: { id: true },
        });
        if (!target) throw new NotFoundException('user');
        const reverse = await this.prisma.friendship.findUnique({
            where: { requesterId_addresseeId: { requesterId: targetId, addresseeId: userId } },
        });
        if (reverse?.status === 'ACCEPTED') throw new ConflictException('already-friends');
        if (reverse) return this.accept(userId, reverse.id);
        const [outgoing, friends] = await Promise.all([
            this.prisma.friendship.count({ where: { requesterId: userId, status: 'PENDING' } }),
            this.countFriends(userId),
        ]);
        if (outgoing >= MAX_OUTGOING || friends >= MAX_FRIENDS) throw new ConflictException('limit');
        const existing = await this.prisma.friendship.findUnique({
            where: { requesterId_addresseeId: { requesterId: userId, addresseeId: targetId } },
        });
        if (existing)
            throw new ConflictException(existing.status === 'ACCEPTED' ? 'already-friends' : 'already-requested');
        await this.prisma.friendship.create({ data: { requesterId: userId, addresseeId: targetId } });
        return { status: 'PENDING' as const };
    }

    async accept(userId: number, requestId: number) {
        if ((await this.countFriends(userId)) >= MAX_FRIENDS) throw new ConflictException('limit');
        const { count } = await this.prisma.friendship.updateMany({
            where: { id: requestId, addresseeId: userId, status: 'PENDING' },
            data: { status: 'ACCEPTED', respondedAt: new Date() },
        });
        if (!count) throw new NotFoundException('request');
        return { status: 'ACCEPTED' as const };
    }

    /** Người nhận từ chối, hoặc người gửi rút lại lời mời. */
    async dismiss(userId: number, requestId: number) {
        const { count } = await this.prisma.friendship.deleteMany({
            where: { id: requestId, status: 'PENDING', OR: [{ requesterId: userId }, { addresseeId: userId }] },
        });
        if (!count) throw new NotFoundException('request');
        return { done: true };
    }

    async remove(userId: number, friendId: number) {
        const { count } = await this.prisma.friendship.deleteMany({
            where: {
                status: 'ACCEPTED',
                OR: [
                    { requesterId: userId, addresseeId: friendId },
                    { requesterId: friendId, addresseeId: userId },
                ],
            },
        });
        if (!count) throw new NotFoundException('friend');
        return { done: true };
    }

    /** Chỉ chính mình hoặc bạn học đang hoạt động mới xem được dữ liệu học của một người. */
    async assertCanView(viewerId: number, userId: number) {
        if (viewerId === userId) return;
        const found = await this.prisma.friendship.findFirst({
            where: {
                status: 'ACCEPTED',
                OR: [
                    { requesterId: viewerId, addresseeId: userId },
                    { requesterId: userId, addresseeId: viewerId },
                ],
            },
            select: { requester: { select: { status: true } }, addressee: { select: { status: true } } },
        });
        if (!found || found.requester.status !== 'ACTIVE' || found.addressee.status !== 'ACTIVE')
            throw new ForbiddenException('not-friends');
    }

    private countFriends(userId: number) {
        return this.prisma.friendship.count({
            where: { status: 'ACCEPTED', OR: [{ requesterId: userId }, { addresseeId: userId }] },
        });
    }
}
