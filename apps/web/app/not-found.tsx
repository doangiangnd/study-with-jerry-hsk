import Link from 'next/link';

export default function NotFound() {
    return (
        <main className="center-screen" style={{ minHeight: '100dvh', padding: 24, textAlign: 'center' }}>
            <div>
                <div className="term" style={{ fontSize: 72, color: 'var(--brand)' }} lang="zh-CN">
                    迷路
                </div>
                <h1 className="page-title" style={{ marginTop: 8 }}>
                    Không tìm thấy trang
                </h1>
                <p className="muted">Đường dẫn có thể đã đổi hoặc không còn tồn tại.</p>
                <Link
                    href="/"
                    style={{
                        display: 'inline-block',
                        marginTop: 12,
                        padding: '10px 18px',
                        borderRadius: 10,
                        background: 'var(--brand)',
                        color: '#fff',
                        textDecoration: 'none',
                        fontWeight: 600,
                    }}
                >
                    Về trang chủ
                </Link>
            </div>
        </main>
    );
}
