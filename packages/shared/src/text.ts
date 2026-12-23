/** Chuẩn hóa để tìm kiếm: bỏ dấu tiếng Việt và dấu thanh pinyin (nǐ hǎo → ni hao), đ → d, chữ thường, bỏ khoảng trắng thừa. */
export function searchKey(text: string) {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase();
}

/** Hiện pinyin khi từ có chữ Hán và pinyin khác mặt chữ. */
export function showReading(term: string, reading: string) {
    return Boolean(reading) && reading !== term && /\p{Script=Han}/u.test(term);
}

/** Thay chữ Hán trong nghĩa bằng dấu ba chấm, để thẻ Việt → Trung không lộ đáp án. */
export function hideChinese(meaning: string) {
    return meaning.replace(/[\p{Script=Han}]+/gu, '…');
}

export const USERNAME = /^[a-z0-9][a-z0-9_.-]{2,29}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
