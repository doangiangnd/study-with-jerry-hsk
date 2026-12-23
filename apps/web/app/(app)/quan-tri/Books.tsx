'use client';
import { InboxOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    Alert,
    App,
    Button,
    Collapse,
    Descriptions,
    Form,
    Input,
    InputNumber,
    Modal,
    Select,
    Space,
    Switch,
    Table,
    Tag,
    Upload,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { ErrorState, formatNumber } from '@/components/ui';
import { get, patch, post } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { showServerError } from '@/lib/forms';

interface AdminBook {
    slug: string;
    title: string;
    description: string;
    level: string;
    position: number;
    published: boolean;
    wordCount: number;
    lessonCount: number;
    learners: number;
    source: 'file' | 'web';
    updatedAt: string;
}

interface Preview {
    wordCount: number;
    lessons: { code: string; title: string; wordCount: number }[];
    sample: { term: string; reading: string; meaning: string }[];
    problems: string[];
    reserved: boolean;
    existing: { title: string; wordCount: number; learners: number; lostProgress: number } | null;
}

interface Meta {
    slug: string;
    title: string;
    description: string;
    level: string;
    position: number;
}

/** Đọc file sách: JSON, hoặc JSON nén gzip. */
async function readBook(file: File): Promise<unknown[]> {
    const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const gzip = head[0] === 0x1f && head[1] === 0x8b;
    const body = gzip ? new Blob([file]).stream().pipeThrough<Uint8Array>(new DecompressionStream('gzip')) : file;
    const data: unknown = JSON.parse(await new Response(body).text());
    if (Array.isArray(data) && data.length) return data;
    throw new Error('shape');
}

function ImportModal({ open, books, onClose }: { open: boolean; books: AdminBook[]; onClose: () => void }) {
    const [form] = Form.useForm<Meta>(),
        client = useQueryClient(),
        { message, modal } = App.useApp();
    const [file, setFile] = useState<{ name: string; source: unknown[] } | null>(null),
        [readError, setReadError] = useState<string | null>(null),
        [preview, setPreview] = useState<{ key: string; data: Preview } | null>(null),
        [busy, setBusy] = useState(false);

    const editable = books.filter(b => b.source === 'web');
    const nextPosition = Math.max(0, ...books.map(b => b.position)) + 1;
    const body = () => ({ ...form.getFieldsValue(), source: file!.source });
    const keyOf = (v: Meta) => JSON.stringify([v.slug, v.title, v.description, v.level, v.position, file?.name]);
    // Kết quả kiểm tra chỉ dùng được khi file và thông tin chưa đổi từ lúc kiểm tra.
    const watched = Form.useWatch(v => v, form) as Meta | undefined;
    const checked = preview && watched && preview.key === keyOf(watched) ? preview.data : null;
    const blocked = !checked || checked.problems.length > 0 || checked.reserved;

    const reset = () => {
        form.resetFields();
        setFile(null);
        setPreview(null);
        setReadError(null);
    };

    const check = async () => {
        if (!file) return setReadError('Hãy chọn file sách trước.');
        let values: Meta;
        try {
            values = await form.validateFields();
        } catch {
            return;
        }
        setBusy(true);
        try {
            const data = await post<Preview>('/api/admin/books/preview', body());
            setPreview({ key: keyOf(values), data });
        } catch (err) {
            const text = showServerError(form, err);
            if (text) message.error(text);
        } finally {
            setBusy(false);
        }
    };

    const run = async () => {
        setBusy(true);
        try {
            const r = await post<{ slug: string; wordCount: number; lessonCount: number }>('/api/admin/books', body());
            void client.invalidateQueries({ queryKey: ['admin'] });
            void client.invalidateQueries({ queryKey: ['courses'] });
            message.success(`Đã nhập ${r.slug}: ${formatNumber(r.lessonCount)} bài, ${formatNumber(r.wordCount)} từ.`);
            reset();
            onClose();
        } catch (err) {
            const text = showServerError(form, err);
            if (text) message.error(text);
        } finally {
            setBusy(false);
        }
    };

    const submit = () => {
        if (!checked) return;
        if (!checked.existing) return void run();
        modal.confirm({
            title: `Nhập đè sách "${checked.existing.title}"?`,
            content:
                checked.existing.lostProgress > 0
                    ? `Sách mới ít từ hơn: ${formatNumber(checked.existing.lostProgress)} lượt tiến độ của các từ bị bỏ sẽ mất.`
                    : 'Tiến độ học của học viên được giữ theo thứ tự từ trong sách.',
            okText: 'Nhập đè',
            okButtonProps: { danger: checked.existing.lostProgress > 0 },
            cancelText: 'Không',
            onOk: run,
        });
    };

    return (
        <Modal
            open={open}
            onCancel={() => {
                if (!busy) onClose();
            }}
            title="Nhập sách"
            width={720}
            footer={
                <Space>
                    <Button onClick={onClose} disabled={busy}>
                        Đóng
                    </Button>
                    <Button onClick={check} loading={busy && !checked} disabled={!file}>
                        Kiểm tra
                    </Button>
                    <Button type="primary" onClick={submit} loading={busy && Boolean(checked)} disabled={blocked}>
                        Nhập sách
                    </Button>
                </Space>
            }
            afterClose={reset}
            destroyOnHidden
        >
            <Upload.Dragger
                accept=".json,.gz"
                maxCount={1}
                showUploadList={false}
                disabled={busy}
                beforeUpload={async f => {
                    setPreview(null);
                    setReadError(null);
                    try {
                        setFile({ name: f.name, source: await readBook(f) });
                    } catch {
                        setFile(null);
                        setReadError('Không đọc được file. Cần file JSON dạng [{ name, items: [{ hz, py, vi }] }].');
                    }
                    return Upload.LIST_IGNORE;
                }}
            >
                <p className="ant-upload-drag-icon">
                    <InboxOutlined />
                </p>
                <p className="ant-upload-text">
                    {file
                        ? `${file.name} · ${formatNumber(file.source.length)} bài`
                        : 'Chọn hoặc kéo file sách vào đây'}
                </p>
                <p className="ant-upload-hint">
                    File JSON (có thể nén .gz): [{'{'} name, items: [{'{'} hz, py, vi, pos?, examples?: [{'{'} zh, py,
                    vi {'}'}] {'}'}] {'}'}]
                </p>
            </Upload.Dragger>
            {readError && <Alert type="error" showIcon title={readError} style={{ marginTop: 12 }} />}

            <Form
                form={form}
                layout="vertical"
                disabled={busy}
                style={{ marginTop: 16 }}
                initialValues={{ level: 'HSK', position: nextPosition }}
                preserve={false}
            >
                {editable.length > 0 && (
                    <Form.Item label="Cập nhật sách đã nhập trước đây (không bắt buộc)">
                        <Select
                            allowClear
                            placeholder="Chọn để điền sẵn thông tin"
                            options={editable.map(b => ({ value: b.slug, label: `${b.title} (${b.slug})` }))}
                            onChange={slug => {
                                const b = editable.find(x => x.slug === slug);
                                if (b)
                                    form.setFieldsValue({
                                        slug: b.slug,
                                        title: b.title,
                                        description: b.description,
                                        level: b.level,
                                        position: b.position,
                                    });
                            }}
                        />
                    </Form.Item>
                )}
                <Space.Compact block style={{ gap: 12 }}>
                    <Form.Item
                        name="slug"
                        label="Mã sách"
                        tooltip="Dùng trong đường dẫn /hoc/?course=… Không đổi sau khi đã có người học."
                        rules={[
                            { required: true, message: 'Nhập mã sách.' },
                            {
                                pattern: /^[a-z0-9][a-z0-9-]{1,59}$/,
                                message: 'Chữ thường không dấu, số và dấu gạch ngang (2–60 ký tự).',
                            },
                        ]}
                        style={{ flex: 1 }}
                    >
                        <Input placeholder="vd: shin-kanzen-doc-hieu" autoCapitalize="none" spellCheck={false} />
                    </Form.Item>
                    <Form.Item name="level" label="Cấp độ" rules={[{ required: true, max: 10 }]} style={{ width: 120 }}>
                        <Input />
                    </Form.Item>
                    <Form.Item
                        name="position"
                        label="Thứ tự"
                        tooltip="Sách có số nhỏ hơn đứng trước trong danh sách khóa học."
                        rules={[{ required: true }]}
                        style={{ width: 110 }}
                    >
                        <InputNumber min={0} max={10_000} style={{ width: '100%' }} />
                    </Form.Item>
                </Space.Compact>
                <Form.Item
                    name="title"
                    label="Tên sách"
                    rules={[{ required: true, whitespace: true, message: 'Nhập tên sách.' }, { max: 120 }]}
                >
                    <Input maxLength={120} placeholder="vd: HSK 5 · Giáo trình chuẩn" />
                </Form.Item>
                <Form.Item
                    name="description"
                    label="Mô tả ngắn"
                    rules={[{ required: true, whitespace: true, message: 'Nhập mô tả.' }, { max: 500 }]}
                >
                    <Input.TextArea maxLength={500} autoSize={{ minRows: 2, maxRows: 4 }} />
                </Form.Item>
            </Form>

            {preview && !checked && (
                <Alert type="info" showIcon title="Thông tin đã đổi từ lần kiểm tra trước. Bấm Kiểm tra lại." />
            )}
            {checked && (
                <Space direction="vertical" style={{ width: '100%' }}>
                    {checked.reserved && (
                        <Alert
                            type="error"
                            showIcon
                            title="Sách này được quản lý bằng file trong code. Hãy dùng mã sách khác."
                        />
                    )}
                    {checked.problems.length > 0 && (
                        <Alert
                            type="error"
                            showIcon
                            title={`Dữ liệu còn ${checked.problems.length} lỗi, chưa nhập được`}
                            description={
                                <ul style={{ margin: 0, paddingLeft: 18 }}>
                                    {checked.problems.map(p => (
                                        <li key={p}>{p}</li>
                                    ))}
                                </ul>
                            }
                        />
                    )}
                    {checked.existing && !checked.reserved && (
                        <Alert
                            type={checked.existing.lostProgress > 0 ? 'warning' : 'info'}
                            showIcon
                            title={`Mã này đã có sách "${checked.existing.title}" (${formatNumber(checked.existing.wordCount)} từ, ${formatNumber(checked.existing.learners)} người học). Nhập sẽ cập nhật sách đó.`}
                            description={
                                checked.existing.lostProgress > 0
                                    ? `Sách mới ít từ hơn: ${formatNumber(checked.existing.lostProgress)} lượt tiến độ của các từ ở cuối sẽ mất.`
                                    : 'Tiến độ học được giữ theo thứ tự từ. Chỉ nên thêm từ vào cuối sách.'
                            }
                        />
                    )}
                    {!blocked && !checked.existing && (
                        <Alert type="success" showIcon title="Dữ liệu hợp lệ. Bấm Nhập sách để thêm khóa học." />
                    )}
                    <Descriptions
                        size="small"
                        column={2}
                        bordered
                        items={[
                            { label: 'Số bài', children: formatNumber(checked.lessons.length) },
                            { label: 'Số từ', children: formatNumber(checked.wordCount) },
                            {
                                label: 'Từ đầu tiên',
                                span: 2,
                                children: (
                                    <Space direction="vertical" size={2}>
                                        {checked.sample.map(w => (
                                            <span key={w.term}>
                                                <b lang="zh-CN">{w.term}</b>{' '}
                                                <span className="muted" lang="zh-CN">
                                                    {w.reading}
                                                </span>{' '}
                                                · {w.meaning}
                                            </span>
                                        ))}
                                    </Space>
                                ),
                            },
                        ]}
                    />
                    <Collapse
                        size="small"
                        items={[
                            {
                                key: 'lessons',
                                label: `Danh sách ${checked.lessons.length} bài`,
                                children: (
                                    <div style={{ maxHeight: 260, overflow: 'auto' }}>
                                        {checked.lessons.map(l => (
                                            <div
                                                key={l.code}
                                                style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}
                                            >
                                                <span>
                                                    {l.code}. {l.title}
                                                </span>
                                                <span className="muted">{formatNumber(l.wordCount)} từ</span>
                                            </div>
                                        ))}
                                    </div>
                                ),
                            },
                        ]}
                    />
                </Space>
            )}
        </Modal>
    );
}

