import { getParsedUrl } from '../mock.js';
import { httpsUrl } from './getExtFileName.js';

export async function getPreParseFileName(info, { suffix } = {}) {
    if (!suffix) throw new Error('预解析资源请求缺少产物路径参数（suffix）');
    return httpsUrl(await getParsedUrl(info, suffix));
}
