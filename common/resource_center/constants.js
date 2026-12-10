// 普通文件和自有存储预解析使用 SDK 的 FILETYPE / FILE_TYPE 值。
export const rawTypes = { PPT: 1, 图片: 2, PDF: 3, Word: 4, Excel: 5, 音频: 6, 视频: 7 };
export const parsedTypes = { 'iSpring PPT': 21, PDF: 3, Word: 14, Excel: 15 };
// insertPreParsedDocument 的手动插入类型码和上面的枚举不同。
export const plasoTypes = { 'iSpring PPT': 21, PDF: 100, Word: 110, Excel: 120 };