export function Books() {
    const client = useQueryClient(),
        { message } = App.useApp(),
        [open, setOpen] = useState(false);
    const list = useQuery({ queryKey: ['admin', 'books'], queryFn: () => get<AdminBook[]>('/api/admin/books') });
    const publish = useMutation({
        mutationFn: (v: { slug: string; published: boolean }) =>
            patch(`/api/admin/books/${v.slug}`, { published: v.published }),
        onSuccess: (_, v) => {
            message.success(v.published ? 'Đã hiện sách cho học viên.' : 'Đã ẩn sách. Tiến độ học vẫn được giữ.');
            void client.invalidateQueries({ queryKey: ['admin'] });
            void client.invalidateQueries({ queryKey: ['courses'] });
        },
        onError: err => message.error(errorText(err)),
    });

    if (list.error) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
    return (
        <>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
                <span className="muted" style={{ alignSelf: 'center' }}>
                    {list.data ? `${list.data.length} sách` : ''}
                </span>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
                    Nhập sách
                </Button>
            </div>
            <Table<AdminBook>
                rowKey="slug"
                loading={list.isFetching}
                dataSource={list.data}
                scroll={{ x: 860 }}
                pagination={false}
                columns={[
                    { title: '#', dataIndex: 'position', width: 50 },
                    {
                        title: 'Sách',
                        render: (_, b) => (
                            <div>
                                <b>{b.title}</b>
                                <div className="muted" style={{ fontSize: 12 }}>
                                    {b.slug}
                                </div>
                            </div>
                        ),
                    },
                    {
                        title: 'Cấp độ',
                        render: (_, b) => <Tag bordered={false}>{b.level}</Tag>,
                    },
                    { title: 'Số bài', align: 'right', render: (_, b) => formatNumber(b.lessonCount) },
                    { title: 'Số từ', align: 'right', render: (_, b) => formatNumber(b.wordCount) },
                    { title: 'Người học', align: 'right', render: (_, b) => formatNumber(b.learners) },
                    {
                        title: 'Nguồn',
                        render: (_, b) =>
                            b.source === 'file' ? (
                                <Tag bordered={false}>Trong code</Tag>
                            ) : (
                                <Tag color="blue" bordered={false}>
                                    Nhập từ web
                                </Tag>
                            ),
                    },
                    { title: 'Cập nhật', render: (_, b) => dayjs(b.updatedAt).format('DD/MM/YYYY') },
                    {
                        title: 'Hiện cho học viên',
                        fixed: 'right',
                        render: (_, b) => (
                            <Switch
                                size="small"
                                checked={b.published}
                                loading={publish.isPending && publish.variables?.slug === b.slug}
                                onChange={published => publish.mutate({ slug: b.slug, published })}
                            />
                        ),
                    },
                ]}
            />
            <ImportModal open={open} books={list.data ?? []} onClose={() => setOpen(false)} />
        </>
    );
}
