'use client';
import { CloseOutlined, DisconnectOutlined, DownloadOutlined, MobileOutlined } from '@ant-design/icons';
import { App, Button } from 'antd';
import { useEffect, useState } from 'react';
import { applyUpdate, install, registerWorker, usePwa } from '@/lib/pwa';
import { read, write } from '@/lib/storage';

/** Đăng ký service worker và báo khi có phiên bản mới. */
export function PwaRuntime() {
    const { notification } = App.useApp();
    const { updateReady } = usePwa();
    useEffect(() => void registerWorker(), []);
    useEffect(() => {
        if (!updateReady) return;
        notification.info({
            key: 'pwa-update',
            title: 'Đã có phiên bản mới',
            description: 'Tải lại để dùng bản mới nhất. Tiến độ học đã được lưu.',
            duration: 0,
            placement: 'bottomRight',
            actions: (
                <Button type="primary" size="small" onClick={applyUpdate}>
                    Cập nhật
                </Button>
            ),
        });
    }, [updateReady, notification]);
    return null;
}

/** Dải báo mất mạng ở đầu nội dung. */
export function OfflineBar() {
    const { online } = usePwa();
    if (online) return null;
    return (
        <div className="offline-bar" role="status">
            <DisconnectOutlined />
            <span>
                Đang mất kết nối. Vẫn học được với khóa học đã mở; tiến độ lưu trên máy và tự gửi khi có mạng lại.
            </span>
        </div>
    );
}

const DISMISS = 'swj:install-dismissed';

/** Hướng dẫn cài theo trình duyệt: nút cài (Chrome, Edge, Android) hoặc cách thêm vào màn hình chính (iOS). */
export function InstallHint({ onInstalled }: { onInstalled?: () => void }) {
    const { canInstall, ios, installed } = usePwa();
    const { message } = App.useApp();
    if (installed) return null;
    if (canInstall)
        return (
            <Button
                type="primary"
                icon={<DownloadOutlined />}
                onClick={async () => {
                    if (await install()) {
                        message.success('Đã cài ứng dụng. Mở từ màn hình chính để học nhanh hơn.');
                        onInstalled?.();
                    }
                }}
            >
                Cài ứng dụng
            </Button>
        );
    if (ios)
        return (
            <span className="install-steps">
                Trong Safari, nhấn nút <b>Chia sẻ</b> rồi chọn <b>Thêm vào MH chính</b>.
            </span>
        );
    return null;
}

/** Thẻ mời cài ở trang Tổng quan; ẩn khi đã cài, khi trình duyệt không hỗ trợ hoặc khi người dùng đóng. */
export function InstallBanner() {
    const { canInstall, ios, installed } = usePwa();
    const [hidden, setHidden] = useState(true);
    useEffect(() => setHidden(Boolean(read<boolean>(DISMISS))), []);
    if (hidden || installed || !(canInstall || ios)) return null;
    const close = () => {
        write(DISMISS, true);
        setHidden(true);
    };
    return (
        <div className="install-banner">
            <span className="install-banner-icon">
                <MobileOutlined />
            </span>
            <div className="install-banner-text">
                <b>Cài Study with Jerry lên màn hình chính</b>
                <span>Mở nhanh như ứng dụng, học được cả khi mất mạng.</span>
            </div>
            <div className="install-banner-action">
                <InstallHint onInstalled={close} />
            </div>
            <Button type="text" size="small" icon={<CloseOutlined />} aria-label="Đóng" onClick={close} />
        </div>
    );
}
