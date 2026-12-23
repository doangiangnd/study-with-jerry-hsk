import { ApiError } from './api';

const MESSAGES: Record<string, string> = {
    login: 'Sai tên đăng nhập hoặc mật khẩu.',
    pending: 'Tài khoản đang chờ quản trị viên duyệt. Bạn sẽ đăng nhập được sau khi được duyệt.',
    disabled: 'Tài khoản đã bị khóa. Hãy liên hệ quản trị viên.',
    locked: 'Nhập sai quá nhiều lần. Hãy thử lại sau 15 phút hoặc nhờ quản trị viên mở khóa.',
    busy: 'Máy chủ đang bận. Thử lại sau ít giây.',
    full: 'Đang có quá nhiều đăng ký chờ duyệt. Hãy thử lại sau.',
    username:
        'Tên đăng nhập gồm 3 đến 30 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới; không dùng "admin".',
    'username-taken': 'Tên đăng nhập này đã có người dùng.',
    'email-taken': 'Email này đã được dùng cho tài khoản khác.',
    email: 'Email chưa đúng định dạng.',
    'display-name': 'Tên hiển thị cần từ 1 đến 60 ký tự.',
    password: 'Mật khẩu cần từ 8 đến 128 ký tự.',
    'password-confirmation': 'Hai mật khẩu chưa khớp nhau.',
    'password-username': 'Mật khẩu không được trùng tên đăng nhập.',
    'password-same': 'Mật khẩu mới phải khác mật khẩu hiện tại.',
    'current-password': 'Mật khẩu hiện tại chưa đúng.',
    'password-change-required': 'Bạn cần đổi mật khẩu tạm trước khi tiếp tục.',
    unauthenticated: 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',
    forbidden: 'Bạn không có quyền thực hiện thao tác này.',
    csrf: 'Phiên làm việc đã đổi. Hãy thử lại.',
    origin: 'Yêu cầu bị từ chối vì không đến từ trang này.',
    self: 'Không thể tự khóa hoặc tự hạ quyền tài khoản của mình.',
    user: 'Không tìm thấy tài khoản.',
    course: 'Không tìm thấy khóa học.',
    request: 'Lời mời này không còn nữa.',
    friend: 'Hai bạn không còn là bạn học.',
    'not-friends': 'Chỉ bạn học mới xem được kết quả của nhau.',
    'already-friends': 'Hai bạn đã là bạn học.',
    'already-requested': 'Bạn đã gửi lời mời cho người này.',
    limit: 'Bạn đã đạt giới hạn số bạn học hoặc lời mời đang chờ.',
    query: 'Nhập ít nhất 2 ký tự để tìm.',
    slug: 'Mã sách gồm 2 đến 60 ký tự: chữ thường không dấu, số và dấu gạch ngang.',
    title: 'Tên sách cần từ 1 đến 120 ký tự.',
    description: 'Mô tả cần từ 1 đến 500 ký tự.',
    level: 'Cấp độ cần từ 1 đến 10 ký tự.',
    source: 'File sách không đúng định dạng.',
    'book-reserved': 'Sách này được quản lý bằng file trong code, không nhập đè từ trang quản trị được.',
    'book-invalid': 'Dữ liệu sách còn lỗi. Bấm Kiểm tra để xem chi tiết.',
    network: 'Chưa kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.',
    timeout: 'Máy chủ phản hồi quá lâu. Có thể máy chủ đang khởi động, hãy thử lại sau ít giây.',
    ThrottlerException: 'Bạn thao tác quá nhanh. Hãy đợi một chút rồi thử lại.',
};

/** Thông báo tiếng Việt cho một lỗi bất kỳ. */
export function errorText(err: unknown) {
    if (err instanceof ApiError) {
        if (MESSAGES[err.code]) return MESSAGES[err.code];
        if (err.status === 429) return MESSAGES.ThrottlerException;
        if (err.status >= 500) return 'Máy chủ đang gặp lỗi. Hãy thử lại sau.';
        return 'Thao tác chưa thành công. Hãy thử lại.';
    }
    return MESSAGES.network;
}

/** Lỗi gắn với một ô nhập trong biểu mẫu (nếu có), để hiện ngay dưới ô đó. */
export function fieldOf(err: unknown): string | null {
    if (!(err instanceof ApiError)) return null;
    const map: Record<string, string> = {
        username: 'username',
        'username-taken': 'username',
        email: 'email',
        'email-taken': 'email',
        'display-name': 'displayName',
        password: 'password',
        'password-username': 'password',
        'password-same': 'password',
        'password-confirmation': 'passwordConfirmation',
        'current-password': 'currentPassword',
    };
    return map[err.code] ?? null;
}
