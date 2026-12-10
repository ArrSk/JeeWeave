// The runtime and weights are fetched as static assets. Messages stay in this worker.
import { env, pipeline } from '../../assets/assistant-runtime/transformers.min.js';

const modelId = 'onnx-community/Qwen3-0.6B-ONNX';
const revision = '558750086ed49d78cb701ed6fa85af33fd16453f';
env.backends.onnx.wasm.wasmPaths = new URL('../../assets/assistant-runtime/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
env.useBrowserCache = true;

let generator;
let lastProgress = -1;

async function loadModel(host) {
  if (generator) return generator;
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('此浏览器目前无法使用 WebGPU。可以改用手动整理。');
  if (!adapter.features.has('shader-f16')) {
    throw new Error('此设备不支持当前模型需要的 WebGPU 半精度运算。可以改用手动整理。');
  }
  const locallyHosted = host === 'site';
  env.allowLocalModels = locallyHosted;
  env.allowRemoteModels = !locallyHosted;
  if (locallyHosted) env.localModelPath = new URL('../../assets/assistant-models/' + revision + '/', import.meta.url).href;
  else env.remoteHost = host === 'mirror' ? 'https://hf-mirror.com/' : 'https://huggingface.co/';
  generator = await pipeline('text-generation', modelId, {
    revision, dtype: 'q4f16', device: 'webgpu',
    progress_callback(info) {
      if (info.status !== 'progress' || !info.file?.endsWith('.onnx')) return;
      const progress = Math.min(100, Math.floor(info.progress));
      if (progress <= lastProgress) return;
      lastProgress = progress;
      self.postMessage({ type: 'progress', progress });
    },
  });
  return generator;
}

function parseLines(text) {
  const lines = ('1. ' + (text || '')).split(/\r?\n/);
  const rows = [];
  for (const line of lines) {
    const match = line.trim().match(/^(\d+)[.、．]\s*(.+)$/);
    if (!match) {
      if (rows.length && line.trim()) break;
      continue;
    }
    if (Number(match[1]) !== rows.length + 1) break;
    const value = match[2].trim();
    if (!/[\p{L}]/u.test(value)) break;
    rows.push({ line: value });
    if (rows.length === 6) break;
  }
  if (!rows.length) throw new Error('草稿格式无效。');
  return rows;
}

const cue = /[；;。！？\n]+|[，,]\s*(?=(?:(?:本|这|下|下下)?(?:周|星期)[一二三四五六日天]|今天|明天|后天|\d{1,2}月\d{1,2}[日号]|另外|还有|然后))/u;

function groundedTitle(title, context) {
  if (!/[\p{L}]/u.test(title) || /(.{1,5})\1{3}/u.test(title)) return false;
  for (let i = 1; i < title.length; i += 1) {
    const pair = title.slice(i - 1, i + 1);
    if (/^[\p{L}\p{N}]{2}$/u.test(pair) && context.includes(pair)) return true;
  }
  return false;
}

async function generateTitle(model, original, request, evidence) {
  const messages = [
    { role: 'system', content: '输出一行简短的中文待办标题。保留原有课程名，原样保留要求中的重点词，不解释。' },
    { role: 'user', content: '原文：' + original + '\n要求：' + request },
  ];
  const prompt = model.tokenizer.apply_chat_template(messages, {
    tokenize: false, add_generation_prompt: true, enable_thinking: false,
  });
  const result = await model(prompt, {
    max_new_tokens: 32, do_sample: false, repetition_penalty: 1.15, no_repeat_ngram_size: 3, return_full_text: false,
  });
  const text = result[0]?.generated_text;
  const title = String(text || '').trim().split(/\r?\n/, 1)[0]
    .replace(/^(?:[1一][.、．]\s*|(?:标题|名称|待办)[：:]\s*)/, '').trim();
  if (!groundedTitle(title, evidence)) throw new Error('模型未生成与原文相关的标题。');
  return title;
}

async function generateList(model, text) {
  const messages = [
    { role: 'system', content: '把用户消息中的不同待办逐项列出，每行一项，从 1. 开始编号。保留原有日期和时间。' },
    { role: 'user', content: '星期一交物理报告，明天下午去摄影社开会。' },
    { role: 'assistant', content: '1. 星期一交物理报告\n2. 明天下午去摄影社开会' },
    { role: 'user', content: text },
  ];
  const prompt = model.tokenizer.apply_chat_template(messages, {
    tokenize: false, add_generation_prompt: true, enable_thinking: false,
  }) + '1. ';
  const result = await model(prompt, { max_new_tokens: 150, do_sample: false, return_full_text: false });
  return parseLines(result[0]?.generated_text);
}

self.addEventListener('message', async ({ data }) => {
  try {
    const model = await loadModel(data.host);
    self.postMessage({ type: 'generating' });
    const { text, current } = data;
    const fragments = text.split(cue).map(part => part.trim()).filter(Boolean);
    let rows;
    if (current) {
      const request = text.replace(/第\s*[一二三四五六1-6]\s*条/, '');
      const phrase = request.match(/(?:原样保留|保留|强调|突出)\s*[「“"]?([^「」“”"，,。；;\n]{2,24})[」”"]?[。！]?$/u)?.[1]?.trim();
      const title = await generateTitle(model, current.title, request, current.title + '\n' + request);
      if (phrase && !title.replace(/\s+/g, '').includes(phrase.replace(/\s+/g, ''))) {
        throw new Error('模型改写未保留指定内容。');
      }
      rows = [{ line: title }];
    } else if (fragments.length > 1) {
      if (fragments.length > 6) throw new Error('事项过多。');
      rows = [];
      for (const fragment of fragments) {
        let line = fragment;
        try {
          line = await generateTitle(model, fragment, '去掉日期时间，写成简短标题。', fragment);
        } catch {
          // The original clause is still usable as an editable draft.
        }
        rows.push({ line, sourceLine: fragment });
      }
    } else {
      rows = await generateList(model, text);
      if (rows.length === 1) rows[0].sourceLine = text;
    }
    self.postMessage({ type: 'result', rows });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    self.postMessage({
      type: 'error',
      ...(generator ? {} : { loadDetail: detail }),
      message: /WebGPU/.test(detail) && /[\u3400-\u9fff]/.test(detail) ? detail :
        generator ? '模型没给出可靠结果，原文和现有草稿已保留。可以直接编辑或重试。' :
          '模型未能加载。可切换下载源重试，或保留原文后手动整理。',
    });
  }
});
